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
def splash(p):
    w,h=Image.open(p).size; im=Image.new('RGB',(w,h),bg); k=int(min(w,h)*0.32); s=ic.resize((k,k),Image.LANCZOS)
    im.paste(s,((w-k)//2,(h-k)//2),s); im.save(p)
for p in glob.glob(f'{R}/drawable*/splash.png'): splash(p)
x=f'{R}/values/ic_launcher_background.xml'
open(x,'w').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#%02X%02X%02X</color>\n</resources>\n'%bg)
A=f'{H}/ios/App/App/Assets.xcassets'
for p in glob.glob(f'{A}/AppIcon.appiconset/*.png'):
    n=Image.open(p).size[0]; im=Image.new('RGB',(n,n),bg); r=mk.resize((n,n),Image.LANCZOS); im.paste(r,(0,0),r); im.save(p)
for p in glob.glob(f'{A}/Splash.imageset/*.png'): splash(p)
print('done', bg)
