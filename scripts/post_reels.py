#!/usr/bin/env python3
"""인스타 릴스 자동 올리기 (GitHub Actions에서 15분마다 실행).

reels/schedule.json 에 있는 릴스 중 시간이 된 것을 하나 골라 Instagram API로 올린다.
- 토큰: 처음엔 비밀값 IG_TOKEN 을 쓰고, 이후 자동 갱신된 토큰은 reels/token.enc 에 암호화해 저장
  (암호 키 = 처음 넣은 IG_TOKEN 값. 저장소에 원래 토큰은 절대 안 남음)
- 올린 기록: reels/state.json
"""
import json, os, subprocess, sys, time, urllib.parse, urllib.request
from datetime import datetime, timezone, timedelta

IG_API = "https://graph.instagram.com/v25.0"
FB_API = "https://graph.facebook.com/v25.0"
API = IG_API
PAGES = "https://dodododode.github.io/scroll-bible/"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCHED, STATE, ENC = (os.path.join(ROOT, "reels", n) for n in ("schedule.json", "state.json", "token.enc"))
KST = timezone(timedelta(hours=9))
WAIT_LIMIT = timedelta(hours=5, minutes=30)  # GitHub가 저녁 실행을 자주 건너뛰어서, 5시간 반 전 안에 돌면 기다렸다가 올림
LATE_LIMIT = timedelta(hours=10)  # 10시간 넘게 밀린 건 자동으로 안 올림 (사람이 확인)


def call(method, path, **params):
    url = path if path.startswith("http") else f"{API}/{path}"
    data = urllib.parse.urlencode(params).encode()
    if method == "GET":
        req = urllib.request.Request(f"{url}?{data.decode()}")
    else:
        req = urllib.request.Request(url, data=data, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode(errors="replace")
        # 토큰이 오류 메시지에 섞여 나오지 않게 지움
        for t in TOKENS:
            body = body.replace(t, "***")
        raise SystemExit(f"Instagram API 오류 {e.code} ({path}): {body}")


def try_call(method, path, **params):
    try:
        return call(method, path, **params)
    except SystemExit as e:
        print(f"(무시) {e}")
        return {}


def find_account(token):
    """토큰 종류에 맞게 인스타 계정 id/아이디 찾기.
    IG... 토큰 = Instagram 로그인 방식(graph.instagram.com)
    EAA... 토큰 = 페이스북/통합 로그인·시스템 사용자 토큰(graph.facebook.com)"""
    global API
    if token.startswith("IG"):
        API = IG_API
        me = call("GET", "me", fields="user_id,username", access_token=token)
        return me["user_id"], me.get("username")
    API = FB_API
    uid = os.environ.get("IG_USER_ID", "").strip()
    if uid:
        me = call("GET", uid, fields="id,username", access_token=token)
        return me["id"], me.get("username")
    r = try_call("GET", "me/assigned_instagram_accounts", access_token=token)
    for a in r.get("data", []):
        info = try_call("GET", a["id"], fields="id,username", access_token=token)
        return a["id"], info.get("username") or a.get("username")
    r = try_call("GET", "me/accounts", fields="name,instagram_business_account{id,username}", access_token=token)
    for pg in r.get("data", []):
        a = pg.get("instagram_business_account")
        if a:
            return a["id"], a.get("username")
    r = try_call("GET", "me/businesses", fields="id,name", access_token=token)
    for b in r.get("data", []):
        for edge in ("instagram_business_accounts", "owned_instagram_accounts"):
            x = try_call("GET", f"{b['id']}/{edge}", fields="id,username", access_token=token)
            for a in x.get("data", []):
                return a["id"], a.get("username")
    raise SystemExit("토큰으로 인스타 계정을 못 찾았어요. 비밀값 IG_USER_ID(인스타 계정 ID)를 추가로 넣어 주세요.")


def openssl(args, data, key):
    env = dict(os.environ, K=key)
    return subprocess.run(["openssl", "enc", "-aes-256-cbc", "-pbkdf2", "-iter", "200000", "-a", "-A", *args, "-pass", "env:K"],
                          input=data, capture_output=True, check=True, env=env).stdout


def load(p, default):
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else default


def save(p, obj):
    with open(p, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write("\n")


TOKENS = []


def get_token(master):
    if os.path.exists(ENC):
        try:
            tok = openssl(["-d"], open(ENC, "rb").read(), master).decode().strip()
            if tok:
                return tok
        except subprocess.CalledProcessError:
            print("저장된 토큰을 못 풀었어요 (IG_TOKEN이 바뀐 듯) → IG_TOKEN 그대로 사용")
    return master


def wait_ready(cid, token, tries=30, pause=20):
    for _ in range(tries):
        time.sleep(pause)
        st = call("GET", cid, fields="status_code,status", access_token=token)
        if st.get("status_code") == "FINISHED":
            return
        if st.get("status_code") in ("ERROR", "EXPIRED"):
            raise SystemExit(f"처리 실패: {st}")
    raise SystemExit("처리가 너무 오래 걸려요. 다음 실행 때 다시 시도해요.")


def make_carousel(uid, item, token):
    kids = [call("POST", f"{uid}/media", image_url=PAGES + img, is_carousel_item="true", access_token=token)["id"]
            for img in item["images"]]
    for k in kids:
        wait_ready(k, token, pause=4)
    c = call("POST", f"{uid}/media", media_type="CAROUSEL", children=",".join(kids), caption=item["caption"], access_token=token)
    wait_ready(c["id"], token, pause=5)
    return c["id"]


def make_reel(uid, item, token, state):
    base = dict(media_type="REELS", video_url=PAGES + item["video"], caption=item["caption"], access_token=token)
    if item.get("trial"):
        # 시험용 릴스: 팔로워 피드엔 안 뜨고 모르는 사람에게만 먼저 보임. 잘 되면 자동으로 일반 릴스가 됨(SS_PERFORMANCE)
        strat = item["trial"] if isinstance(item["trial"], str) else "SS_PERFORMANCE"
        c = None
        for tp in ({"graduation_strategy": strat}, [{"graduation_strategy": strat}]):
            c = try_call("POST", f"{uid}/media", trial_params=json.dumps(tp), **base)
            if c.get("id"):
                break
        if not c or not c.get("id"):
            # 시험용으로 못 올리면 일반 릴스로 올리지 않음(같은 영상이 피드에 두 번 뜨지 않게)
            state.setdefault("skipped", {})[item["id"]] = "시험용 릴스 실패"
            save(STATE, state)
            raise SystemExit(f"{item['id']} 시험용 릴스로 못 올렸어요 (팔로워 200명 미만이거나 API 미지원). 건너뜀.")
        cid = c["id"]
    else:
        base["share_to_feed"] = "true"
        c = try_call("POST", f"{uid}/media", cover_url=PAGES + item["cover"], **base) if item.get("cover") else None
        if not c or "id" not in c:  # 커버가 안 되면 커버 없이라도 올림
            c = call("POST", f"{uid}/media", **base)
        cid = c["id"]
    wait_ready(cid, token)
    return cid


def main():
    master = os.environ.get("IG_TOKEN", "").strip()
    if not master:
        now = datetime.now(timezone.utc)
        if any(datetime.fromisoformat(s["at"]) <= now for s in load(SCHED, []) if s["id"] not in load(STATE, {"posted": {}})["posted"]):
            raise SystemExit("IG_TOKEN 비밀값이 없어요. GitHub 저장소 Settings → Secrets → Actions 에 넣어 주세요.")
        print("IG_TOKEN 아직 없음 (올릴 차례인 릴스도 없음)")
        return
    TOKENS.append(master)
    token = get_token(master)
    TOKENS.append(token)
    state = load(STATE, {"posted": {}})
    now = datetime.now(timezone.utc)

    # 1) 토큰 자동 갱신 (6일마다, 60일 만료 전에 계속 연장)
    last = state.get("token_refreshed")
    if token.startswith("IG") and (not last or now - datetime.fromisoformat(last) > timedelta(days=6)):
        # 새로 만든 지 24시간 안 된 토큰은 갱신이 거절됨 → 실패해도 올리기는 계속
        r = try_call("GET", "https://graph.instagram.com/refresh_access_token", grant_type="ig_refresh_token", access_token=token)
        if r.get("access_token"):
            token = r["access_token"]
            TOKENS.append(token)
            open(ENC, "wb").write(openssl([], token.encode(), master) + b"\n")
            state["token_refreshed"] = now.isoformat(timespec="seconds")
            print(f"토큰 갱신 완료 (남은 기간 {int(r.get('expires_in', 0)) // 86400}일)")

    # 연결 확인 (처음 한 번 기록)
    acct = None
    if not state.get("account"):
        uid, uname = find_account(token)
        acct = (uid, uname)
        state["account"] = uname or uid
        print(f"연결 확인: @{uname}")

    # 2) 올릴 차례인 릴스 찾기 (한 번에 하나만)
    sched = load(SCHED, [])
    skipped = state.get("skipped", {})
    due = [s for s in sched if s["id"] not in state["posted"] and s["id"] not in skipped and datetime.fromisoformat(s["at"]) <= now]
    due.sort(key=lambda s: s["at"])
    if not due:
        # GitHub 예약 실행은 자주 건너뛰어서, 예정 시간 5시간 반 전 안에 돌았으면 그 시간까지 기다렸다가 올림
        soon = sorted((datetime.fromisoformat(s["at"]), s) for s in sched
                      if s["id"] not in state["posted"] and s["id"] not in skipped
                      and timedelta(0) < datetime.fromisoformat(s["at"]) - now <= WAIT_LIMIT)
        if not soon:
            save(STATE, state)
            print("지금 올릴 릴스 없음")
            return
        at, nxt = soon[0]
        wait = (at - datetime.now(timezone.utc)).total_seconds() + 30
        print(f"{nxt['id']} 예정 시간까지 {int(wait // 60)}분 기다림")
        time.sleep(max(0, wait))
        now = datetime.now(timezone.utc)
        due = [nxt]
    item = due[0]
    if now - datetime.fromisoformat(item["at"]) > LATE_LIMIT:
        state.setdefault("skipped", {})[item["id"]] = now.isoformat(timespec="seconds")
        save(STATE, state)
        raise SystemExit(f"{item['id']} 예정 시간보다 10시간 넘게 늦어서 안 올렸어요. 확인 필요.")

    uid, uname = acct or find_account(token)
    # 안전장치: 기록 저장이 실패했더라도 같은 글을 두 번 올리지 않게, 최근 게시물에 같은 글이 있으면 건너뜀
    recent = try_call("GET", f"{uid}/media", fields="id,caption,timestamp", limit="10", access_token=token)
    for m in recent.get("data", []):
        if (m.get("caption") or "").strip() == item["caption"].strip():
            state["posted"][item["id"]] = {"media_id": m["id"], "at": m.get("timestamp"), "user": uname, "note": "이미 올라가 있었음"}
            save(STATE, state)
            print(f"{item['id']} 이미 올라가 있어서 기록만 남김")
            return
    if item.get("images"):  # 카드뉴스(사진 여러 장)
        cid = make_carousel(uid, item, token)
    else:
        cid = make_reel(uid, item, token, state)
        if not cid:
            return
    p = call("POST", f"{uid}/media_publish", creation_id=cid, access_token=token)
    state["posted"][item["id"]] = {"media_id": p["id"], "at": now.astimezone(KST).isoformat(timespec="minutes"), "user": uname}
    save(STATE, state)
    print(f"올림: {item['id']} → @{uname} (media {p['id']})")


if __name__ == "__main__":
    main()
