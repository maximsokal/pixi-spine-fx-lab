import re,sys,pathlib
sp=pathlib.Path(sys.argv[1]);old=pathlib.Path(sys.argv[2]).read_text(encoding='utf-8');new=pathlib.Path(sys.argv[3]).read_text(encoding='utf-8')
rx=re.compile(r'<script(?: id="([^"]+)")?[^>]*>(.*?)</script>',re.S)
ob={}
for i,m in enumerate(rx.finditer(old)):ob[m.group(1) or 'anon%d'%i]=m.group(0)
# anon blocks in old/new have same positional order among anons? use id only here
for name,keys in {'n_oldsp':['fxSpacingCore'],'n_oldtl':['fxTimelineCore'],'n_oldce':['fxCurveEditor'],'n_oldrt':['fxWaterfallRuntime'],'n_oldrt_sp_tl_ce':['fxWaterfallRuntime','fxSpacingCore','fxTimelineCore','fxCurveEditor']}.items():
    out=rx.sub(lambda m:ob[m.group(1)] if m.group(1) in keys else m.group(0),new)
    (sp/'hy'/(name+'.html')).write_text(out,encoding='utf-8')
