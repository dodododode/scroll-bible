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
ws.close();
process.exit(bad ? 1 : 0);
