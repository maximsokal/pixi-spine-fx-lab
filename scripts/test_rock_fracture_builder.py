"""Synthetic offline assembly checks; not a browser/GPU acceptance test."""
import json
import tempfile
import unittest
from pathlib import Path
from html.parser import HTMLParser
from build_rock_fracture_editor import build, GROUND, ROCK, SHARED, UI, VENDORS


class Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.external = []

    def handle_starttag(self, tag, attrs):
        if tag == 'script':
            attrs = dict(attrs)
            self.ids.append(attrs.get('id'))
            if 'src' in attrs:
                self.external.append(attrs['src'])


class RockBuilderTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.template = self.root / 'assets/template'
        self.rock = self.root / 'assets/rock-fracture/src'
        self.ground = self.root / 'assets/ground-impact/src'
        self.vendors = ['vendor/pixi-8.22.0.min.js', 'vendor/spine-pixi-v8-4.2.120.min.js']
        self.manifest = {'runtime': {'pixi': '8.22.0', 'spinePixiV8': '4.2.120', 'spineExport': '4.2.x'}, 'browserScripts': self.vendors,
                         'sample': {'label': 'Synthetic', 'skeleton': 'sample/test.json', 'atlas': 'sample/test.atlas', 'images': ['sample/page.png']}}
        self.write(self.template / 'template.json', json.dumps(self.manifest))
        for name in self.vendors + ['licenses/pixi.txt', 'licenses/spine.txt'] + ['src/' + n for n in SHARED] + ['src/' + n for n in UI]:
            self.write(self.template / name, '/* ' + name + ' */')
        for name in (*GROUND, 'ground-impact-bake.js'):
            self.write(self.ground / name, '/* ' + name + ' */')
        self.write(self.root / 'assets/magic-shield/src/shield-export.js', '/* shield-export.js */')
        for name in (*ROCK, 'fracture-editor.js'):
            self.write(self.rock / name, '/* ' + name + ' */')
        self.shell = ('<script type="application/json" id="sampleData">__SAMPLE_DATA__</script>'
                      '<script type="application/json" id="developerData">__DEVELOPER_DATA__</script>'
                      '<!-- SCRIPTS -->')
        self.write(self.rock / 'ui.html', self.shell)
        self.write(self.template / 'sample/test.json', '{"skeleton":{"spine":"4.2.43"}}')
        self.write(self.template / 'sample/test.atlas', 'page.png\nsize: 1,1\n')
        self.write(self.template / 'sample/page.png', 'fixture')

    @staticmethod
    def write(path, value):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(value, encoding='utf-8')

    def test_offline_dependency_order(self):
        result = build(self.root)
        parser = Scripts()
        parser.feed(result)
        order = ['runtimeLicenses', *[Path(v).name for v in self.vendors], *SHARED, *GROUND, 'shield-export.js', 'ground-impact-bake.js',
                 *ROCK, *UI, 'fracture-editor.js']
        self.assertEqual(parser.ids, ['sampleData', 'developerData', *order, None])
        self.assertEqual(parser.external, [])
        self.assertIn('FxRockFractureEditor.mount(globalThis);', result)
        self.assertIn('Zml4dHVyZQ==', result)
        self.assertNotIn('__SAMPLE_DATA__', result)
        self.assertNotIn('__DEVELOPER_DATA__', result)

    def test_pin_and_missing_dependency_fail(self):
        self.manifest['runtime']['pixi'] = '9.0.0'
        self.write(self.template / 'template.json', json.dumps(self.manifest))
        with self.assertRaisesRegex(ValueError, 'EARTH-02 runtime pins changed'):
            build(self.root)
        self.manifest['runtime']['pixi'] = '8.22.0'
        self.write(self.template / 'template.json', json.dumps(self.manifest))
        (self.rock / ROCK[3]).unlink()
        with self.assertRaisesRegex(ValueError, 'Missing or unsafe'):
            build(self.root)

    def test_missing_sample_page_fails(self):
        self.write(self.template / 'sample/test.atlas', 'other.png\nsize: 1,1\n')
        with self.assertRaisesRegex(ValueError, 'Sample atlas pages'):
            build(self.root)

    def test_marker_and_script_escaping(self):
        self.write(self.rock / 'ui.html', self.shell + '<!-- SCRIPTS -->')
        with self.assertRaisesRegex(ValueError, 'Expected exactly one assembly marker'):
            build(self.root)
        self.write(self.rock / 'ui.html', self.shell)
        self.write(self.rock / ROCK[0], '/* <!-- SCRIPTS --> </ScRiPt */')
        result = build(self.root)
        self.assertIn(r'<!-- SCRIPTS --> <\/script', result)
        self.assertEqual(result.count('id="fracture-core.js"'), 1)


if __name__ == '__main__':
    unittest.main()
