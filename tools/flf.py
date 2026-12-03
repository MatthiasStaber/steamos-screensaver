import sys
def load(p):
    L=open(p,encoding='utf-8',errors='replace').read().split('\n')
    h=L[0].split(); hb=h[0][5]; H=int(h[1]); cm=int(h[5])
    i=1+cm; ch={}
    for c in range(32,127):
        rows=[]
        for _ in range(H):
            r=L[i].rstrip('\r'); i+=1
            e=r[-1]; r=r.rstrip(e)
            rows.append(r.replace(hb,' '))
        ch[chr(c)]=rows
    return ch,H
def render(t,p):
    ch,H=load(p); out=['']*H
    for c in t:
        g=ch[c]; w=max(len(r) for r in g); g=[r.ljust(w) for r in g]
        if not out[0] and not any(out): out=g[:]; continue
        # kerning: max shift so no non-space collides
        best=0
        for s in range(1,w+1):
            ok=True
            for a,b in zip(out,g):
                ow=len(a)
                for k in range(s):
                    ai=ow-s+k
                    if ai>=0 and k<len(b) and a[ai]!=' ' and b[k]!=' ': ok=False
            if not ok: break
            best=s
        best=max(0,best-1)
        W=max(len(r) for r in out); out=[r.ljust(W) for r in out]
        new=[]
        for a,b in zip(out,g):
            a=list(a)
            for k,c2 in enumerate(b):
                ai=len(out[0])-best+k
                if ai<len(a):
                    if c2!=' ': a[ai]=c2
                else: a.append(c2)
            new.append(''.join(a))
        out=new
    return '\n'.join(r.rstrip() for r in out if r.strip())
for p in sys.argv[2:]:
    print('=== '+p.split('/')[-1]); print(render(sys.argv[1],p)); print()
