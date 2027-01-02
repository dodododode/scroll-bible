# 앱을 켜는 순간(봉투 화면 → 첫 화면)을 녹화해 장면을 한 줄로 이어 붙임. before = 지금 main, after = 이 브랜치
# 결과 그림은 로그에 IMG|이름|base64 로 남김
PKG=io.github.dodododode.scrollbible
strip() { # 동영상 이름: 같은 장면은 빼고 앞에서부터 14장
  ffmpeg -v error -y -i $1 -vf "fps=12,mpdecimate=hi=300:lo=150:frac=0.02,scale=150:-2,tile=14x1:padding=4:color=gray" -frames:v 1 -q:v 5 $2.jpg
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
ios)
  for v in before after; do
    d=.; [ $v = before ] && { git worktree add -f ../old origin/main; d=../old; }
    (cd $d/app && npm ci --silent && npm run -s copy-web && npx cap sync ios && cd ios/App && xcodebuild -project App.xcodeproj -scheme App -sdk iphonesimulator -configuration Debug -derivedDataPath build CODE_SIGNING_ALLOWED=NO build | grep -E "error:|warning: .*(storyboard|xcassets)|BUILD") 
    cp -R "$(find $d/app/ios/App/build/Build/Products -name App.app | head -1)" $v.app || exit 1
  done
  xcrun simctl list runtimes; RTS=$(xcrun simctl list runtimes | grep -o "com.apple.CoreSimulator.SimRuntime.iOS-[0-9-]*")
  NEW=$(echo "$RTS" | tail -1); OLD=$(echo "$RTS" | head -1)
  one() { # 이름 기종 버전
    local n=$1 ID=$(xcrun simctl create bt$1 "$2" "$3"); xcrun simctl bootstatus $ID -b >/dev/null
    for v in before after; do
      xcrun simctl uninstall $ID $PKG; xcrun simctl install $ID $v.app; sleep 3
      for m in light dark; do
        xcrun simctl ui $ID appearance $m; sleep 2
        # 손가락으로 아이콘을 눌러서 켬(명령으로 켜면 켜는 화면이 안 나옴)
        xcrun simctl io $ID recordVideo --codec h264 --force $n.mov 2>/dev/null & local R=$!
        maestro --device $ID test .github/iphone-icon.yaml > $n.txt 2>&1 || tail -15 $n.txt
        sleep 4; kill -INT $R; wait $R; strip $n.mov boot-ios-$n-$v-$m
        xcrun simctl terminate $ID $PKG; sleep 1
      done
      # 새로 깔고 처음 켤 때 글이 뜨기까지 몇 초인지 3번
      xcrun simctl ui $ID appearance light
      for k in 1 2 3; do
        xcrun simctl uninstall $ID $PKG; xcrun simctl install $ID $v.app; sleep 1; local t=$(date +%s); xcrun simctl launch $ID $PKG >/dev/null; local s=안뜸
        for q in $(seq 1 60); do xcrun simctl io $ID screenshot $n.png >/dev/null 2>&1; sips -s format jpeg --resampleWidth 200 $n.png --out $n.jpg >/dev/null; [ $(wc -c < $n.jpg) -gt 12000 ] && { s=$(( $(date +%s)-t )); break; }; sleep .5; done
        echo "BOOT|처음 켜기 $n $v $k: $s초 ($(wc -c < $n.jpg))"
      done
      # 편지의 "이 장 읽기"를 눌렀을 때 그 구절이 맞게 뜨는지 (전후 비교 사진)
      maestro --device $ID test .github/iphone-open.yaml > $n.txt 2>&1 || tail -15 $n.txt
      xcrun simctl io $ID screenshot $n.png >/dev/null 2>&1; sips -s format jpeg -s formatOptions 75 --resampleWidth 600 $n.png --out $n.jpg >/dev/null; echo "IMG|open-ios-$n-$v|$(base64 < $n.jpg | tr -d '\n')"
    done
    xcrun simctl shutdown $ID; xcrun simctl delete $ID
  }
  one max "iPhone 16 Pro Max" $NEW; one se "iPhone SE (3rd generation)" $OLD ;;
esac
[ -z "$BAD" ]
