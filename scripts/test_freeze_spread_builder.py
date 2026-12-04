"""Focused offline assembly contract with synthetic vendor/sample fixtures."""
import json
import tempfile
import unittest
from pathlib import Path
from build_freeze_spread_editor import build


class BuilderTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.template = 'assets/template/'
        self.src = 'assets/freeze-spread/src/'
        self.manifest = {'runtime': {'pixi': '8.22.0', 'spinePixiV8': '4.2.120', 'spineExport': '4.2.x'},
                         'browserScripts': ['vendor/pixi.js', 'vendor/spine.js'],
                         'sample': {'label': 'fixture', 'skeleton': 'sample/a.json', 'atlas': 'sample/a.atlas',
                                    'images': ['sample/p.png']}}
        self.write(self.template + 'template.json', json.dumps(self.manifest))
        self.write(self.src + 'ui.html', '<script type="text/plain" id="runtimeLicenses">__LICENSES__</script><!-- CORES --><!-- APP -->')
        for name in ['curve-core', 'color-core', 'curve-editor', 'spritesheet-core', 'spritesheet-png', 'cellular-front']:
            self.write(self.template + 'src/' + name + '.js', '// ' + name)
        self.write('assets/magic-shield/src/shield-export.js', '// shield export')
        for name in ['freeze-mask', 'freeze-static', 'freeze-spread-core', 'freeze-spread-authoring', 'freeze-spread-runtime',
                     'freeze-spread-export', 'freeze-spread-export-ui', 'freeze-spread-developer', 'freeze-spread-editor']:
            self.write(self.src + name + '.js', '// ' + name)
        for p in ['licenses/pixi.txt', 'licenses/spine.txt']:
            self.write(self.template + p, 'fixture </script>')
        self.write(self.template + 'vendor/pixi-8.22.0.min.js', '// pixi 8.22.0 fixture')

    def write(self, name, value):
        p = self.root / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(value, encoding='utf-8')

    def test_order_licenses_and_escaping(self):
        result = build(self.root)
        names = ['curve-core.js', 'color-core.js', 'curve-editor.js', 'spritesheet-core.js', 'spritesheet-png.js', 'cellular-front.js',
                 'shield-export.js', 'freeze-mask.js', 'freeze-static.js', 'freeze-spread-core.js',
                 'freeze-spread-authoring.js', 'freeze-spread-runtime.js', 'freeze-spread-export.js',
                 'freeze-spread-export-ui.js', 'freeze-spread-developer.js', 'freeze-spread-editor.js']
        offsets = [result.index('id="' + name + '"') for name in names]
        self.assertEqual(offsets, sorted(offsets))
        self.assertIn(r'<\/script>', result)
        self.assertNotIn('__LICENSES__', result)
        self.assertNotIn('<!-- CORES -->', result)
        self.assertNotIn('<!-- APP -->', result)

    def test_runtime_pin_and_missing_source_rejected(self):
        (self.root / (self.src + 'freeze-spread-core.js')).unlink()
        with self.assertRaises(ValueError):
            build(self.root)
        self.write(self.src + 'freeze-spread-core.js', '// core')
        self.manifest['runtime']['spinePixiV8'] = '4.3.0'
        self.write(self.template + 'template.json', json.dumps(self.manifest))
        with self.assertRaisesRegex(ValueError, 'Runtime pins changed'):
            build(self.root)

    def test_duplicate_marker_rejected(self):
        self.write(self.src + 'ui.html', '<!-- CORES --><!-- CORES --><!-- APP -->__LICENSES__')
        with self.assertRaisesRegex(ValueError, 'exactly one assembly marker'):
            build(self.root)

    def test_missing_browser_dependency_rejected(self):
        self.write(self.src + 'freeze-spread-core.js', "root.FxMissing||(typeof require==='function'?require('./x.js'):null)")
        with self.assertRaisesRegex(ValueError, 'Missing browser dependency FxMissing before freeze-spread-core.js'):
            build(self.root)


if __name__ == '__main__':
    unittest.main(verbosity=2)
