import json
import tempfile
import unittest
from pathlib import Path
import build_dust_devil_editor as builder


class DustBuilder(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.template = self.root / 'assets/template'
        self.manifest = {'runtime': {'pixi': '8.22.0', 'spinePixiV8': '4.2.120', 'spineExport': '4.2.x'}, 'browserScripts': ['vendor/' + n for n in builder.VENDORS], 'sample': {'label': 'fixture', 'skeleton': 'sample/model.json', 'atlas': 'sample/model.atlas', 'images': ['sample/page.png']}}
        self.write('assets/template/template.json', json.dumps(self.manifest))
        for n in builder.VENDORS:
            self.write('assets/template/vendor/' + n, '/* ' + n + ' */')
        for n in builder.SHARED + builder.UI:
            self.write('assets/template/src/' + n, '/* ' + n + ' */')
        for n in builder.GROUND + ('ground-impact-bake.js',):
            self.write('assets/ground-impact/src/' + n, '/* ' + n + ' */')
        for n in builder.DUST + ('dust-editor.js',):
            self.write('assets/dust-devil/src/' + n, '/* ' + n + ' */')
        self.write('assets/magic-shield/src/shield-export.js', '/* codec */')
        self.write('assets/template/licenses/pixi.txt', 'pixi notice')
        self.write('assets/template/licenses/spine.txt', 'spine notice')
        self.write('assets/template/sample/model.json', '{"skeleton":{"spine":"4.2.43"}}')
        self.write('assets/template/sample/model.atlas', 'page.png\nsize: 1,1')
        self.write('assets/template/sample/page.png', 'fixture')
        self.html = '<script type="application/json" id="sampleData">__SAMPLE_DATA__</script><script type="application/json" id="developerData">__DEVELOPER_DATA__</script><!-- SCRIPTS -->'
        self.write('assets/dust-devil/src/ui.html', self.html)

    def write(self, name, value):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(value, encoding='utf-8')

    def test_order_and_developer_boundary(self):
        html = builder.build(self.root)
        names = [*builder.VENDORS, *builder.SHARED, *builder.GROUND, 'shield-export.js', 'ground-impact-bake.js', *builder.DUST, *builder.UI, 'dust-editor.js']
        positions = [html.index('<script id="' + n + '">') for n in names]
        self.assertEqual(positions, sorted(positions))
        self.assertIn('FxDustDevilEditor.mount(globalThis)', html)
        data = json.loads(html.split('id="developerData">')[1].split('</script>')[0])
        self.assertEqual(list(data['sources']), names[2: -3])
        self.assertEqual(list(data['vendors']), list(builder.VENDORS))
        self.assertIn('spine notice', data['licenses'])
        sample = json.loads(html.split('id="sampleData">')[1].split('</script>')[0])
        self.assertEqual(sample['images']['page.png'], 'Zml4dHVyZQ==')

    def test_pins_missing_file_and_marker_fail_closed(self):
        self.manifest['runtime']['pixi'] = '8.23.0'
        self.write('assets/template/template.json', json.dumps(self.manifest))
        with self.assertRaises(ValueError):
            builder.build(self.root)
        self.manifest['runtime']['pixi'] = '8.22.0'
        self.write('assets/template/template.json', json.dumps(self.manifest))
        self.write('assets/dust-devil/src/ui.html', self.html + '<!-- SCRIPTS -->')
        with self.assertRaises(ValueError):
            builder.build(self.root)
        self.write('assets/dust-devil/src/ui.html', self.html)
        (self.root / 'assets/dust-devil/src/dust-runtime.js').unlink()
        with self.assertRaises(ValueError):
            builder.build(self.root)

    def test_script_escape(self):
        self.write('assets/dust-devil/src/dust-core.js', 'const test = "</script>";')
        html = builder.build(self.root)
        self.assertIn('const test = "<\\/script>";', html)
        data = json.loads(html.split('id="developerData">')[1].split('</script>')[0])
        self.assertEqual(data['sources']['dust-core.js'], 'const test = "</script>";')


if __name__ == '__main__':
    unittest.main()
