# 시험용 빌드에만 자체 점검을 붙임: add-selftest.sh <index.html 경로>
python3 - "$1" <<'P'
import sys
p=sys.argv[1]; s=open(p,encoding='utf-8').read(); t=open('.github/selftest.js',encoding='utf-8').read()
i=s.rindex('</body>'); open(p,'w',encoding='utf-8').write(s[:i]+'<script>'+t+'</script>'+s[i:])
P
