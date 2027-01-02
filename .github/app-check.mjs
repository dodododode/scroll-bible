// 실제 안드로이드 앱(웹뷰) 안에서 확인: 응원 탭, 뒤로 가기, 공유 창. 디버그 빌드의 웹뷰에 붙어서 검사함
import { execSync } from "node:child_process";
const PKG = "io.github.dodododode.scrollbible";
const sh = c => execSync(c, { encoding: "utf8" }).trim();
const wait = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const check = (name, ok, got) => { console.log(`${ok ? "OK  " : "FAIL"} ${name}`, got ?? ""); if (!ok) bad++; };

sh(`adb forward tcp:9222 localabstract:webview_devtools_remote_${sh(`adb shell pidof ${PKG}`)}`);
const page = (await (await fetch("http://127.0.0.1:9222/json")).json()).find(t => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const wanted = {};
ws.onmessage = m => { const d = JSON.parse(m.data); wanted[d.id]?.(d.result); };
const js = async expression => { const r = await new Promise(ok => { wanted[++id] = ok; ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } })); }); return r.exceptionDetails ? "ERR " + r.exceptionDetails.exception?.description : r.result.value; };
const top = () => sh(`adb shell dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity" || true`);

console.log("web share in webview:", await js("typeof navigator.share"), "| registerPlugin:", await js("typeof Capacitor.registerPlugin"), "|", await js("navigator.userAgent"));
check("응원 탭이 보임", await js(`!!document.getElementById("tabT")`));
check("별점 기능 연결", await js(`typeof Capacitor.Plugins.InAppReview.requestReview === "function"`));
await js(`document.getElementById("tabT")?.click()`); await wait(1000);
check("응원 창 열림", await js(`document.getElementById("sheet").classList.contains("open") && !!document.querySelector(".tips button")`));
sh("adb exec-out screencap -p > launch-out/tip.png");
sh("adb shell input keyevent 4"); await wait(1500);
check("뒤로 가기는 창만 닫음", (await js(`!document.getElementById("sheet").classList.contains("open")`)) === true && top().includes(PKG), top());
await js(`document.querySelector(".sd").click()`); await wait(3000);
await js(`document.getElementById("shgo").click()`); await wait(4000);
sh("adb exec-out screencap -p > launch-out/share.png");
check("공유 창이 뜸", /chooser|resolver/i.test(top()), top());
sh("adb shell input keyevent 4"); await wait(1500);
sh("adb shell input keyevent 4"); await wait(1500);
check("공유 뒤 다시 앱", top().includes(PKG), top());
sh("adb shell input keyevent 4"); await wait(2000);
check("닫을 창이 없으면 앱을 나감", !top().includes(PKG), top());

// 진짜 손가락 넘기기: 앞으로 15번, 뒤로 25번. 한 번에 한 구절씩만 움직여야 함(건너뛰면 실패)
sh(`adb shell monkey -p ${PKG} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`); await wait(2500);
await js(`(async()=>{const B=await(await fetch("bible.json")).json();window.__o=[];B.forEach(k=>k.c.forEach((ch,c)=>{if(!c)__o.push(k.n+" 소개");ch.forEach((t,v)=>{if(t!=="")__o.push(k.n+" "+(c+1)+":"+(v+1))})}))})()`);
await js(`localStorage.setItem("tour1","1");document.getElementById("tabB").click();document.getElementById("srch").click();document.getElementById("sq").value="옵1:15";document.getElementById("sf").dispatchEvent(new Event("submit",{cancelable:true}))`); await wait(1500);
const at = () => js(`__o.indexOf(document.getElementById("pos").textContent.replace(/-\\d+$/,""))`);
const [W, H] = sh("adb shell wm size").match(/(\d+)x(\d+)\s*$/).slice(1).map(Number); let was = await at(), jumps = []; const from = was;
for (let i = 0; i < 40; i++) { const up = i < 15; sh(`adb shell input swipe ${W / 2} ${Math.round(H * (up ? .7 : .25))} ${W / 2} ${Math.round(H * (up ? .25 : .7))} 120`); await wait(600); const now = await at(); jumps.push(now - was); was = now; }
check("손가락으로 넘기기: 건너뛰지 않음", jumps.every((d, i) => i < 15 ? d === 1 : d === -1), jumps.join(" ") + " 합계 " + (was - from));
sh("adb exec-out screencap -p > launch-out/swipe.png");
ws.close();
process.exit(bad ? 1 : 0);
