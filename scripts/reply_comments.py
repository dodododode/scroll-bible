#!/usr/bin/env python3
"""릴스 댓글에 맞는 말씀으로 자동 답글 달기 (reels.yml 에서 릴스 올리기 다음에 실행).

- 규칙: reels/comment_rules.json (마음별 단어 → 구절 3~4개를 돌아가며 사용)
- 구절 본문은 bible.json(개역한글)에서 그대로 가져옴 → 글자가 틀릴 일 없음
- 확실히 맞을 때만 답함. 애매하거나 반대 뜻, 칭찬/감사 댓글엔 답하지 않음
- 한 사람에게 한 번만. 이미 우리 계정이 답글 단 댓글은 건너뜀
- 앱 이름을 묻는 댓글: DM(비공개 답장)으로 앱스토어 링크 + 공개 답글
- "live": false 이면 실제로 달지 않고 무엇을 달지 실행 기록에만 보여 줌
- 기록: reels/comments_state.json
  저장소와 실행 기록은 공개라서, 댓글 내용·아이디는 남기지 않음 (댓글 번호, 마음 종류, 구절만)

시험: python3 scripts/reply_comments.py --test "요즘 너무 불안해요" "아멘"
"""
import hashlib, hmac, json, os, re, sys
from datetime import datetime, timezone, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import post_reels as pr  # noqa: E402

ROOT = pr.ROOT
RULES = os.path.join(ROOT, "reels", "comment_rules.json")
CSTATE = os.path.join(ROOT, "reels", "comments_state.json")
BIBLE = os.path.join(ROOT, "bible.json")
MAX_REPLIES_PER_RUN = 15
MEDIA_TO_CHECK = 15
WINDOW = timedelta(days=7)  # 비공개 답장(DM)은 댓글 7일 안에만 가능

rules = json.load(open(RULES, encoding="utf-8"))
_bible = {b["n"]: b["c"] for b in json.load(open(BIBLE, encoding="utf-8"))}


def verse(ref):
    book, cv = ref.rsplit(" ", 1)
    c, v = (int(x) for x in cv.split(":"))
    return _bible[book][c - 1][v - 1]


def _clean(text):
    return re.sub(r"\s+", " ", text or "").strip()


def classify(text):
    """댓글 → ("app", None) / ("mood", mood) / (None, 이유)"""
    t = _clean(text)
    if not t:
        return None, "빈 댓글"
    if t.startswith("@"):
        return None, "다른 사람에게 단 댓글"
    if re.search(r"https?://|www\.", t):
        return None, "링크 포함"
    if re.search(rules["app"]["match"], t):
        return "app", None
    if re.search(rules["skip_if"], t):
        return None, "칭찬·감사·지난 일 같은 말"
    hits = []
    for m in rules["moods"]:
        for x in re.finditer(m["match"], t):
            before, after = t[: x.start()], t[x.end():]
            if re.search(rules["negation_before"], before) or re.search(rules["negation_after"], after):
                continue  # "불안하지 않아요", "안 무서워요" 같은 반대 뜻
            hits.append((x.start(), m))
            break
    if not hits:
        return None, "맞는 마음 단어 없음"
    hits.sort(key=lambda h: h[0])
    return "mood", hits[0][1]


def mood_reply(mood, n):
    ref = mood["verses"][n % len(mood["verses"])]
    return f"{mood['open']}\n\"{verse(ref)}\" ({ref})\n\n{rules['tail']}"


def load_state():
    st = pr.load(CSTATE, {})
    st.setdefault("replied", {})      # 댓글 id → 기록
    st.setdefault("users", [])        # 답한 사람(id) 목록
    st.setdefault("counts", {})       # 마음별 사용 횟수 (구절 돌리기)
    st.setdefault("skipped", {})      # 안 단 댓글 id → 이유 (다시 안 봄)
    return st


def run(live):
    master = os.environ.get("IG_TOKEN", "").strip()
    if not master:
        print("IG_TOKEN 없음 → 댓글 답글 건너뜀")
        return
    pr.TOKENS.append(master)
    token = pr.get_token(master)
    pr.TOKENS.append(token)
    uid, uname = pr.find_account(token)
    def person(x):  # 답한 사람은 알아볼 수 없게 바꿔서 저장 (공개 저장소라서)
        return hmac.new(master.encode(), str(x).encode(), hashlib.sha256).hexdigest()[:16]
    st = load_state()
    now = datetime.now(timezone.utc)
    print(f"댓글 확인: @{uname} ({'실제로 답글 달기' if live else '시험 모드: 기록만'})")

    media = pr.call("GET", f"{uid}/media", fields="id,caption,timestamp", limit=str(MEDIA_TO_CHECK), access_token=token)
    done = 0
    for m in media.get("data", []):
        try:
            cs = pr.call("GET", f"{m['id']}/comments", fields="id,text,timestamp,username,from", limit="50", access_token=token)
        except SystemExit as e:
            msg = str(e)
            if "permission" in msg.lower() or "(#10)" in msg or "(#200)" in msg or " 403 " in msg:
                st["status"] = "권한 필요: instagram_manage_comments"
                pr.save(CSTATE, st)
                print("댓글을 읽을 권한이 없어요. 토큰에 instagram_manage_comments 권한을 넣어 주세요.\n" + msg)
                return
            raise
        for c in cs.get("data", []):
            cid = c["id"]
            if cid in st["replied"] or cid in st["skipped"]:
                continue
            who = person((c.get("from") or {}).get("id") or c.get("username"))
            name = c.get("username") or (c.get("from") or {}).get("username") or "?"
            if name == uname:
                continue  # 우리 계정이 단 댓글
            ts = datetime.fromisoformat(c["timestamp"].replace("+0000", "+00:00"))
            if now - ts > WINDOW:
                continue
            kind, info = classify(c.get("text"))
            if not kind:
                st["skipped"][cid] = info
                print(f"- 안 답함 ({info}) 댓글 {cid}")
                continue
            if who in st["users"]:
                st["skipped"][cid] = "이미 답한 사람"
                continue
            # 사람이(K가) 이미 답했으면 건너뜀
            reps = pr.try_call("GET", f"{cid}/replies", fields="username", access_token=token)
            if any(r.get("username") == uname for r in reps.get("data", [])):
                st["skipped"][cid] = "이미 답글 있음"
                continue
            if done >= MAX_REPLIES_PER_RUN:
                print("이번엔 여기까지 (다음 실행 때 이어서)")
                pr.save(CSTATE, st)
                return
            rec = {"at": now.astimezone(pr.KST).isoformat(timespec="minutes")}
            if kind == "app":
                dm = rules["app"]["dm"].format(ios=rules["app"]["ios"])
                text = rules["app"]["reply"]
                if live:
                    r = pr.try_call("POST", f"{uid}/messages", access_token=token,
                                    recipient=json.dumps({"comment_id": cid}), message=json.dumps({"text": dm}, ensure_ascii=False))
                    if not r.get("message_id") and not r.get("recipient_id"):
                        text = rules["app"]["reply_no_dm"]
                        rec["dm"] = "실패(권한?)"
                    else:
                        rec["dm"] = "보냄"
                rec["kind"] = "app"
            else:
                n = st["counts"].get(info["id"], 0)
                text = mood_reply(info, n)
                rec["kind"] = info["id"]
                rec["verse"] = info["verses"][n % len(info["verses"])]
            if live:
                r = pr.call("POST", f"{cid}/replies", message=text, access_token=token)
                rec["reply_id"] = r.get("id")
                st["replied"][cid] = rec
                st["users"].append(who)
                if kind == "mood":
                    st["counts"][info["id"]] = st["counts"].get(info["id"], 0) + 1
                pr.save(CSTATE, st)  # 하나 달 때마다 바로 저장 (두 번 다는 일 방지)
            done += 1
            print(f"+ {'답글 담' if live else '(시험) 달 답글'} 댓글 {cid} → {rec['kind']} {rec.get('verse', '')} {rec.get('dm', '')}")
    st["status"] = "정상"
    st["checked_at"] = now.astimezone(pr.KST).isoformat(timespec="minutes")
    pr.save(CSTATE, st)


def test(samples):
    for s in samples:
        kind, info = classify(s)
        if kind == "app":
            out = "앱 질문 → 답글: " + rules["app"]["reply"] + " / DM: " + rules["app"]["dm"].format(ios=rules["app"]["ios"]).replace("\n", " ")
        elif kind == "mood":
            out = f"[{info['id']}] " + mood_reply(info, 0).replace("\n", " ")
        else:
            out = f"안 답함 ({info})"
        print(f"{s}\n  → {out}")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--test":
        test(sys.argv[2:])
    else:
        run(bool(rules.get("live")) and os.environ.get("COMMENTS_DRY_RUN") != "1")
