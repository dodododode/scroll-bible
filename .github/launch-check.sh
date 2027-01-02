set -x
mkdir -p launch-out
APK=app/android/app/build/outputs/apk/debug/app-debug.apk
PKG=io.github.dodododode.scrollbible
adb logcat -G 8M; adb logcat -c
adb install -r $APK
for i in 1 2 3; do
  adb shell am force-stop $PKG
  [ $i = 1 ] && adb shell pm clear $PKG
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1
  sleep 25
  adb exec-out screencap -p > launch-out/launch$i.png
  if adb shell pidof $PKG; then echo "RUN$i ALIVE"; else echo "RUN$i DEAD"; fi
  adb shell input swipe 500 1500 500 500 300; sleep 3
  adb exec-out screencap -p > launch-out/swipe$i.png
done
node .github/app-check.mjs; APPCHECK=$?
adb logcat -d > launch-out/logcat.txt
grep -E "FATAL EXCEPTION|ANR in| E AndroidRuntime" launch-out/logcat.txt > launch-out/crash.txt || true
grep -iE "chromium|Capacitor|Console" launch-out/logcat.txt | tail -200 > launch-out/web.txt || true
echo "--- app process ---"; adb logcat -d -b all | grep -aE "$PKG|Fatal signal|lowmemorykiller|WATCHDOG" | grep -aE "am_proc_start|am_proc_died|am_kill|am_crash|am_anr|Fatal signal|has died|Killing|lowmemorykiller|WATCHDOG|Process .* exited" | cut -c1-300 | tail -60
echo "--- web console errors ---"; grep -iE "Uncaught|Error|Exception" launch-out/web.txt | head -30
if [ -s launch-out/crash.txt ]; then cat launch-out/crash.txt; exit 1; fi
[ $APPCHECK = 0 ] || exit 1

# 모든 화면 자체 점검: 보통 폰 / 작은 폰+큰 글자 설정 / 인터넷 없음
st_run() {
  echo "=== 자체 점검: $1 ==="
  adb shell am force-stop $PKG; adb logcat -c
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null
  for k in $(seq 1 60); do sleep 4; adb logcat -d | grep -aq "ST|DONE" && break; done
  adb logcat -d | grep -ao "ST|.*" > launch-out/st.txt; cat launch-out/st.txt
  grep -q "ST|DONE|.*실패 0$" launch-out/st.txt || ST_BAD=1
}
shot() { adb exec-out screencap -p > launch-out/$1.png; convert launch-out/$1.png -resize 300x -quality 60 launch-out/$1.jpg; echo "IMG|$1|$(base64 -w0 launch-out/$1.jpg)"; }
set +x
adb shell pm clear $PKG; adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 10; shot letter
adb shell settings put system font_scale 1.3; adb shell wm size 720x1280; adb shell wm density 320; adb shell am force-stop $PKG; adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 10; shot small-letter
adb uninstall $PKG; adb install -r selftest.apk
st_run "작은 폰 360x640, 폰 글자 크기 1.3배"; shot small-end
adb shell settings put system font_scale 1.0; adb shell wm size reset; adb shell wm density reset
st_run "보통 폰"
adb shell svc wifi disable; adb shell svc data disable; sleep 3
st_run "인터넷 없음"
[ -z "$ST_BAD" ] || exit 1
echo LAUNCH_OK
