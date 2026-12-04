#!/usr/bin/env python3
"""Assemble the standalone offline Motion Lab editor (MOTION-M09)."""
import argparse
import json
import re
from pathlib import Path
from build_editor import local, text


def build(root):
    template = root / 'assets/template'
    source = root / 'assets/motion-lab/src'
    manifest = json.loads(text(local(template, 'template.json')))
    vendors = ['vendor/pixi-8.22.0.min.js', 'vendor/spine-pixi-v8-4.2.120.min.js']
    if manifest['runtime'] != {'pixi': '8.22.0', 'spinePixiV8': '4.2.120', 'spineExport': '4.2.x'} or manifest['browserScripts'] != vendors:
        raise ValueError('Runtime pins changed; review MOTION-M09')
    html = text(local(source, 'ui.html'))

    def safe(value):
        return re.sub(r'</script', r'<\\/script', value, flags=re.I)

    def tag(base, name):
        return '<script id="' + Path(name).name + '">' + safe(text(local(base, name))) + '</script>'

    notices = '\n'.join(text(local(template, 'licenses/' + name)) for name in ('pixi.txt', 'spine.txt'))
    cores = [tag(template, 'src/motion-core.js'), tag(template, 'src/motion-a11y.js')]
    shield = root / 'assets/magic-shield/src'
    cores.append(tag(shield, 'shield-export.js'))
    cores.extend(tag(source, 'motion-lab-' + name + '.js') for name in ('core', 'cook', 'session', 'export', 'developer'))
    # The Vite developer projects install the pinned runtime from npm; the offline editor needs only the motion cores.
    dev_sources = {'motion-core.js': text(local(template, 'src/motion-core.js'))}
    dev_sources.update({'motion-lab-' + name + '.js': text(local(source, 'motion-lab-' + name + '.js')) for name in ('core', 'cook', 'session')})
    developer = json.dumps({'sources': dev_sources, 'licenses': notices, 'runtime': manifest['runtime']}, separators=(',', ':')).replace('</', '<\\/')
    replacements = {'<!-- CORES -->': '\n'.join(cores), '__DEVELOPER_DATA__': developer, '<!-- APP -->': tag(source, 'motion-lab-editor.js') + '\n<script>FxMotionLabEditor.mount(globalThis);</script>'}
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
        parser.exit(1, 'Motion Lab preview build failed: ' + str(error) + '\n')


if __name__ == '__main__':
    main()
