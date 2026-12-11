import re,sys,pathlib,difflib
sp=pathlib.Path(sys.argv[1]);root=pathlib.Path(sys.argv[2])
def blocks(t):
    out={}
    for m in re.finditer(r'<script(?: id="([^"]+)")?[^>]*>(.*?)</script>',t,re.S):
        out[m.group(1) or ('anon%d'%m.start())]=m.group(2)
    rest=re.sub(r'<script.*?</script>','<S/>',t,flags=re.S)
    out['__markup__']=rest
    return out
for f in sorted((sp/'b1').glob('*.html')):
    a=blocks((root/'assets'/f.name).read_text(encoding='utf-8'));b=blocks(f.read_text(encoding='utf-8'))
    d=[]
    for k in b:
        if k.startswith('anon'): continue
        if a.get(k)!=b[k]:
            n=sum(1 for l in difflib.unified_diff((a.get(k) or '').splitlines(),b[k].splitlines(),lineterm='',n=0) if l[:1] in '+-' and l[:3] not in('+++','---'))
            d.append(f'{k}:{n}')
    print(f.name,' '.join(d))
