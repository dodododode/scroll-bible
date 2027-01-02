set -x
mkdir -p launch-out
APK=app/android/app/build/outputs/apk/debug/app-debug.apk
PKG=io.github.dodododode.scrollbible
adb logcat -G 8M; adb logcat -c
if [ -f old.apk ]; then adb install -r old.apk; for i in 1 2 3 4 5; do adb shell am force-stop $PKG; adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 12; adb shell pidof $PKG && echo "OLD$i ALIVE" || echo "OLD$i DEAD"; done; adb uninstall $PKG; fi
adb install -r $APK
for i in 1 2 3 4 5; do
  adb shell am force-stop $PKG
  [ $i = 1 ] && adb shell pm clear $PKG
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1
  sleep 25
  adb exec-out screencap -p > launch-out/launch$i.png
  if adb shell pidof $PKG; then echo "RUN$i ALIVE"; else echo "RUN$i DEAD"; DEAD=1; fi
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
[ -z "$DEAD" ] || exit 1
echo LAUNCH_OK
