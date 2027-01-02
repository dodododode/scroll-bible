# 앱을 켜는 순간(봉투 화면 → 첫 화면)을 녹화해 장면을 한 줄로 이어 붙임. before = 지금 main, after = 이 브랜치
# 결과 그림은 로그에 IMG|이름|base64 로 남김
PKG=io.github.dodododode.scrollbible
strip() { # 동영상 이름: 같은 장면은 빼고 앞에서부터 14장
  ffmpeg -v error -y ${3:+-sseof -$3} -i $1 -vf "fps=12,mpdecimate=hi=300:lo=150:frac=0.02,scale=150:-2,tile=14x${4:-1}:padding=4:color=gray" -frames:v 1 -q:v 5 $2.jpg
  [ -s $2.jpg ] && echo "IMG|$2|$(base64 < $2.jpg | tr -d '\n')" || echo "BOOT|그림 없음 $2"
}
case $1 in
build-android)
  for v in before after; do
    d=.; [ $v = before ] && { git worktree add -f ../old origin/main; d=../old; }
    (cd $d/app && npm ci --silent && npm run -s copy-web && npx cap sync android && cd android && ./gradlew assembleDebug --no-daemon -q) || exit 1
    cp $d/app/android/app/build/outputs/apk/debug/app-debug.apk $v.apk
  done ;;
android)
  API=$(adb shell getprop ro.build.version.sdk | tr -d '\r'); ICON=; [ $API -ge 33 ] && ICON=--splashscreen-show-icon
  for s in "tall 1080x2400 420" "small 720x1280 320"; do set -- $s
    adb shell wm size $2; adb shell wm density $3
    for v in before after; do
      adb uninstall $PKG >/dev/null 2>&1; adb install -r $v.apk >/dev/null
      adb shell am start -n $PKG/.MainActivity >/dev/null; sleep 12 # 첫 설치 준비는 빼고 평소 켜는 모습을 봄
      for m in no yes; do
        adb shell cmd uimode night $m >/dev/null; adb shell am force-stop $PKG; adb shell input keyevent HOME; sleep 2
        adb shell screenrecord --time-limit 7 /sdcard/b.mp4 & R=$!
        sleep 1.5; adb shell am start $ICON -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n $PKG/.MainActivity | grep -E "TotalTime|Error"; wait $R; sleep 1
        adb pull /sdcard/b.mp4 b.mp4 >/dev/null; strip b.mp4 boot-a$API-$1-$v-night_$m
        adb shell pidof $PKG >/dev/null || { echo "BOOT|꺼짐 $v"; BAD=1; }
      done
    done
  done ;;
ios-phone) # 사용자 폰과 같은 기종(아이폰 13 Pro Max, 가장 새 iOS)에서 지금 스토어 버전과 이 브랜치를 사람처럼 써 보고 비교
  xcodebuild -version; xcrun simctl list runtimes
  for v in store after; do
    d=.; [ $v = store ] && { git worktree add -f ../old 16ce0ec; d=../old; } # 1.4로 나간 커밋
    (cd $d/app && npm ci --silent && npm run -s copy-web && npx cap sync ios && cd ios/App && xcodebuild -project App.xcodeproj -scheme App -sdk iphonesimulator -configuration Debug -derivedDataPath build CODE_SIGNING_ALLOWED=NO build | grep -E "error:|BUILD")
    cp -R "$(find $d/app/ios/App/build/Build/Products -name App.app | head -1)" $v.app || exit 1
  done
  cp -R after.app self.app; bash .github/add-selftest.sh self.app/public/index.html
  RT=$(xcrun simctl list runtimes | grep -o "com.apple.CoreSimulator.SimRuntime.iOS-[0-9-]*$" | tail -1); ID=$(xcrun simctl create ph "iPhone 13 Pro Max" $RT) || exit 1; echo "BOOT|기종 $RT"
  xcrun simctl bootstatus $ID -b >/dev/null; sleep 20
  for v in store after; do
    xcrun simctl uninstall $ID $PKG; xcrun simctl install $ID $v.app; rm -f p-*.png
    maestro --device $ID test .github/iphone-user.yaml > m.txt 2>&1; grep -E "COMPLETED|FAILED|WARN" m.txt | sed "s/^/BOOT|$v /"
    for f in p-*.png; do sips -s format jpeg -s formatOptions 65 --resampleWidth 390 $f --out o.jpg >/dev/null; echo "IMG|ph-$v-${f%.png}|$(base64 < o.jpg | tr -d '\n')"; done
  done
  xcrun simctl uninstall $ID $PKG; xcrun simctl install $ID self.app; xcrun simctl launch --console-pty $ID $PKG > out.txt 2>&1 &
  for k in $(seq 1 90); do sleep 4; grep -aq "ST|DONE" out.txt && break; done; grep -ao "ST|.*" out.txt | tr -d '\r'
  xcrun simctl uninstall $ID $PKG; xcrun simctl install $ID after.app
  maestro --device $ID test .github/iphone-swipe.yaml > m.txt 2>&1 && echo "ST|OK|손가락 넘기기" || { echo "ST|FAIL|손가락 넘기기"; tail -30 m.txt; } ;;
ios-splash) # 켜는 화면이 검게 나오는 까닭 찾기: 지금 방식(story) / Info.plist 방식(plist)
  (cd app && npm ci --silent && npm run -s copy-web && npx cap sync ios && cd ios/App && xcodebuild -project App.xcodeproj -scheme App -sdk iphonesimulator -configuration Debug -derivedDataPath build CODE_SIGNING_ALLOWED=NO build | grep -E "error:|BUILD")
  A=$(find app/ios/App/build/Build/Products -name App.app | head -1); cp -R $A story.app; cp -R $A plist.app; cp -R $A signed.app
  find $A -maxdepth 2 | grep -iE "story|lproj|Assets" ; plutil -p $A/Info.plist | grep -iE "launch|storyb|CFBundleSupp|MinimumOS"
  B=/usr/libexec/PlistBuddy; $B -c "Delete :UILaunchStoryboardName" -c "Add :UILaunchScreen dict" -c "Add :UILaunchScreen:UIColorName string SplashBg" -c "Add :UILaunchScreen:UIImageName string SplashIcon" plist.app/Info.plist
  codesign -s - -f --deep signed.app
  RTS=$(xcrun simctl list runtimes | grep -o "com.apple.CoreSimulator.SimRuntime.iOS-[0-9-]*$")
  go() {
    local n=$1 ID=$(xcrun simctl create sp$1 "$2" "$3"); xcrun simctl bootstatus $ID -b >/dev/null; sleep 20
    for v in story plist signed; do for m in light; do
      xcrun simctl ui $ID appearance $m; xcrun simctl uninstall $ID $PKG; xcrun simctl install $ID $v.app; sleep 5
      xcrun simctl io $ID recordVideo --codec h264 --force $n.mov 2>/dev/null & local R=$!
      xcrun simctl spawn $ID log stream --style compact --predicate 'process == "SpringBoard" OR process CONTAINS "splashboard" OR subsystem CONTAINS "SplashBoard"' > $n.log 2>&1 & local L=$!
      sleep 3; xcrun simctl launch $ID $PKG >/dev/null; sleep 8; kill -INT $R; wait $R; strip $n.mov splash-$n-$v-$m
      kill $L; grep -iE "splashboard|XBLaunch|launch ?(image|screen|storyboard|interface)" $n.log | cut -c1-330 | head -25 | sed "s/^/LOG $n $v: /"
      xcrun simctl terminate $ID $PKG
    done; done; xcrun simctl shutdown $ID; xcrun simctl delete $ID
  }
  go p13 "iPhone 13 Pro Max" $(echo "$RTS" | tail -1) ;;
ios)
  for v in before after; do
    d=.; [ $v = before ] && { git worktree add -f ../old origin/main; d=../old; }
    (cd $d/app && npm ci --silent && npm run -s copy-web && npx cap sync ios && cd ios/App && xcodebuild -project App.xcodeproj -scheme App -sdk iphonesimulator -configuration Debug -derivedDataPath build CODE_SIGNING_ALLOWED=NO build | grep -E "error:|warning: .*(storyboard|xcassets)|BUILD") 
    cp -R "$(find $d/app/ios/App/build/Build/Products -name App.app | head -1)" $v.app || exit 1
  done
  xcrun simctl list runtimes; RTS=$(xcrun simctl list runtimes | grep -o "com.apple.CoreSimulator.SimRuntime.iOS-[0-9-]*$")
  NEW=$(echo "$RTS" | tail -1); OLD=$(echo "$RTS" | head -1)
  one() { # 이름 기종 버전
    local n=$1 ID=$(xcrun simctl create bt$1 "$2" "$3"); xcrun simctl bootstatus $ID -b >/dev/null
    for v in before after; do
      xcrun simctl uninstall $ID $PKG; xcrun simctl install $ID $v.app; sleep 3
      for m in light dark; do
        xcrun simctl ui $ID appearance $m; sleep 2
        # 손가락으로 아이콘을 눌러서 켬(명령으로 켜면 켜는 화면이 안 나옴)
        xcrun simctl io $ID recordVideo --codec h264 --force $n.mov 2>/dev/null & local R=$!
        maestro --device $ID test .github/iphone-icon-$n.yaml > $n.txt 2>&1 || tail -15 $n.txt
        sleep 4; kill -INT $R; wait $R; strip $n.mov boot-ios-$n-$v-$m 26 3
        xcrun simctl terminate $ID $PKG; sleep 1
      done
    done
    xcrun simctl shutdown $ID; xcrun simctl delete $ID
  }
  one max "iPhone 16 Pro Max" $NEW; one se "iPhone SE (3rd generation)" $OLD ;;
esac
[ -z "$BAD" ]
