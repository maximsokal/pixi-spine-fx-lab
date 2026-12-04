#!/usr/bin/env python3
"""Assemble the ICE-01 Freeze Spread offline editor with the pinned shared runtime."""
import argparse
import json
import re
from pathlib import Path
from build_editor import local, text


def build(root):
    template = root / 'assets/template'
    source = root / 'assets/freeze-spread/src'
    manifest = json.loads(text(local(template, 'template.json')))
    if manifest['runtime'] != {'pixi': '8.22.0', 'spinePixiV8': '4.2.120', 'spineExport': '4.2.x'}:
        raise ValueError('Runtime pins changed; review ICE-01')
    html = text(local(source, 'ui.html'))

    def tag(base, name):
        return '<script id="' + Path(name).name + '">' + re.sub(r'</script', r'<\\/script', text(local(base, name)), flags=re.I) + '</script>'

    # Only the pinned Pixi runtime is bundled; the Spine runtime is not used by this editor.
    vendors = ['vendor/pixi-8.22.0.min.js']
    sources = [(template / 'src', name) for name in ('curve-core.js', 'color-core.js', 'curve-editor.js', 'spritesheet-core.js', 'spritesheet-png.js', 'cellular-front.js')]
    sources.append((root / 'assets/magic-shield/src', 'shield-export.js'))
    sources.extend((source, name) for name in ('freeze-mask.js', 'freeze-static.js', 'freeze-spread-core.js', 'freeze-spread-authoring.js', 'freeze-spread-runtime.js', 'freeze-spread-export.js', 'freeze-spread-export-ui.js', 'freeze-spread-developer.js'))
    loaded = [(name, text(local(base, name))) for base, name in sources]
    provided = set()
    for name, body in loaded:
        for needed in re.findall(r'root\.(Fx\w+)\|\|\(typeof require', body):
            if needed not in provided:
                raise ValueError('Missing browser dependency ' + needed + ' before ' + name)
        provided.update(re.findall(r'root\.(Fx\w+)\s*=', body))
    notices = '\n'.join(text(local(template, 'licenses/' + name)) for name in ('pixi.txt', 'spine.txt'))
    licenses = re.sub(r'</script', r'<\\/script', notices, flags=re.I)
    vendors_html = '\n'.join(tag(template, name) for name in vendors)
    cores = ['<script id="' + name + '">' + re.sub(r'</script', r'<\\/script', body, flags=re.I) + '</script>' for name, body in loaded]
    for marker, value in (('__LICENSES__', licenses), ('<!-- CORES -->', vendors_html + '\n' + '\n'.join(cores)), ('<!-- APP -->', tag(source, 'freeze-spread-editor.js'))):
        if html.count(marker) != 1:
            raise ValueError('Expected exactly one assembly marker: ' + marker)
        html = html.replace(marker, value)
    return html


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
        parser.exit(1, 'Freeze Spread preview build failed: ' + str(error) + '\n')


if __name__ == '__main__':
    main()
