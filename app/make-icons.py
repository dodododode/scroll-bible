# Builds Android/iOS launcher icons and splash screens from ../icons
from PIL import Image, ImageDraw
import glob, os
H=os.path.dirname(os.path.abspath(__file__))
ic=Image.open(f'{H}/../icons/icon-512.png').convert('RGBA')
mk=Image.open(f'{H}/../icons/icon-maskable-512.png').convert('RGBA')
bg=mk.getpixel((5,5))[:3]
R=f'{H}/android/app/src/main/res'
for d,s in {'mdpi':1,'hdpi':1.5,'xhdpi':2,'xxhdpi':3,'xxxhdpi':4}.items():
    n=int(48*s); r=ic.resize((n,n),Image.LANCZOS); r.save(f'{R}/mipmap-{d}/ic_launcher.png')
    m=Image.new('L',(n,n),0); ImageDraw.Draw(m).ellipse((0,0,n-1,n-1),fill=255)
    o=Image.new('RGBA',(n,n),(0,0,0,0)); o.paste(r,(0,0),m); o.save(f'{R}/mipmap-{d}/ic_launcher_round.png')
    f=int(108*s); mk.resize((f,f),Image.LANCZOS).save(f'{R}/mipmap-{d}/ic_launcher_foreground.png')
def envelope(w):
    # 아이콘에서 봉투 그림만 오려냄(바탕은 투명) → 밝은 화면·어두운 화면 모두에 씀
    k=3; n=512*k; im=ic.resize((n,n),Image.LANCZOS); flat=Image.new('RGB',(n,n),bg); flat.paste(im,(0,0),im)
    f=flat.copy()
    for c in ((n//2,2),(n//2,n-3),(2,n//2),(n-3,n//2)): ImageDraw.floodfill(f,c,(255,0,255),thresh=9)
    m=Image.new('L',(n,n),255); m.putdata([0 if q==(255,0,255) else 255 for q in f.getdata()])
    o=flat.convert('RGBA'); o.putalpha(m); o=o.crop(m.getbbox()); return o.resize((w,round(w*o.height/o.width)),Image.LANCZOS)
x=f'{R}/values/ic_launcher_background.xml'
open(x,'w').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#%02X%02X%02X</color>\n</resources>\n'%bg)
A=f'{H}/ios/App/App/Assets.xcassets'
for p in glob.glob(f'{A}/AppIcon.appiconset/*.png'):
    n=Image.open(p).size[0]; im=Image.new('RGB',(n,n),bg); r=mk.resize((n,n),Image.LANCZOS); im.paste(r,(0,0),r); im.save(p)
# 켜는 순간 화면: 바탕색은 values*/colors.xml(안드로이드)·SplashBg(아이폰), 봉투 그림만 여기서 만듦
for i in (1,2,3): envelope(150*i).save(f'{A}/SplashIcon.imageset/splash-icon@{i}x.png')
c=Image.new('RGBA',(1152,1152),(0,0,0,0)); e=envelope(560); c.paste(e,((1152-e.width)//2,(1152-e.height)//2),e)
os.makedirs(f'{R}/drawable-xxxhdpi',exist_ok=True); c.save(f'{R}/drawable-xxxhdpi/splash_icon.png')
print('done', bg)
