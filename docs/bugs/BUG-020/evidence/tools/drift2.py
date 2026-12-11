import re,sys,pathlib,difflib
sp=pathlib.Path(sys.argv[1]);root=pathlib.Path(sys.argv[2])
def anon(t):
    return [m.group(2) for m in re.finditer(r'<script(?: id="([^"]+)")?[^>]*>(.*?)</script>',t,re.S) if not m.group(1)]
for f in sorted((sp/'b1').glob('*.html')):
    a=anon((root/'assets'/f.name).read_text(encoding='utf-8'));b=anon(f.read_text(encoding='utf-8'))
    res=[]
    for i,(x,y) in enumerate(zip(a,b)):
        if x!=y:
            ds=[l for l in difflib.unified_diff(x.splitlines(),y.splitlines(),lineterm='',n=0) if l[:1] in '+-' and l[:3] not in('+++','---')]
            res.append((i,len(x),len(ds),[d[:90] for d in ds[:3]]))
    print(f.name,len(a),len(b),res)
