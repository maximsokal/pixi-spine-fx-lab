import json
import re
import tempfile
import unittest
from pathlib import Path
import build_ice_shatter_editor as B


class BuilderTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.template = 'assets/template/'
        self.ice = 'assets/ice-shatter/src/'
        self.manifest = {'runtime': {'pixi': '8.22.0', 'spinePixiV8': '4.2.120', 'spineExport': '4.2.x'}, 'browserScripts': ['vendor/' + n for n in B.VENDORS], 'sample': {'label': 'Fixture', 'skeleton': 'sample/rig.json', 'atlas': 'sample/rig.atlas', 'images': ['sample/page.png']}}
        self.write(self.template + 'template.json', json.dumps(self.manifest))
        self.write(self.template + 'sample/rig.json', '{"skeleton":{"spine":"4.2.43"}}')
        self.write(self.template + 'sample/rig.atlas', 'page.png\nsize: 1,1\n')
        self.write(self.template + 'sample/page.png', b'fixture bytes')
        for n in B.VENDORS:
            self.write(self.template + 'vendor/' + n, '/* ' + n + ' */')
        for n in (*B.SHARED, *B.UI):
            self.write(self.template + 'src/' + n, '/* ' + n + ' */')
        for n in (*B.GROUND, 'ground-impact-bake.js'):
            self.write('assets/ground-impact/src/' + n, '/* ' + n + ' */')
        self.write('assets/magic-shield/src/shield-export.js', '/* codec */')
        for n in (*B.ICE, 'shatter-path-edit.js', 'shatter-editor.js'):
            self.write(self.ice + n, 'const text = "</script>"; /* ' + n + ' */')
        self.html = '<script type="application/json" id="sampleData">__SAMPLE_DATA__</script><script type="application/json" id="developerData">__DEVELOPER_DATA__</script><!-- SCRIPTS -->'
        self.write(self.ice + 'ui.html', self.html)
        for n in ('pixi.txt', 'spine.txt'):
            self.write(self.template + 'licenses/' + n, n)

    def write(self, path, data):
        p = self.root / path
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data if isinstance(data, bytes) else data.encode('utf-8'))

    def test_order_exact_sources_and_safe_assembly(self):
        html = B.build(self.root)
        self.assertEqual(html, B.build(self.root))
        ids = re.findall(r'<script id="([^"]+)">', html)
        self.assertEqual(ids, [*B.VENDORS, *B.SHARED, *B.GROUND, 'shield-export.js', 'ground-impact-bake.js', *B.ICE, *B.UI, 'shatter-path-edit.js', 'shatter-editor.js'])
        developer = json.loads(re.search(r'id="developerData">(.*?)</script>', html).group(1))
        self.assertEqual(developer['sources']['shatter-runtime.js'], 'const text = "</script>"; /* shatter-runtime.js */')
        self.assertIn('const text = "<\\/script>";', html)
        self.assertNotIn('<script src=', html)
        self.assertIn('FxIceShatterEditor.mount(globalThis)', html)
        sample = json.loads(re.search(r'id="sampleData">(.*?)</script>', html).group(1))
        self.assertEqual(sample['images']['page.png'], 'Zml4dHVyZSBieXRlcw==')

    def test_reject_pin_drift(self):
        self.manifest['runtime']['pixi'] = '8.23.0'
        self.write(self.template + 'template.json', json.dumps(self.manifest))
        with self.assertRaisesRegex(ValueError, 'pins'):
            B.build(self.root)

    def test_missing_dependency_or_duplicate_marker(self):
        self.write(self.ice + 'ui.html', self.html + '<!-- SCRIPTS -->')
        with self.assertRaisesRegex(ValueError, 'assembly marker'):
            B.build(self.root)
        self.write(self.ice + 'ui.html', self.html)
        (self.root / (self.ice + 'shatter-runtime.js')).unlink()
        with self.assertRaisesRegex(ValueError, 'Missing or unsafe'):
            B.build(self.root)


if __name__ == '__main__':
    unittest.main()
