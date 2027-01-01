# cards/*.svg -> 32x52 見本
import sys,os,glob,subprocess,base64
from PIL import Image,ImageChops
src,tmp,out=sys.argv[1:]
rows=[]
for f in sorted(glob.glob(src+'/*.svg')):
    i=os.path.basename(f)[:-4];p=f'{tmp}/{i}.png'
    subprocess.run(['sips','-s','format','png','-Z','640',f,'--out',p],stdout=subprocess.DEVNULL,check=True)
    im=Image.open(p).convert('RGBA');bg=Image.new('RGBA',im.size,'white');bg.alpha_composite(im)
    im=bg.convert('RGB');enc=lambda m:base64.b64encode(m.resize((32,52),Image.BOX).tobytes()).decode()
    rows.append((i,enc(im)))
    if i=='04-tane':  # 鳥を上寄りに描くメーカーが多いので、絵を上にずらした見本も作る
        w,h=im.size;b=round(w*.05);v=im.copy();v.paste(im.crop((b,round(h*.14),w-b,h-b)),(b,b));rows.append((i+'~up',enc(v)))
    if i=='05-tanzaku':  # 葉が高く、花を短冊の左に描くメーカーもある
        w,h=im.size;B=lambda a,b,c,d:(round(w*a),round(h*b),round(w*c),round(h*d))
        red=Image.eval(im.split()[0],lambda x:255 if x>170 else 0);g=Image.eval(im.split()[1],lambda x:255 if x<90 else 0)
        mask=ImageChops.multiply(red,g);box=B(.57,.27,.94,.53);flower=im.crop(box).transpose(Image.FLIP_LEFT_RIGHT)
        v=im.copy();v.paste('white',mask=mask);v.paste('white',box)
        b=B(.06,.24,.94,.96);v.paste(v.crop(B(.06,.5,.94,.96)).resize((b[2]-b[0],b[3]-b[1])),b)
        v.paste(flower,B(.05,.38,.42,.64)[:2]);v.paste(im,(round(w*.05),-round(h*.07)),mask);rows.append((i+'~left',enc(v)))
open(out,'w').write("// cards/ の画像を 32×52 画素に縮めた見本（CC BY-SA 4.0: Louie Mantia、すけじょ）。tools/make-templates.py で作成。\n(function (root) {\n  const t = {\n"+''.join(f"    '{i}': '{b}',\n" for i,b in rows)+"  };\n  if (typeof module !== 'undefined' && module.exports) module.exports = t;\n  else root.HanafudaTemplates = t;\n})(typeof self !== 'undefined' ? self : this);\n")
