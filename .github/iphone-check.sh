# 가상 아이폰에서 진짜 앱 빌드를 켜고 자체 점검 결과를 모음 (큰 폰, 가장 작은 폰)
APP=$(find app/ios/App/build/Build/Products -name "App.app" | head -1); PKG=io.github.dodododode.scrollbible; BAD=
RT=$(xcrun simctl list runtimes | grep -o "com.apple.CoreSimulator.SimRuntime.iOS-[0-9-]*" | tail -1); echo "$APP $RT"
for T in "iPhone 16 Pro" "iPhone SE (3rd generation)"; do
  echo "=== 자체 점검: $T ==="
  ID=$(xcrun simctl create st "$T" "$RT") || { BAD=1; continue; }
  xcrun simctl boot $ID; xcrun simctl bootstatus $ID >/dev/null
  xcrun simctl install $ID "$APP"
  xcrun simctl launch --console-pty $ID $PKG > out.txt 2>&1 &
  for k in $(seq 1 70); do sleep 4; grep -aq "ST|DONE" out.txt && break; done
  grep -ao "ST|.*" out.txt | tr -d '\r'; grep -aq "ST|DONE|.*실패 0" out.txt || { BAD=1; grep -av "ST|" out.txt | cut -c1-300 | tail -30; }
  xcrun simctl io $ID screenshot s.png >/dev/null; sips -s format jpeg -s formatOptions 60 --resampleWidth 300 s.png --out s.jpg >/dev/null; echo "IMG|ios-${T// /}|$(base64 -i s.jpg | tr -d '\n')"
  xcrun simctl shutdown $ID; xcrun simctl delete $ID
done
[ -z "$BAD" ] || exit 1
echo IPHONE_OK
