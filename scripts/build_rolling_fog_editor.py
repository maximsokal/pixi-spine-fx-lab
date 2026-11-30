#!/usr/bin/env python3
"""Assemble the independent AIR-04 offline authoring editor."""
import argparse
import json
import re
from pathlib import Path
from build_editor import sample_data, text, local

PINS = {'pixi': '8.22.0', 'spinePixiV8': '4.2.120', 'spineExport': '4.2.x'}
VENDORS = ('vendor/pixi-8.22.0.min.js', 'vendor/spine-pixi-v8-4.2.120.min.js')
CORES = ('src/curve-core.js', 'src/spacing-core.js', 'src/color-core.js', 'src/curve-editor.js', 'src/color-ui.js')
EFFECT = ('fog-field.js', 'fog-wisps.js', 'fog-scene.js', 'fog-runtime.js', 'fog-export.js', 'fog-developer.js', 'fog-pose.js', 'fog-controls.js', 'fog-layer-ui.js')
CODECS = ('blizzard-png.js', 'zip-core.js')
MARKERS = ('<!-- VENDOR -->', '<!-- CORES -->', '__SAMPLE_DATA__', '<!-- APP -->')


def script(source, identifier, mime=None):
    escaped = re.sub(r'</script', r'<\\/script', source, flags=re.I)
    kind = f' type="{mime}"' if mime else ''
    return f'<script id="{identifier}"{kind}>{escaped}</script>'


def build(root):
    template = (root / 'assets/template').resolve()
    effect = (root / 'assets/rolling-fog/src').resolve()
    manifest = json.loads(text(local(template, 'template.json')))
    if manifest['runtime'] != PINS:
        raise ValueError('Runtime pins changed; audit before generating Rolling Fog')
    html = text(local(effect, 'ui.html'))
    for marker in MARKERS:
        if html.count(marker) != 1:
            raise ValueError('Expected exactly one assembly marker: ' + marker)
    vendors = [script(text(local(template, name)), Path(name).stem) for name in VENDORS]
    cores = [script(text(local(template, name)), Path(name).stem) for name in CORES]
    cores += [script(text(local(effect, name)), Path(name).stem) for name in EFFECT]
    codecs = (root / 'assets/blizzard/src').resolve()
    cores += [script(text(local(codecs, name)), Path(name).stem) for name in CODECS]
    notices = text(local(template, 'licenses/spine.txt')) + '\n' + text(local(template, 'licenses/pixi.txt'))
    cores.append(script(notices, 'runtimeLicenses', 'text/plain'))
    sample = json.dumps(sample_data(template, manifest), separators=(',', ':'), ensure_ascii=False).replace('</', '<\\/')
    replacements = dict(zip(MARKERS, ('\n'.join(vendors), '\n'.join(cores), sample, script(text(local(effect, 'fog-editor.js')), 'fog-editor'))))
    return re.sub('|'.join(map(re.escape, MARKERS)), lambda match: replacements[match.group()], html)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    output = args.output.expanduser().resolve()
    if output.suffix.lower() != '.html' or output.is_relative_to(root / 'assets'):
        parser.error('Choose an HTML output outside protected assets')
    try:
        html = build(root)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_bytes(html.encode('utf8'))
    except (OSError, ValueError, KeyError) as exc:
        parser.exit(1, 'Rolling Fog build failed: ' + str(exc) + '\n')
    print(json.dumps({'output': str(output), 'bytes': output.stat().st_size}))


if __name__ == '__main__':
    main()
