#!/usr/bin/env python3
"""Assemble the standalone offline Sheet Lab editor (#72 GUI integration)."""
import argparse
import base64
import json
import re
from pathlib import Path
from build_editor import local, text

# The developer handoff ships the same UMD sources the editor uses; keep this list in
# sync with FILES in sheet-lab-developer.js (verified at build time below).
DEV_SOURCES = ('sheet-core.js', 'sheet-normalize.js', 'clip-core.js', 'sheet-recolor.js',
               'sheet-turntable.js', 'sheet-lab-core.js')
FIXTURES = ('png_rgba_2x2.png', 'png_rgba_strip3.png', 'png_gray_alpha.png', 'png_indexed.png',
            'png_premultiplied.png', 'png_rgb_opaque.png', 'png_straight.png')


def build(root):
    template = root / 'assets/template'
    source = root / 'assets/sheet-lab/src'
    html = text(local(source, 'ui.html'))

    def safe(value):
        return re.sub(r'</script', r'<\\\\/script', value, flags=re.I)

    def tag(base, name):
        return '<script id="' + Path(name).name + '">' + safe(text(local(base, name))) + '</script>'

    notices = '\n'.join(text(local(template, 'licenses/' + name)) for name in ('pixi.txt', 'spine.txt'))
    shield = root / 'assets/magic-shield/src'
    cores = [tag(template, 'src/' + name) for name in
             ('sheet-core.js', 'sheet-normalize.js', 'clip-core.js', 'sheet-recolor.js', 'sheet-turntable.js')]
    cores.append(tag(shield, 'shield-export.js'))
    cores.extend(tag(source, 'sheet-lab-' + name + '.js') for name in ('core', 'export', 'developer'))
    declared = re.search(r"const FILES=Object\.freeze\(\[([^\]]*)\]\)", text(local(source, 'sheet-lab-developer.js')))
    if not declared or tuple(re.findall(r"'([^']+)'", declared.group(1))) != DEV_SOURCES:
        raise ValueError('Developer handoff source list changed; review the Sheet Lab build')
    dev_sources = {}
    for name in DEV_SOURCES:
        base, relative = (source, name) if name.startswith('sheet-lab-') else (template, 'src/' + name)
        dev_sources[name] = text(local(base, relative))
    developer = json.dumps({'sources': dev_sources, 'licenses': notices},
                           separators=(',', ':')).replace('</', '<\\/')
    fixture_dir = root / 'scripts/fixtures/sheet-intake'
    fixtures = {name: base64.b64encode(local(fixture_dir, name).read_bytes()).decode('ascii') for name in FIXTURES}
    replacements = {
        '<!-- CORES -->': '\n'.join(cores),
        '__FIXTURE_DATA__': json.dumps(fixtures, separators=(',', ':')),
        '__DEVELOPER_DATA__': developer,
        '<!-- APP -->': tag(source, 'sheet-lab-editor.js') + '\n<script>window.sheetLabHandle=FxSheetLabEditor.mount(globalThis);</script>',
    }
    for marker in replacements:
        if html.count(marker) != 1:
            raise ValueError('Expected exactly one assembly marker: ' + marker)
    return re.sub('|'.join(re.escape(k) for k in replacements), lambda m: replacements[m.group()], html)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    output = args.output.expanduser().resolve()
    if output.is_relative_to(root):
        parser.error('Write generated preview outside the source repository')
    try:
        result = build(root)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_bytes(result.encode('utf-8'))
        print(json.dumps({'output': str(output), 'bytes': output.stat().st_size}))
    except (OSError, ValueError, KeyError) as error:
        parser.exit(1, 'Sheet Lab preview build failed: ' + str(error) + '\n')


if __name__ == '__main__':
    main()
