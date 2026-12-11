import re,sys,pathlib
a=pathlib.Path(sys.argv[1]).read_text(encoding='utf-8');b=pathlib.Path(sys.argv[2]).read_text(encoding='utf-8');key=sys.argv[3];out=sys.argv[4]
rx=re.compile(r'<script(?: id="([^"]+)")?[^>]*>(.*?)</script>',re.S)
ob={m.group(1):m.group(0) for m in rx.finditer(a) if m.group(1)}
pathlib.Path(out).write_text(rx.sub(lambda m:ob[m.group(1)] if m.group(1)==key else m.group(0),b),encoding='utf-8')
