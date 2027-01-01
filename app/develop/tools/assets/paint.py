from math import sin, pi
from pathlib import Path
import random
from PIL import Image, ImageDraw, ImageColor

random.seed(119)
ri = random.randint
rf = random.random
art = Path(__file__).resolve().parents[3] / "core" / "styles" / "retro" / "backgrounds"
art.mkdir(parents=True, exist_ok=True)

def rgb(c):
    return ImageColor.getrgb("#" + c) if isinstance(c, str) else c

def mix(a, b, t):
    return tuple(round(x * (1-t) + y*t) for x, y in zip(rgb(a), rgb(b)))

def sky(width, height, colors):
    global pic, pen, w, h
    w, h = width, height
    pic = Image.new("RGB", (w,h))
    pen = ImageDraw.Draw(pic)
    for (a,c), (b,d) in zip(colors, colors[1:]):
        for y in range(a,b):
            pen.line((0,y,w,y), mix(c,d,(y-a)/(b-a)))

def glow(x,y,rx,ry,c,amount):
    for u in range(max(0,x-rx),min(w,x+rx)):
        for v in range(max(0,y-ry),min(h,y+ry)):
            r = ((x-u)/rx)**2+((y-v)/ry)**2
            if r < 1:
                pic.putpixel((u,v),mix(pic.getpixel((u,v)),c,(1-r)**2*amount))

def stars(n, floor, strength):
    for _ in range(n):
        x,y = ri(1,w-2),ri(0,floor)
        base = pic.getpixel((x,y))
        bright = rf()
        tint = random.choice(["6ce8f3","baa0ff","e6e3ff","ffe0bb"])
        if bright > .94:
            glow(x,y,5,5,tint,.16*strength)
            col = mix(base,tint,.42*strength)
            size = ri(1,2)
            pen.line((x-size,y,x+size,y),col)
            pen.line((x,y-size,x,y+size),col)
        pic.putpixel((x,y),mix(base,tint,(.12+.82*bright**2)*strength))

def streak(x,y,length,tint):
    for i in range(length):
        point = (x+i,y-i//3)
        pic.putpixel(point, mix(pic.getpixel(point),tint,.8*(1-i/length)**2))
    glow(x,y,5,4,tint,.28)

def cloud(x,y,length,shade):
    for _ in range(length//5):
        pos = rf()
        r = round(length*(.012+.12*rf()))
        u, v = round(x+pos*length),y-int(rf()*length*.072*sin(pos*pi))
        pen.rectangle((u-r,v,u+r,v+ri(0,2)),rgb(shade))
    for _ in range(4):
        p,q=x+ri(0,length),y+ri(1,6)
        pen.line((p,q,p+ri(1,length//3),q),rgb(shade))

def ridge(nodes, base, edge, rough, end):
    line = [0]*w
    def segment(x0,y0,x1,y1):
        if x1-x0 <= 1:
            line[x0] = int(y0)
            return
        x=(x0+x1)//2
        y=(y0+y1)/2+(rf()-.5)*rough*(x1-x0)**.72
        segment(x0,y0,x,y)
        segment(x,y,x1,y1)
    for p,q in zip(nodes,nodes[1:]):
        segment(*p,*q)
    for x,y in enumerate(line):
        pen.line((x,y,x,end),rgb(base))
    for x,y in enumerate(line):
        sign=1 if x<w/2 else -1
        slope = (line[min(w-1,max(x+4*sign,0))]-y)/4
        if slope > .1:
            depth = min(ri(2,8),end-y)
            col = mix(base,edge,min(1,.32+.28*slope+.25*rf()))
            pen.line((x,y,x-sign*depth,y+depth),mix(base,col,.48))
            pen.line((x,y,x,y+ri(0,2)),col)
        elif rf()<.2:
            pic.putpixel((x,y),mix(base,edge,.35))

def pine(x,y,size,col):
    pen.line((x,y-size,x,y),rgb(col))
    for i in range(2,size):
        radius = max(1,int(i*.20*(1-.48*((i%max(3,size//7))/(size/7)))))
        pen.line((x-ri(radius//2,radius),y-size+i,x+ri(radius//2,radius),y-size+i),rgb(col))

def lake(y, middle, tint, density, reach):
    for v in range(y,h):
        t=(v-y)/(h-y)
        spread=reach*(.62+t)
        for _ in range(density):
            x=ri(0,w-1)
            strength=max(0,1-abs(x-middle)/spread)**1.4
            length=ri(1,round(5+15*t))
            c=mix(pic.getpixel((x,v)),tint,(.065+strength*.6)*rf()*(1-t)**.6)
            pen.line((x,v,x+length,v),c)

sky(800,480,[(0,"07091d"),(121,"0e1031"),(235,"1c1441"),(302,"3e1e63"),
  (344,"83377e"),(367,"d15380"),(388,"ff917a"),(395,"542573"),(440,"171334"),(480,"0a0a20")])
glow(28,325,290,160,"9933c3",.09)
glow(760,345,225,130,"ff5e89",.1)
stars(600,323,.85)
for p in [(35,71,43,"89cfff"),(733,113,22,"ffa5da"),(168,197,37,"9796f8"),(631,44,39,"93daff")]:
    streak(*p)
for y,shade in [(255,"362057"),(282,"522568"),(317,"7b357d"),(347,"c04b86"),(360,"ed687d")]:
    cloud(ri(-70,90),y,ri(85,205),shade)
    cloud(ri(585,710),y+ri(-7,8),ri(85,205),shade)
ridge([(0,302),(76,327),(118,310),(180,348),(255,322),(480,344),(576,323),(606,343),(675,313),(743,331),(800,289)],
      "53256c","d45095",1.5,393)
ridge([(0,267),(30,289),(50,280),(126,354),(184,317),(220,337),(360,360),(558,355),(635,335),(674,359),(770,279),(800,316)],
      "281b52","99489c",1.4,394)
ridge([(0,304),(53,339),(91,331),(157,375),(201,357),(282,376),(603,375),(684,369),(727,343),(752,345),(800,305)],
      "191440","633274",1.1,397)
lake(397,110,"e35a90",78,164)
lake(397,680,"ef5d98",78,142)
for edge in [0,799]:
    sgn=1 if edge==0 else -1
    for n,c in [(268,"12102f"),(202,"0c0c22"),(144,"07091c")]:
        y0=427+round((268-n)*.52)
        for k in range(n):
            x=edge+sgn*k
            y=int(y0-(n-k)*.34+sin(k*.05)*4+(500-y0)*(k/n)**5)
            pen.line((x,y,x,h),rgb(c))
            if rf()<.44:
                pine(x,y,ri(7,14)+round((n-k)*.12*rf()),c)
    for x,size in [(3,147),(19,110),(38,82),(64,73),(82,46),(111,30)]:
        pine(edge+sgn*x,416+x//2,size+ri(-8,8),"07091c")
pic.save(art / "dusk.png",optimize=True)

sky(320,320,[(0,"080c22"),(95,"0b102b"),(150,"131339"),(195,"211745"),(220,"40215a"),
  (238,"733261"),(239,"2c1a4c"),(254,"1c1540"),(287,"10102e"),(320,"090c23")])
glow(160,204,142,115,"ae2774",.23)
stars(211,206,.42)
for y in range(136,236):
    if any(q<=y<q+k for q,k in [(165,1),(174,2),(183,3),(192,4),(201,5),(210,6),(219,6),(228,7)]):
        continue
    span=int((54**2-(y-190)**2)**.5)
    pen.line((160-span,y,160+span,y),mix("a45670","611856",(y-136)/100))
cloud(26,185,64,"2a1b4a")
cloud(213,168,47,"281945")
cloud(201,199,88,"452052")
cloud(88,207,50,"542057")
ridge([(0,187),(39,204),(72,198),(106,223),(136,213),(169,234),(208,211),(237,220),(264,192),(288,204),(320,171)],
      "331945","652664",1.15,238)
ridge([(0,161),(26,203),(53,183),(90,219),(111,218),(133,228),(160,236),(197,224),(205,226),(257,194),(269,214),(320,178)],
      "20143b","552363",1.05,238)
ridge([(0,188),(20,201),(36,197),(77,224),(94,222),(131,236),(160,237),(182,237),(200,232),(213,234),(260,209),(282,213),(320,189)],
      "13112f","352051",.96,238)
lake(239,158,"a13678",25,70)
for edge in [0,319]:
    sgn=1 if edge==0 else -1
    for n,c,start,scale in [(100,"10102b",227,.3),(75,"0c0e25",244,.47),(59,"090a1f",272,1)]:
        for k in range(n):
            x=edge+sgn*k
            y=start+int(k*scale+sin(k*.18)*2)
            pen.line((x,y,x,min(319,int(y+(n-k)*.2))),rgb(c))
            if rf() < .4:
                pine(x,y,4+round((n-k)*.25*rf()),c)
    for x,size in [(2,36),(13,29),(20,19),(32,23),(43,13),(50,7)]:
        pine(edge+sgn*x,271+x,size+ri(-3,3),"090a1f")
pic.save(art / "lake.png",optimize=True)
