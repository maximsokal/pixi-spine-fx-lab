"""Entry-by-entry comparison of two ZIPs. usage: compare_zips.py BASE.zip FIXED.zip"""
import hashlib, json, sys, zipfile
a, b = zipfile.ZipFile(sys.argv[1]), zipfile.ZipFile(sys.argv[2])
na, nb = a.namelist(), b.namelist()
h = lambda z, n: hashlib.sha256(z.read(n)).hexdigest()
rows = []
for n in sorted(set(na) | set(nb)):
    if n not in na or n not in nb:
        rows.append((n, 'ONLY_IN_' + ('BASE' if n in na else 'FIXED'), None, None)); continue
    ha, hb = h(a, n), h(b, n)
    rows.append((n, 'SAME' if ha == hb else 'DIFFERENT', ha[:12], hb[:12]))
print(json.dumps({'base': sys.argv[1].split('/')[-2:], 'fixed': sys.argv[2].split('/')[-2:], 'entries': len(rows),
                  'same': sum(r[1] == 'SAME' for r in rows), 'different': [r for r in rows if r[1] != 'SAME']}, indent=1))
