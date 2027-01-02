// 성경 편지 서비스 워커: 한 번 열면 인터넷 없이도 읽을 수 있게 저장
const V = "scroll-bible-v18";
const CORE = ["./", "index.html", "bible.json", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "music.js", "letters.json"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // 화면(index.html)은 새 버전 우선, 안 되면 저장본
  if (req.mode === "navigate") {
    // 앱 화면만 저장함. 다른 페이지(받기·개인정보)나 오류 화면이 앱 화면 자리에 저장되면 오프라인에서 앱 대신 그게 열림
    const isApp = /\/(index\.html)?$/.test(url.pathname);
    e.respondWith(fetch(req).then(r => { if (isApp && r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put("index.html", cp)); } return r; }).catch(() => caches.match(isApp ? "index.html" : req).then(hit => hit || Response.error())));
    return;
  }
  // 성경 본문·관련 구절·풀이·글꼴: 저장본 우선, 없으면 받아서 저장
  if (url.origin === location.origin || url.host.endsWith("gstatic.com") || url.host.endsWith("googleapis.com")) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok || r.type === "opaque") { const cp = r.clone(); caches.open(V).then(c => c.put(req, cp)); }
      return r;
    })));
  }
});
