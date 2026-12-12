import re,sys,pathlib,hashlib
b0dir,b1dir=pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2])
files=['Embers_Sparks_Lab','Heat_Haze_Lab','Rainfall_Lab','Rising_Bubbles_Lab','Smoke_Plume_Lab','Steam_Jet_Lab','Water_Splash_Lab','Waterfall_Lab','Wind_Gust_Lab']
rx=re.compile(r'(<script\b[^>]*>)(.*?)(</script>)',re.S)
for f in files:
    a=(b0dir/(f+'.html')).read_text(encoding='utf-8');b=(b1dir/(f+'.html')).read_text(encoding='utf-8')
    A=rx.findall(a);B=rx.findall(b)
    outside_a=rx.sub('<S/>',a);outside_b=rx.sub('<S/>',b)
    diff=[i for i,(x,y) in enumerate(zip(A,B)) if x!=y]
    print(f,'blocks',len(A),len(B),'changed block indexes',diff,'non-script markup identical',outside_a==outside_b)
