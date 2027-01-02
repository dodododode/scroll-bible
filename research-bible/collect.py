"""공개 비즈니스 계정의 공개 숫자를 인스타 공식 Business Discovery로 읽기만 한다. 결과는 암호화해 저장한다."""
import json, os, re, subprocess, sys, time, urllib.parse, urllib.request, urllib.error, gzip
D = os.path.dirname(os.path.abspath(__file__))
cfg = json.load(open(f"{D}/run.json"))
MASTER = os.environ["IG_TOKEN"].strip()
TOKEN = MASTER
enc = f"{D}/../reels/token.enc"
if os.path.exists(enc):
    r = subprocess.run(["openssl","enc","-aes-256-cbc","-pbkdf2","-iter","200000","-a","-A","-d","-pass","env:K"], input=open(enc,"rb").read(), capture_output=True, env=dict(os.environ, K=MASTER))
    TOKEN = r.stdout.decode().strip() or MASTER
if not TOKEN.startswith("EA"): sys.exit("facebook token 아님")
API = "https://graph.facebook.com/v23.0/"
usage = {}
def get(path, **p):
    p["access_token"] = TOKEN
    try:
        with urllib.request.urlopen(API + path + "?" + urllib.parse.urlencode(p), timeout=60) as r:
            h, body = r.headers, json.load(r)
    except urllib.error.HTTPError as e:
        h, t = e.headers, e.read().decode(errors="replace")
        try: body = json.loads(t)
        except Exception: body = {"error": {"message": "http %s" % e.code, "code": e.code}}
    except Exception as e:
        return {"error": {"message": type(e).__name__, "code": -1}}
    for k in ("x-app-usage", "x-business-use-case-usage"):
        if h.get(k): usage[k] = json.loads(h[k])
    return body
def pct():
    m = 0
    def walk(o):
        nonlocal m
        if isinstance(o, dict):
            for k, v in o.items():
                if k in ("call_count","total_cputime","total_time") and isinstance(v,(int,float)): m = max(m, v)
                else: walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(usage); return m
uid = os.environ.get("IG_USER_ID","").strip()
if not uid:
    uid = (get("me/assigned_instagram_accounts").get("data") or [{}])[0].get("id")
if not uid:
    for pg in get("me/accounts", fields="instagram_business_account").get("data", []):
        if pg.get("instagram_business_account"): uid = pg["instagram_business_account"]["id"]; break
if not uid: sys.exit("계정 없음")
MF = cfg.get("media_fields", "timestamp,media_type,media_product_type,like_count,comments_count,view_count,caption,permalink")
start, out, bad = time.time(), [], {}
pri = [tuple(x) for x in cfg.get("mentions", [])]
q = [(u, n, 0) for n, us in cfg.get("seeds", {}).items() for u in us] + [tuple(x) for x in cfg.get("queue", [])]
seen = {u for u, _, _ in q + pri} | set(cfg.get("skip", []))
limit, mins, depth = cfg["calls"], cfg["minutes"], cfg.get("depth", 0)
calls = 0; log = []
def save(msg):
    res = {"out": out, "bad": bad, "left": pri + q, "calls": calls, "usage": usage, "log": log}
    open("/tmp/r.gz","wb").write(gzip.compress(json.dumps(res, ensure_ascii=False).encode()))
    subprocess.run(["openssl","cms","-encrypt","-binary","-aes256","-outform","DER","-in","/tmp/r.gz","-out",f"{D}/{cfg['name']}.bin",f"{D}/cert.pem"], check=True)
    g = ["git","-c","user.name=reels-bot","-c","user.email=41898282+github-actions[bot]@users.noreply.github.com","-C",D]
    subprocess.run(g + ["add", f"{cfg['name']}.bin"])
    subprocess.run(g + ["commit","-qm",f"research: {msg} [skip ci]"])
    subprocess.run(g + ["pull","-q","--rebase"]); subprocess.run(g + ["push","-q"])
while time.time() < cfg.get("after", 0): time.sleep(60)
start = time.time()
while (q or pri) and calls < limit and time.time() - start < mins * 60 and time.time() < cfg["until"]:
    src = pri if pri and (calls % 4 or not q) else q
    u, niche, d = src.pop(0)
    b = get(uid, fields="business_discovery.username(%s){username,name,biography,website,followers_count,follows_count,media_count,media.limit(%d){%s}}" % (u, cfg.get("n", 25), MF))
    calls += 1
    if "error" in b:
        c = b["error"].get("code"); bad[u] = [c, b["error"].get("error_subcode"), b["error"].get("message","").replace(TOKEN,"***")[:160]]
        if c in (4, 17, 32, 613, 80002): log.append(["limit", calls, usage]); src.insert(0,(u,niche,d)); time.sleep(600); continue
        if c in (190, 10, 200): log.append(["stop", bad[u]]); break
    else:
        a = b["business_discovery"]; a["niche"] = niche; a["d"] = d
        a["media"] = a.get("media", {}).get("data", []); out.append(a)
        if d < depth and a.get("followers_count", 0) >= cfg.get("minf", 0):
            txt = (a.get("biography") or "") + " " + " ".join(m.get("caption") or "" for m in a["media"])
            for x in re.findall(r"@([A-Za-z0-9_.]{3,30})", txt):
                x = x.strip(".").lower()
                if x and x not in seen: seen.add(x); (pri if not niche.endswith("_en") else q).append((x, niche, d + 1))
    p = pct()
    if p >= cfg.get("maxpct", 60): time.sleep(120)
    else: time.sleep(cfg.get("gap", 1))
    if calls % 100 == 0: save(str(calls))
    if calls % 50 == 0: print(calls, "ok", len(out), "bad", len(bad), "use", p, flush=True)
save("끝")
print("끝", calls, len(out), len(bad), pct())
