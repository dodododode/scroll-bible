#!/usr/bin/env python3
"""릴스 성과(조회수·도달·좋아요·댓글·저장·공유)와 팔로워 수를 가져와 reels/insights.json 에 저장.
수동 실행용 (GitHub Actions '릴스 성과 가져오기'). 토큰은 로그에 찍지 않는다."""
import json, os, sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import post_reels as pr  # noqa: E402

METRICS = ["views", "reach", "likes", "comments", "saved", "shares", "total_interactions",
           "ig_reels_avg_watch_time", "ig_reels_video_view_total_time"]
OUT = os.path.join(pr.ROOT, "reels", "insights.json")


def media_insights(mid, token):
    got, errors = {}, []
    r = pr.try_call("GET", f"{mid}/insights", metric=",".join(METRICS), access_token=token)
    items = r.get("data") or []
    if not items:  # 한꺼번에 안 되면 하나씩 (지원 안 되는 지표만 빼기)
        for m in METRICS:
            x = pr.try_call("GET", f"{mid}/insights", metric=m, access_token=token)
            if x.get("data"):
                items += x["data"]
            else:
                errors.append(m)
    for it in items:
        vals = it.get("values") or [{}]
        got[it["name"]] = vals[0].get("value", it.get("total_value", {}).get("value"))
    return got, errors


def main():
    master = os.environ.get("IG_TOKEN", "").strip()
    if not master:
        raise SystemExit("IG_TOKEN 비밀값이 없어요.")
    pr.TOKENS.append(master)
    token = pr.get_token(master)
    pr.TOKENS.append(token)
    uid, uname = pr.find_account(token)
    acct = pr.try_call("GET", uid, fields="username,followers_count,media_count", access_token=token)
    ids = {v["media_id"]: k for k, v in pr.load(pr.STATE, {"posted": {}})["posted"].items()}
    media = pr.call("GET", f"{uid}/media", fields="id,caption,timestamp,media_type,media_product_type,like_count,comments_count,permalink",
                    limit="50", access_token=token).get("data", [])
    rows = []
    for m in media:
        ins, err = media_insights(m["id"], token)
        rows.append({
            "id": m["id"], "auto_id": ids.get(m["id"]), "at": m.get("timestamp"),
            "type": m.get("media_product_type") or m.get("media_type"),
            "title": (m.get("caption") or "").split("\n")[0][:40],
            "like_count": m.get("like_count"), "comments_count": m.get("comments_count"),
            **ins, **({"missing": err} if err else {}),
        })
    out = {"fetched": datetime.now(timezone.utc).isoformat(timespec="seconds"),
           "account": {k: acct.get(k) for k in ("username", "followers_count", "media_count")}, "media": rows}
    pr.save(OUT, out)
    print(f"@{acct.get('username')} 팔로워 {acct.get('followers_count')}")
    print("날짜 | 조회 | 도달 | 좋아요 | 댓글 | 저장 | 공유 | 제목")
    for r in rows:
        print(f"{(r['at'] or '')[:10]} | {r.get('views')} | {r.get('reach')} | {r.get('likes', r['like_count'])} | "
              f"{r.get('comments', r['comments_count'])} | {r.get('saved')} | {r.get('shares')} | {r['title']}")


if __name__ == "__main__":
    main()
