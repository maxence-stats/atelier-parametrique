from PIL import Image, ImageDraw, ImageFont
import struct,os
S=8; N=128
DK=(38,44,58,255); G=(112,124,146,255); GL=(150,162,184,255); W=(240,243,248,255); PINK=(232,120,130,255)
AMB=(255,170,40,255); BLUE=(90,180,255,255); RED=(230,60,60,255)
def draw(eyes='open',brow=None,mouth='smile',extra=None):
    im=Image.new('RGBA',(N*S,N*S),(0,0,0,0)); d=ImageDraw.Draw(im)
    P=lambda pts:[(x*S,y*S) for x,y in pts]
    mir=lambda pts:[(128-x,y) for x,y in pts]
    def poly(p,f,o=None,w=3):
        d.polygon(P(p),fill=f)
        if o: d.line(P(p+[p[0],p[1]]),fill=o,width=w*S,joint='curve')
    def both(p,f,o=None,w=3): poly(p,f,o,w); poly(mir(p),f,o,w)
    def ell(x,y,rx,ry,f,o=None,w=2): d.ellipse([(x-rx)*S,(y-ry)*S,(x+rx)*S,(y+ry)*S],fill=f,outline=o,width=w*S)
    def arc(x,y,rx,ry,a,b,c=DK,w=4): d.arc([(x-rx)*S,(y-ry)*S,(x+rx)*S,(y+ry)*S],a,b,fill=c,width=w*S)
    def line(p,c=DK,w=4): d.line(P(p),fill=c,width=w*S,joint='curve')
    both([(22,6),(54,36),(16,58)],G,DK); both([(27,19),(45,38),(23,48)],PINK)
    head=[(40,32),(64,38),(88,32),(112,52),(122,78),(106,84),(104,96),(82,112),(64,121),(46,112),(24,96),(22,84),(6,78),(16,52)]
    poly(head,G,DK)
    poly([(64,42),(74,60),(64,78),(54,60)],GL)
    both([(12,76),(34,74),(58,84),(62,116),(46,109),(27,93),(25,82)],W)
    poly([(50,76),(78,76),(86,100),(64,117),(42,100)],W)
    L,R=41,87; y=62
    def opened(x,pr=5,py=0,r=11,iris=AMB):
        ell(x,y,r,r,(255,255,255,255),DK); ell(x,y+py,r*.68,r*.68,iris); ell(x,y+py,pr,pr,DK); ell(x-3,y+py-3,2.2,2.2,(255,255,255,255))
    def happy(x): arc(x,y+5,10,10,195,345,w=5)
    def closed(x): arc(x,y-4,10,9,20,160,w=5)
    def heart(x): 
        ell(x-5,y-3,6,6,RED); ell(x+5,y-3,6,6,RED); poly([(x-10.5,y),(x+10.5,y),(x,y+12)],RED)
    if eyes=='open': opened(L);opened(R)
    if eyes=='big': opened(L,3.5,r=14);opened(R,3.5,r=14)
    if eyes=='up': opened(L,4,-4);opened(R,4,-4)
    if eyes=='happy': happy(L);happy(R)
    if eyes=='closed': closed(L);closed(R)
    if eyes=='wink': opened(L);happy(R)
    if eyes=='odd': opened(L,3,r=8);opened(R,5,r=13)
    if eyes=='heart': heart(L);heart(R)
    if eyes=='squint':
        line([(31,54),(49,62),(31,70)],w=5); line([(97,54),(79,62),(97,70)],w=5)
    if eyes=='half':
        for x in(L,R): opened(x,5,2); d.pieslice([(x-11.5)*S,(y-11.5)*S,(x+11.5)*S,(y+11.5)*S],180,360,fill=G); line([(x-12,y),(x+12,y)])
    if eyes=='shades':
        both([(26,52),(62,52),(59,70),(50,75),(36,75),(28,68)],(20,22,30,255)); line([(14,54),(114,54)],(20,22,30,255),5); line([(34,57),(42,57)],W,2); line([(80,57),(88,57)],W,2)
    if brow=='angry': line([(27,46),(55,57)],w=6); line([(101,46),(73,57)],w=6)
    if brow=='sad': line([(29,52),(50,43)],w=5); line([(99,52),(78,43)],w=5)
    if brow=='one': line([(76,44),(98,38)],w=5); line([(30,49),(52,49)],w=5)
    poly([(54,80),(74,80),(70,88),(64,92),(58,88)],DK,DK,3); ell(60,82,2,1.3,W)
    if mouth in('smile','tongue'): arc(56,95,8,7,10,170);arc(72,95,8,7,10,170)
    if mouth=='tongue': d.rounded_rectangle([58*S,101*S,70*S,115*S],6*S,fill=PINK,outline=DK,width=2*S)
    if mouth=='open': d.pieslice([46*S,82*S,82*S,116*S],0,180,fill=DK); d.pieslice([54*S,97*S,74*S,115*S],0,180,fill=PINK); both([(50,99),(56,99),(53,106)],W)
    if mouth=='o': ell(64,105,7,8,DK)
    if mouth=='flat': line([(53,103),(75,103)])
    if mouth=='side': line([(54,104),(66,104),(76,98)])
    if mouth=='frown': arc(64,110,13,9,200,340)
    if mouth=='teeth': d.rounded_rectangle([48*S,97*S,80*S,108*S],4*S,fill=W,outline=DK,width=3*S); [line([(x,98),(x,107)],w=2) for x in(56,64,72)]
    if mouth=='kiss': ell(64,104,5,4,RED,DK)
    if extra=='tear': both([(38,74),(45,88),(41,96),(34,96),(31,88)],BLUE)
    if extra=='tear1': poly([(38,74),(44,85),(40,91),(35,91),(32,85)],BLUE)
    if extra=='blush': ell(27,82,9,5,PINK);ell(101,82,9,5,PINK)
    if extra=='heart': ell(102,22,7,7,RED);ell(113,22,7,7,RED);poly([(95.5,25),(119.5,25),(107.5,39)],RED)
    if extra=='zzz':
        for x,yy,z in((92,24,12),(108,6,16)): line([(x,yy),(x+z,yy),(x,yy+z),(x+z,yy+z)],BLUE,4)
    if extra=='q':
        arc(110,16,9,9,180,450,AMB,5); line([(110,25),(110,32)],AMB,5); ell(110,40,3,3,AMB)
    if extra=='dots': [ell(x,12,4,4,AMB) for x in(96,108,120)]
    return im.resize((N,N),Image.LANCZOS)
E={'neutral':(),'happy':('happy',None,'smile'),'laughing':('happy',None,'open'),'funny':('squint',None,'open'),'sad':('open','sad','frown','tear1'),'angry':('open','angry','teeth'),'crying':('closed','sad','frown','tear'),'loving':('heart',None,'smile'),'embarrassed':('up','sad','flat','blush'),'surprised':('big',None,'o'),'shocked':('big','sad','open'),'thinking':('up','one','side','dots'),'winking':('wink',None,'smile'),'cool':('shades',None,'side'),'relaxed':('closed',None,'smile'),'delicious':('happy',None,'tongue'),'kissy':('wink',None,'kiss','heart'),'confident':('half','one','side'),'sleepy':('closed',None,'flat','zzz'),'silly':('odd',None,'tongue'),'confused':('odd','one','flat','q')}
for k,a in E.items(): draw(*a).save(f'wolf/{k}.png',optimize=True)
# repack: same file order as the original table
d=open('fw/x/merged-binary.bin','rb').read()[0x800000:]
n,c,l=struct.unpack('<III',d[:12]); tab=b'';data=b''
for i in range(n):
    r=d[12+i*44:56+i*44]; name=r[:32].rstrip(b'\0').decode()
    b=open(('wolf/' if name.endswith('.png') else 'orig/')+name,'rb').read()
    tab+=r[:32]+struct.pack('<IIHH',len(b),len(data),0,0); data+=b'ZZ'+b
body=tab+data; open('assets-loup.bin','wb').write(struct.pack('<III',n,sum(body)&0xffff,len(body))+body)
print('files',n,'size',len(body)+12,'png total',sum(os.path.getsize(f'wolf/{k}.png') for k in E))
# preview
f=ImageFont.truetype('arial.ttf',15); pv=Image.new('RGB',(7*150,3*172),(255,255,255)); q=ImageDraw.Draw(pv)
for i,k in enumerate(E):
    x,yy=i%7*150,i//7*172
    if i//7==1: q.rectangle([x,yy,x+150,yy+172],fill=(0,0,0))
    im=Image.open(f'wolf/{k}.png'); pv.paste(im,(x+11,yy+8),im); q.text((x+75,yy+146),k,font=f,fill=(255,255,255) if i//7==1 else (0,0,0),anchor='ma')
pv.save('apercu-loups.png')
