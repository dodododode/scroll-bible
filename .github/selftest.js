// 앱 전체 자체 점검. CI에서 시험용 빌드의 index.html 끝에만 붙음(스토어 앱·웹에는 안 들어감).
// 진짜 앱 안에서 모든 화면과 버튼을 눌러 보고 "ST|OK/FAIL|이름|본 값" 을 콘솔에 남김
(() => {
  const $ = id => document.getElementById(id), q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (f, ms = 6000) => { const t = Date.now(); for (;;) { let v; try { v = f(); } catch (e) {} if (v) return v; if (Date.now() - t > ms) return false; await wait(40); } };
  let fails = 0, oks = 0;
  const say = m => console.log("ST|" + m);
  const check = (name, ok, got) => { ok ? oks++ : fails++; say(`${ok ? "OK" : "FAIL"}|${name}|${got === undefined ? "" : typeof got === "string" ? got : JSON.stringify(got)}`.slice(0, 600)); };
  const errs = [];
  addEventListener("error", e => errs.push(e.message)); addEventListener("unhandledrejection", e => errs.push("promise: " + (e.reason && e.reason.message || e.reason)));
  const sheet = $("sheet"), isOpen = () => sheet.classList.contains("open"), shut = () => { const c = q(".close"); if (isOpen() && c) c.click(); };
  const pos = () => $("pos").textContent, toast = () => $("toast").textContent;
  const ls = k => JSON.parse(localStorage.getItem(k));
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1; };
  const over = (a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; };
  // 화면 한가운데에 진짜로 보이는 구절
  const seen = () => { const c = document.elementsFromPoint(innerWidth / 2, innerHeight / 2).map(e => e.closest(".card")).find(Boolean); return c ? c.classList.contains("intro") ? q("h1", c).textContent + " 소개" : q(".ref span", c).textContent : "없음"; };
  let copied = null;
  const S = {
    async start() {
      localStorage.clear(); localStorage.setItem("fs", "1");
      check("시작: 불러오기 화면이 사라짐", await until(() => !$("load"), 20000));
      check("시작: 편지 30통", await until(() => qa(".lp").length === 30), qa(".lp").length);
      const d = new Date(); check("편지: 오늘 날짜", q(".dt").textContent.includes(`${d.getMonth() + 1}월 ${d.getDate()}일`), q(".dt").textContent);
      check("화면: 높이가 채워짐", $("feed").clientHeight >= innerHeight - 2 && q("#feed .card").clientHeight >= innerHeight - 2, [innerWidth, innerHeight, $("feed").clientHeight]);
      check("화면: 아래 탭이 보임", qa("#tabs button").every(vis), qa("#tabs button").map(b => b.textContent));
    },
    async letters() {
      const box = $("letters"), bad = [];
      for (const f of [0, 1, 4]) {
        document.documentElement.style.setProperty("--fs", [.85, 1, 1.15, 1.3, 1.5][f]); await wait(150);
        for (const lc of qa(".lc")) {
          if (!q(".lp", lc)) continue; const t = q("h2", lc).textContent, ls_ = q(".ls", lc), lp = q(".lp", lc), lb = q(".lb", lc);
          if (over(ls_, lb)) bad.push(f + t + ":겹침"); if (lb.getBoundingClientRect().bottom > lp.getBoundingClientRect().bottom + 1) bad.push(f + t + ":버튼잘림");
          if (ls_.scrollWidth > ls_.clientWidth + 1) bad.push(f + t + ":옆으로넘침"); if (ls_.clientHeight < 120) bad.push(f + t + ":글칸좁음" + ls_.clientHeight);
          if (qa("button", lb).some(b => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1)) bad.push(f + t + ":버튼글자넘침");
          ls_.scrollTop = 99999; const last = q(".lsign", lc).getBoundingClientRect(); if (last.bottom > ls_.getBoundingClientRect().bottom + 2) bad.push(f + t + ":끝까지안보임"); ls_.scrollTop = 0;
        }
      }
      document.documentElement.style.setProperty("--fs", 1);
      check("편지: 30통×글씨 3단계 겹침·잘림 없음", !bad.length, bad.slice(0, 8));
      const all = qa(".lc"); for (let i = 0; i < all.length; i += 1) { box.scrollTop = all[i].offsetTop; await wait(i < 3 ? 400 : 30); }
      check("편지: 끝까지 넘어감", await until(() => Math.abs(box.scrollTop - all[all.length - 1].offsetTop) < 3)); q(".lend button").click(); await wait(400);
      check("편지 끝: 성경 읽으러 가기", document.body.classList.contains("bt"));
      check("사용법 안내가 처음에 뜸", await until(() => $("tour")));
    },
    async tour() {
      const T = () => $("tour"); let n = 0, out = [];
      while (T() && !T().classList.contains("bye") && n < 20) { const cap = q(".cap", T()); await wait(380); if (!vis(cap)) out.push(q("h3", cap).textContent); n++; cap.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); await wait(30); }
      check("안내: 11단계가 다 보임", n === 11 && !out.length, { n, out }); check("안내: 닫힘", await until(() => !T()));
      $("nav").click(); await wait(100); $("tagain").click(); check("안내: 다시 보기", await until(T)); q(".skip", T()).dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); check("안내: 건너뛰기", await until(() => !T()));
      check("안내: 본 것을 기억", ls("tour1") === 1);
    },
    async letterButtons() {
      const bad = [];
      for (const lc of qa(".lc").filter(l => q(".lp", l))) { $("tabL").click(); const want = q(".lv small", lc).textContent.split(" · ")[0]; q(".go", lc).click(); if (!await until(() => pos() === want && !document.body.classList.contains("zz"), 1500)) bad.push([want, pos()]); await wait(40); await wait(600); if (pos() !== want || seen() !== want) bad.push(["바뀜", want, pos(), seen()]); }
      check("편지: '이 장 읽기' 30개가 맞는 구절로", !bad.length, bad.slice(0, 4));
      $("tabL").click(); const keep = pos();
      for (const lc of qa(".lc").filter(l => q(".lp", l)).slice(0, 4)) { const want = q(".lv small", lc).textContent.split(" · ")[0]; copied = null; q(".sd", lc).click(); await wait(60); $("shtxt").click(); await until(() => copied); if (!copied || !copied.includes(`— ${want} (개역한글)`) || !copied.includes("get.html")) bad.push([want, copied]); await until(() => $("shimg").naturalWidth === 1080, 8000) || bad.push("이미지없음"); shut(); await wait(60); }
      check("편지: '친구에게 보내기' 글·이미지", !bad.length, bad.slice(0, 3)); check("편지: 보낸 뒤 읽던 곳 그대로", pos() === keep, [keep, pos()]);
    },
    async books() {
      $("tabB").click(); const bad = []; let n = 0;
      for (const t of ["0", "1"]) {
        $("nav").click(); q(`.tabs [data-t="${t}"]`).click(); const names = qa("#books .grid button").map(b => b.textContent);
        for (const name of names) {
          $("nav").click(); q(`.tabs [data-t="${t}"]`).click(); qa("#books .grid button").find(b => b.textContent === name).click(); n++;
          const chs = $("chs"); if (isOpen() && chs) { const c = chs.children.length; if (c < 2) bad.push(name + c); chs.lastChild.click(); await wait(25); if (pos() !== `${name} ${c}:1`) bad.push([name, c, pos()]); }
          else { await wait(25); if (pos() !== `${name} 소개`) bad.push([name, pos()]); }
          if (isOpen()) bad.push(name + " 창안닫힘");
        }
      }
      check("이동: 66권 모두 마지막 장으로", n === 66 && !bad.length, [n, ...bad.slice(0, 5)]);
      $("nav").click(); q(`.tabs [data-t="0"]`).click(); qa("#books .grid button")[0].click(); q(".back").click(); check("이동: 책 목록으로 돌아가기", q(".tabs .on").textContent === "구약 39권", q(".tabs .on").textContent); shut();
    },
    async read() {
      const f = $("feed"), seq = [], go = async d => { await wait(450); f.dispatchEvent(new Event("wheel")); const was = pos(), top = f.scrollTop; f.scrollTop = top + d * f.clientHeight; await until(() => pos() !== was, 1500); await wait(120); };
      await ST.find("유1:23"); for (let i = 0; i < 5; i++) { seq.push(pos()); await go(1); }
      check("읽기: 다음 책으로 이어짐", seq.join() === "유다서 1:23,유다서 1:24,유다서 1:25,요한계시록 소개,요한계시록 1:1", seq);
      seq.length = 0; await ST.find("시117:1"); for (let i = 0; i < 4; i++) { seq.push(pos()); await go(-1); } check("읽기: 앞 장으로 돌아감", seq.join() === "시편 117:1,시편 116:19,시편 116:18,시편 116:17", seq);
      seq.length = 0; await ST.find("계22:20"); for (let i = 0; i < 4; i++) { seq.push(pos()); await go(1); } check("읽기: 성경 끝", seq[3] === "요한계시록 22:21", seq);
      await ST.find("창1:1"); await go(-1); await go(-1); check("읽기: 성경 처음", pos() === "창세기 소개", pos());
      await ST.find("렘32:4"); check("읽기: 묶인 구절", pos() === "예레미야 32:3-5", pos());
      const bad = []; for (const fs of [1, 4]) { await ST.size(fs); for (const r of ["에8:9", "살전5:16", "시119:1", "대하36:23", "왕상8:65"]) { await ST.find(r); await wait(450); const c = qa("#feed .card").find(c => Math.abs(c.getBoundingClientRect().top) < 3); if (!c) { bad.push(r + " 카드없음"); continue; } const v = q(".verse", c), rf = q(".ref", c); if (over(v, $("side")) || over(v, $("tabs"))) bad.push(fs + r + " 아래겹침"); if (rf.getBoundingClientRect().top < $("prog").getBoundingClientRect().bottom) bad.push(fs + r + " 위겹침"); if (v.scrollWidth > v.clientWidth + 1) bad.push(fs + r + " 옆넘침"); } }
      await ST.size(1); check("읽기: 긴 구절·큰 글씨 겹침 없음", !bad.length, bad.slice(0, 6));
      const top = ["mus", "srch", "fsb", "pos"].map($), side = qa("#side button"); check("화면: 위·아래 버튼이 안 겹치고 다 보임", [...top, ...side].every(vis) && !top.some((a, i) => top.some((b, j) => i < j && over(a, b))) && !over($("side"), $("tabs")), top.map(e => [e.id, Math.round(e.getBoundingClientRect().left), Math.round(e.getBoundingClientRect().right)]));
      check("읽던 곳 저장", JSON.stringify(ls("last2")).length > 5, ls("last2"));
    },
    async save() {
      await ST.find("요3:16"); $("save").click(); check("저장: 하트", $("save").classList.contains("on") && toast() === "저장했어요"); await ST.find("시23:1"); check("저장: 다른 구절은 꺼짐", !$("save").classList.contains("on")); $("save").click();
      $("list").click(); check("목록: 2개", qa(".item").length === 2 && q("h2").textContent && qa("#panel h2")[0].textContent.includes("(2)"), $("panel").textContent.slice(0, 80)); qa(".item")[1].click(); await wait(60); check("목록: 눌러 이동", pos() === "요한복음 3:16" && !isOpen(), pos());
      $("save").click(); check("저장 취소", !$("save").classList.contains("on") && ls("saved2").length === 1); $("list").click(); check("목록: 1개", qa(".item").length === 1); shut();
      await ST.find("시23:1"); $("save").click(); $("list").click(); check("목록: 비었을 때 안내", !!q(".empty")); shut();
    },
    async study() {
      const bad = []; for (const a of ST.ABBR) { await ST.find(a + "1:2"); const at = pos(); $("study").click(); const ok = await until(() => !q(".skp"), 5000); if (!ok || !/장|편/.test($("nh").textContent) || q("#nb .soon") || $("nb").textContent.length < 20) bad.push([a, $("nh") && $("nh").textContent, $("nb") && $("nb").textContent.slice(0, 20)]); if (!q(".sv b").textContent || q(".sv b").textContent !== at) bad.push([a, at, q(".sv b").textContent]); if (q("#sx .soon")) bad.push(a + "관련구절"); shut(); }
      check("풀이: 66권 모두 나옴", !bad.length, bad.slice(0, 4));
      await ST.find("요3:16"); $("study").click(); await until(() => q("#sx .item")); const to = q("#sx .item b").textContent; q("#sx .item").click(); await wait(80); check("풀이: 관련 구절로 이동", pos().split("-")[0] === to.split("-")[0] && !isOpen(), [to, pos()]);
      await ST.find("창1"); const c = q("#feed .card"); c.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 50, clientY: 300 })); c.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: 51, clientY: 300 })); check("구절 눌러 열기(책 소개)", isOpen()); shut();
    },
    async share() {
      await ST.find("빌4:6"); $("copy").click(); check("공유: 이미지", await until(() => $("shimg").naturalWidth === 1080, 9000)); const bad = []; let prev = $("shimg").src;
      for (let m = 0; m < 4; m++) { $("mtabs").children[m].click(); if ($("sto")) { $("sto").value = "지민"; $("sto").oninput(); $("sfrom").value = "민수"; $("sfrom").oninput(); } if ($("smsg")) { $("smsg").value = "시험 글 " + m; $("smsg").oninput(); } copied = null; $("shtxt").click(); await until(() => copied); const need = ["빌립보서 4:6", "get.html"]; if (m) need.push("시험 글 " + m); if (m === 1) need.push("To. 지민", "From. 민수"); if (!copied || need.some(x => !copied.includes(x))) bad.push([m, copied]); if (!await until(() => $("shimg").src !== prev && $("shimg").complete, 6000)) bad.push("그림" + m); prev = $("shimg").src; }
      check("공유: 4가지 글", !bad.length, bad.slice(0, 2)); const sty = qa("#sty button"); for (const s of sty) { s.click(); if (!await until(() => $("shimg").src !== prev, 6000)) bad.push(s.textContent); prev = $("shimg").src; } check("공유: 편지지 8종", sty.length === 8 && !bad.length, bad); qa(".exs button")[0] && qa(".exs button")[0].click(); shut();
    },
    async sound() {
      $("mus").click(); const bad = []; for (const t of ["piano", "dawn", "rain"]) { q(`[data-t=${t}]`).click(); await wait(250); if (Music.cur !== t || ls("mus").t !== t || !q(`[data-t=${t}]`).classList.contains("on")) bad.push(t); } check("배경 소리 3종", !bad.length && $("mus").classList.contains("on"), bad); $("mv").value = .3; $("mv").oninput({ target: $("mv") }); check("소리 크기", ls("mus").v === .3); q("[data-t=off]").click(); check("소리 끄기", Music.cur === "off" && !$("mus").classList.contains("on")); shut();
    },
    async search() {
      const bad = []; for (const a of ST.ABBR) { await ST.find(a + "1:1"); if (!/ 1:1(-\d+)?$/.test(pos())) bad.push([a, pos()]); } 
      for (const r of ["출40:1", "민36:1", "삿21:1", "왕상22:1", "시117:1", "롬8:26", "사40:31", "계22:21", "창1:1", "옵1:1"]) { await ST.find(r); await wait(700); if (seen() !== pos() || !/ /.test(seen())) bad.push([r, pos(), seen()]); }
      check("검색: 줄임말 66개 + 보이는 구절이 맞음", !bad.length, bad.slice(0, 5));
      for (const [s, w] of [["창세기 1장 3절", "창세기 1:3"], ["시편 23편", "시편 23:1"], ["요한일서4:8", "요한1서 4:8"], ["고전 13", "고린도전서 13:1"]]) { await ST.find(s); if (pos() !== w) bad.push([s, pos()]); } check("검색: 여러 쓰는 법", !bad.length, bad);
      $("srch").click(); $("sq").value = "사랑"; $("sq").oninput(); check("검색: 낱말", await until(() => qa("#sr .item").length === 150 && q("#sr mark")), $("sh").textContent); const w = q("#sr .item b").textContent; q("#sr .item").click(); await wait(60); check("검색: 눌러 이동", pos() === w, [w, pos()]);
      $("srch").click(); $("sq").value = "없는낱말임"; $("sq").oninput(); check("검색: 없을 때 안내", await until(() => $("sh").textContent.includes("없어요"))); shut();
    },
    async other() {
      $("fsb").click(); for (let i = 0; i < 6; i++) $("fsp").click(); check("글씨: 가장 크게", ls("fs") === 4); for (let i = 0; i < 6; i++) $("fsm").click(); check("글씨: 가장 작게", ls("fs") === 0); $("fsp").click(); shut();
      $("nav").click(); $("fbopen").click(); const u = decodeURIComponent($("fbgo").href); check("문의: 메일 주소·내용", u.startsWith("mailto:jinjinapps@gmail.com") && u.includes("성경 편지 "), u.slice(0, 260).replace(/\n/g, " ")); copied = null; $("fbcp").click(); await wait(80); check("문의: 주소 복사", copied === "jinjinapps@gmail.com", toast()); shut();
      $("nav").click(); check("뒤로 가기: 창만 닫음", appBack() === true && !isOpen()); check("뒤로 가기: 닫을 것 없음", appBack() === false);
    },
    async tip() {
      const C = window.Capacitor, native = C && C.isNativePlatform && C.isNativePlatform(); if (!native) { check("웹: 응원 탭 숨김", !$("tabT")); return; }
      check("응원: 탭이 보임", !!$("tabT") && vis($("tabT"))); if (!$("tabT")) return; const P = C.Plugins.NativePurchases, and = C.getPlatform() === "android", cons = []; say("INFO|결제 기능|" + Object.keys(P).join());
      for (const [n, o] of [["getProducts", { productIdentifiers: ["scrollbible.tip3000", "scrollbible.tip4000"], productType: "inapp" }], ["getPurchases", { productType: "inapp" }]]) { const r = await Promise.race([P[n](o).then(x => "답 " + JSON.stringify(x), e => "거절 " + (e.code || "") + " " + e.message), wait(40000).then(() => "답 없음")]); check(`진짜 결제 기능 ${n}이 대답함`, r !== "답 없음", r); }
      if (!and) check("아이폰: 이미지 공유 가능", !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(["x"])], "verse.png", { type: "image/png" })] }))); else check("안드로이드: 공유 기능 연결", typeof C.Plugins.ShareCard.share === "function");
      check("별점 기능 연결", typeof C.Plugins.InAppReview.requestReview === "function");
      // 진짜 결제창 대신 답만 바꿔서, 앱이 각 답을 맞게 처리하는지 봄
      let owned = [], ans; P.getProducts = async () => ({ products: [{ identifier: "scrollbible.tip3000", priceString: "₩3,333" }, { identifier: "scrollbible.tip4000", priceString: "₩4,444" }] }); P.getPurchases = async () => ({ purchases: owned }); P.consumePurchase = async o => { cons.push(o.purchaseToken); owned = owned.filter(x => x.purchaseToken !== o.purchaseToken); }; let calls = 0; P.purchaseProduct = async o => { calls++; await wait(150); if (!o.isConsumable) throw new Error("소모성 아님"); return ans(o); };
      const B = () => qa("#tips button"), err = (message, code) => () => { throw Object.assign(new Error(message), { code }); };
      await wait(4500); $("tabT").click(); check("응원: 상품 2개·스토어 가격", await until(() => /3,333/.test(B()[0].textContent) && /4,444/.test(B()[1].textContent)), B().map(b => b.textContent));
      const tryIt = async (a, name, want) => { ans = a; $("toast").textContent = ""; if (!B().length) $("tabT").click(); B()[0].click(); check(`응원: ${name} 중 버튼 잠김`, B().every(b => b.disabled)); await wait(600); check(`응원: ${name}`, toast() === want && B().length === 2 && B().every(b => !b.disabled), toast()); };
      await tryIt(and ? err("Purchase is not purchased", "USER_CANCELED") : err("User cancelled"), "취소", "결제 창을 여는 중이에요"); await tryIt(err("Billing is not available on this device.", "X"), "실패", "결제를 마치지 못했어요"); await tryIt(err(and ? "Purchase is pending" : "Transaction pending", and ? "PURCHASE_PENDING" : undefined), "대기", "결제 승인을 기다리고 있어요");
      if (and) { owned = [{ purchaseToken: "a", productIdentifier: "scrollbible.tip3000", purchaseState: "1" }, { purchaseToken: "b", productIdentifier: "scrollbible.tip4000", purchaseState: "2" }, { purchaseToken: "c", productIdentifier: "other", purchaseState: "1" }]; await tryIt(err("Purchase is not purchased", "ITEM_ALREADY_OWNED"), "이미 산 것", "지난 결제를 마무리했어요. 다시 눌러 주세요"); check("응원: 남은 결제만 마무리", cons.join() === "a" && ls("tipN") === 1 && ls("tipWait") === 0, [cons, ls("tipN")]); }
      const n0 = ls("tipN") || 0; calls = 0; ans = o => ({ productIdentifier: o.productIdentifier, purchaseToken: "t1", isAcknowledged: true }); B()[1].click(); shut(); await wait(30); $("tabT").click(); B()[0] && B()[0].click(); check("응원: 결제 두 번 안 됨", await until(() => q(".tipty")) && calls === 1, calls); check("응원: 감사 카드", q(".tipty").textContent.includes("히브리서 6:10") && ls("tipN") === n0 + 1, ls("tipN")); $("tipok").click(); $("tabT").click(); check("응원: 횟수 표시", $("panel").textContent.includes(`${n0 + 1}번 응원`)); shut();
    },
  };
  const ST = {
    ABBR: "창 출 레 민 신 수 삿 룻 삼상 삼하 왕상 왕하 대상 대하 스 느 에 욥 시 잠 전 아 사 렘 애 겔 단 호 욜 암 옵 욘 미 나 합 습 학 슥 말 마 막 눅 요 행 롬 고전 고후 갈 엡 빌 골 살전 살후 딤전 딤후 딛 몬 히 약 벧전 벧후 요일 요이 요삼 유 계".split(" "),
    async find(s) { $("srch").click(); $("sq").value = s; $("sf").dispatchEvent(new Event("submit", { cancelable: true })); shut(); await wait(50); },
    async size(i) { $("fsb").click(); for (let k = 0; k < 5; k++) $("fsm").click(); for (let k = 0; k < i; k++) $("fsp").click(); shut(); await wait(80); },
  };
  (async () => {
    const real = navigator.clipboard && navigator.clipboard.writeText; try { navigator.clipboard.writeText = async t => { copied = t; }; } catch (e) {}
    say(`INFO|기기|${innerWidth}x${innerHeight} ${navigator.userAgent}`);
    for (const k in S) { try { await S[k](); } catch (e) { check(k + " 중간에 멈춤", false, String(e && e.stack || e).slice(0, 400)); } try { shut(); } catch (e) {} await wait(50); }
    check("스크립트 오류 없음", !errs.length, errs.slice(0, 5));
    say(`DONE|성공 ${oks} 실패 ${fails}`); window.__st = { oks, fails }; document.title = `ST ${oks}/${fails}`;
  })();
})();
