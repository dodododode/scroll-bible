# 가상 아이폰에서 진짜 앱 빌드를 켜고 자체 점검 결과를 모음 (큰 폰, 가장 작은 폰)
APP=$(find app/ios/App/build/Build/Products -name "App.app" | head -1); PKG=io.github.dodododode.scrollbible; BAD=
RT=$(xcrun simctl list runtimes | grep -o "com.apple.CoreSimulator.SimRuntime.iOS-[0-9-]*$" | tail -1); echo "$APP $RT"
# 보통 앱은 그대로 두고, 복사본에만 자체 점검을 붙임
cp -R "$APP" plain.app; bash .github/add-selftest.sh "$APP/public/index.html"
shot() { xcrun simctl io $ID screenshot s.png >/dev/null; sips -s format jpeg -s formatOptions 60 --resampleWidth 300 s.png --out s.jpg >/dev/null; echo "IMG|$1|$(base64 -i s.jpg | tr -d '\n')"; }
for T in "iPhone 16 Pro" "iPhone SE (3rd generation)"; do
  echo "=== 자체 점검: $T ==="
  ID=$(xcrun simctl create st "$T" "$RT") || { BAD=1; continue; }
  xcrun simctl boot $ID; xcrun simctl bootstatus $ID >/dev/null
  xcrun simctl install $ID plain.app
  if maestro --device $ID test .github/iphone-swipe.yaml > m.txt 2>&1; then echo "ST|OK|아이폰 손가락 넘기기·누르기"; else BAD=1; echo "ST|FAIL|아이폰 손가락 넘기기·누르기"; tail -40 m.txt; fi
  shot "ios-swipe-${T// /}"
  xcrun simctl uninstall $ID $PKG; xcrun simctl install $ID "$APP"
  xcrun simctl launch --console-pty $ID $PKG > out.txt 2>&1 &
  for k in $(seq 1 70); do sleep 4; grep -aq "ST|DONE" out.txt && break; done
  grep -ao "ST|.*" out.txt | tr -d '\r'; grep -aq "ST|DONE|.*실패 0" out.txt || { BAD=1; grep -av "ST|" out.txt | cut -c1-300 | tail -30; }
  shot "ios-${T// /}"
  xcrun simctl shutdown $ID; xcrun simctl delete $ID
done
[ -z "$BAD" ] || exit 1
echo IPHONE_OK
