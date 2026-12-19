#!/usr/bin/env python3
"""고정 게시물(사진 여러 장) 올리기. reels/pinned/posts.json 중 아직 안 올린 것을 순서대로 올림.
기록: reels/pinned/state.json. 수동 실행(workflow_dispatch) 전용."""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import post_reels as pr

ROOT = pr.ROOT
POSTS = os.path.join(ROOT, "reels", "pinned", "posts.json")
PSTATE = os.path.join(ROOT, "reels", "pinned", "state.json")


def wait_ready(cid, token):
    for _ in range(30):
        st = pr.call("GET", cid, fields="status_code", access_token=token)
        if st.get("status_code") == "FINISHED":
            return
        if st.get("status_code") in ("ERROR", "EXPIRED"):
            raise SystemExit(f"처리 실패: {st}")
        time.sleep(5)
    raise SystemExit("처리가 너무 오래 걸려요")


def main():
    master = os.environ.get("IG_TOKEN", "").strip()
    if not master:
        raise SystemExit("IG_TOKEN 없음")
    pr.TOKENS.append(master)
    token = pr.get_token(master)
    pr.TOKENS.append(token)
    uid, uname = pr.find_account(token)
    state = pr.load(PSTATE, {"posted": {}})
    for post in pr.load(POSTS, []):
        if post["id"] in state["posted"]:
            continue
        kids = []
        for img in post["images"]:
            c = pr.call("POST", f"{uid}/media", image_url=pr.PAGES + img, is_carousel_item="true", access_token=token)
            kids.append(c["id"])
        for k in kids:
            wait_ready(k, token)
        c = pr.call("POST", f"{uid}/media", media_type="CAROUSEL", children=",".join(kids), caption=post["caption"], access_token=token)
        wait_ready(c["id"], token)
        p = pr.call("POST", f"{uid}/media_publish", creation_id=c["id"], access_token=token)
        state["posted"][post["id"]] = {"media_id": p["id"], "user": uname}
        pr.save(PSTATE, state)
        print(f"올림: {post['id']} → @{uname} (media {p['id']})")
        time.sleep(20)


if __name__ == "__main__":
    main()
