#!/usr/bin/env python3
import argparse
import json
import re
from pathlib import Path
from build_editor import local, text, sample_data

VENDORS = ('pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js')
SHARED = ('curve-core.js', 'spacing-core.js', 'color-core.js')
GROUND = ('ground-impact-core.js', 'ground-impact-anchors.js', 'ground-impact-authoring.js', 'ground-impact-pose.js', 'ground-impact-loader.js', 'ground-impact-runtime.js')
ICE = ('shatter-core.js', 'shatter-authoring.js', 'shatter-layers.js', 'shatter-runtime.js', 'shatter-scene.js', 'shatter-export.js')
UI = ('curve-editor.js', 'color-ui.js')

def safe(value):
    return re.sub(r'</script', r'<\\/script', value, flags=re.I)

def json_data(value):
    return json.dumps(value, separators=(',', ':')).replace('</', '<\\/')

def build(root):
    template = root / 'assets/template'
    ice = root / 'assets/ice-shatter/src'
    ground = root / 'assets/ground-impact/src'
    shield = root / 'assets/magic-shield/src'
    manifest = json.loads(text(local(template, 'template.json')))
    if manifest['runtime'] != {'pixi': '8.22.0', 'spinePixiV8': '4.2.120', 'spineExport': '4.2.x'} or manifest['browserScripts'] != ['vendor/' + n for n in VENDORS]:
        raise ValueError('ICE-02 runtime pins changed')
    vendors = {n: text(local(template, 'vendor/' + n)) for n in VENDORS}
    sources = {n: text(local(template, 'src/' + n)) for n in SHARED}
    sources.update({n: text(local(ground, n)) for n in GROUND})
    sources['shield-export.js'] = text(local(shield, 'shield-export.js'))
    sources['ground-impact-bake.js'] = text(local(ground, 'ground-impact-bake.js'))
    sources.update({n: text(local(ice, n)) for n in ICE})
    notices = '\n'.join(text(local(template, 'licenses/' + n)) for n in ('pixi.txt', 'spine.txt'))
    scripts = {**vendors, **sources, **{n: text(local(template, 'src/' + n)) for n in UI}, 'shatter-path-edit.js': text(local(ice, 'shatter-path-edit.js')), 'shatter-editor.js': text(local(ice, 'shatter-editor.js'))}
    tags = '<script type="text/plain" id="runtimeLicenses">' + safe(notices) + '</script>\n' + '\n'.join('<script id="' + name + '">' + safe(value) + '</script>' for name, value in scripts.items())
    tags += '\n<script>FxIceShatterEditor.mount(globalThis);</script>'
    html = text(local(ice, 'ui.html'))
    values = {'<!-- SCRIPTS -->': tags, '__SAMPLE_DATA__': json_data(sample_data(template, manifest)), '__DEVELOPER_DATA__': json_data({'sources': sources, 'vendors': vendors, 'licenses': notices})}
    for marker in values:
        if html.count(marker) != 1:
            raise ValueError('Expected exactly one assembly marker: ' + marker)
    return re.sub('|'.join(re.escape(k) for k in values), lambda m: values[m.group()], html)

def main():
    parser = argparse.ArgumentParser(description='Build offline Ice Shatter Lab')
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    output = args.output.expanduser().resolve()
    if output.is_relative_to(root):
        parser.error('Write generated HTML outside the source repository')
    try:
        result = build(root)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_bytes(result.encode('utf-8'))
        print(json.dumps({'output': str(output), 'bytes': output.stat().st_size}))
    except (OSError, ValueError, KeyError) as error:
        parser.exit(1, str(error) + '\n')

if __name__ == '__main__':
    main()
