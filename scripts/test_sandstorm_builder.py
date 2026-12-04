import json
import re
from html.parser import HTMLParser
import shutil
import tempfile
import unittest
from pathlib import Path
from build_sandstorm_editor import build, PINS, CORES, EFFECT, VENDORS, MARKERS, CODECS

ROOT = Path(__file__).resolve().parents[1]


class SandstormBuilder(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.template = self.root / 'assets/template'
        self.effect = self.root / 'assets/sandstorm/src'
        self.effect.mkdir(parents=True)
        for name in (*EFFECT, 'sandstorm-editor.js', 'ui.html'):
            shutil.copyfile(ROOT / 'assets/sandstorm/src' / name, self.effect / name)
        codecs = self.root / 'assets/blizzard/src'
        codecs.mkdir(parents=True)
        for name in CODECS:
            shutil.copyfile(ROOT / 'assets/blizzard/src' / name, codecs / name)
        for name in CORES:
            path = self.template / name
            path.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / 'assets/template' / name, path)
        for name in (*VENDORS, 'licenses/pixi.txt', 'licenses/spine.txt', 'sample/a.png', 'sample/b.png'):
            path = self.template / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('fixture', encoding='utf-8')
        (self.template / 'sample/model.json').write_text('{"skeleton":{"spine":"4.2.43"}}', encoding='utf-8')
        (self.template / 'sample/model.atlas').write_text('a.png\n\nb.png\n', encoding='utf-8')
        self.manifest = {'runtime': dict(PINS), 'sample': {'label': 'Fixture', 'skeleton': 'sample/model.json', 'atlas': 'sample/model.atlas', 'images': ['sample/a.png', 'sample/b.png']}}
        self.write_manifest()

    def write_manifest(self):
        (self.template / 'template.json').write_text(json.dumps(self.manifest), encoding='utf-8')

    def test_dependency_order_and_embedded_pages(self):
        html = build(self.root)
        ids = re.findall(r'<script id="([^"]+)"', html)
        self.assertEqual(ids, [Path(p).stem for p in (*VENDORS, *CORES, *EFFECT, *CODECS)] + ['runtimeLicenses', 'sampleData', 'sandstorm-editor'])
        for marker in MARKERS:
            self.assertNotIn(marker, html)

        # Embedded payloads may contain script tags as strings (developer ZIP sources)
        # escaped as <\/script, so an HTML parser sees the same blocks a browser would:
        # every script the page actually loads must be inline.
        class Scripts(HTMLParser):
            def __init__(self):
                super().__init__()
                self.sources = []

            def handle_starttag(self, tag, attrs):
                if tag == 'script':
                    self.sources.append(dict(attrs).get('src'))

        scripts = Scripts()
        scripts.feed(html)
        self.assertGreater(len(scripts.sources), 0)
        self.assertEqual([src for src in scripts.sources if src is not None], [])
        sample = json.loads(re.search(r'<script id="sampleData" type="application/json">(.*?)</script>', html, re.S).group(1))
        self.assertEqual(set(sample['images']), {'a.png', 'b.png'})
        self.assertEqual(html, build(self.root))

    def test_pins_missing_page_and_duplicate_marker_fail(self):
        self.manifest['runtime']['pixi'] = '9.0.0'
        self.write_manifest()
        with self.assertRaises(ValueError):
            build(self.root)
        self.manifest['runtime'] = dict(PINS)
        self.manifest['sample']['images'].pop()
        self.write_manifest()
        with self.assertRaises(ValueError):
            build(self.root)
        self.manifest['sample']['images'].append('sample/b.png')
        self.write_manifest()
        with (self.effect / 'ui.html').open('a', encoding='utf-8') as out:
            out.write('<!-- APP -->')
        with self.assertRaises(ValueError):
            build(self.root)

    def test_dom_ids_unique_and_bound(self):
        html = (self.effect / 'ui.html').read_text(encoding='utf-8')
        ids = re.findall(r'\bid="([^"]+)"', html)
        self.assertEqual(len(ids), len(set(ids)))
        source = (self.effect / 'sandstorm-editor.js').read_text(encoding='utf-8')
        for identifier in re.findall(r"\$\('([^']+)'\)", source):
            self.assertIn(identifier, ids)
        for identifier in ['textureQuality', 'mode', 'durationFrames', 'parameters', 'curveMounts', 'layers', 'bakePng', 'developerWebgl', 'developerWebgpu']:
            self.assertIn(identifier, ids)


if __name__ == '__main__':
    unittest.main()
