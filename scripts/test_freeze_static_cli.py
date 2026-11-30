import hashlib
import io
import json
import math
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / 'scripts/bake_freeze_png.cjs'


class FreezeStaticCLI(unittest.TestCase):
    def run_cli(self, *args):
        return subprocess.run(['node', str(CLI), *map(str, args)], capture_output=True, text=True, timeout=30)

    def test_real_archive_and_independent_pixels(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, first, result = [root / n for n in ('source.png', 'default.zip', 'result.zip')]
            w, h = 16, 9
            original = [(40, 80, 120, 0 if x == 8 else 1 + (y * w + x) % 255) for y in range(h) for x in range(w)]
            image = Image.new('RGBA', (w, h)); image.putdata(original); image.save(source)
            raw = source.read_bytes()
            run = self.run_cli(source, first); self.assertEqual(run.returncode, 0, run.stderr)
            with zipfile.ZipFile(first) as z:
                self.assertIsNone(z.testzip()); settings = json.loads(z.read('sequence.json'))['settings']
            settings.update(originX=2, originY=4, growthRadius=10, edgeWidth=2, neighborhood=4, noiseRoughness=0, glow=1, frostOpacity=1)
            for key in ('coverageCurve', 'edgeGlowCurve'):
                settings[key]['keys'] = [{'id': 'start', 'x': 0, 'y': 0 if key == 'coverageCurve' else 1, 'mode': 'linear'}, {'id': 'end', 'x': 1, 'y': 1, 'mode': 'linear'}]
            preset = root / 'preset.json'; preset.write_text(json.dumps(settings), encoding='utf-8')
            run = self.run_cli(source, result, preset); self.assertEqual(run.returncode, 0, run.stderr)
            with zipfile.ZipFile(result) as z:
                self.assertIsNone(z.testzip()); self.assertEqual(len(z.namelist()), 41)
                m = json.loads(z.read('sequence.json')); self.assertEqual(m['backend'], 'cpu-static'); self.assertEqual(m['source']['sha256'], hashlib.sha256(raw).hexdigest()); self.assertEqual(m['settings'], settings)
                self.assertEqual(m['frames'], [{'file': f'frames/frame_{i:05}.png', 'frame': i, 'timeSeconds': i / 60} for i in range(40)])
                for i in range(40):
                    step = math.floor((i / 39) * 10)
                    expected = []
                    for y in range(h):
                        for x in range(w):
                            r, g, b, a = original[y * w + x]
                            d = abs(x - 2) + abs(y - 4)
                            if not a: expected.append((0, 0, 0, 0))
                            elif x < 8 and d <= step: expected.append(tuple(settings['edgeColor'] if d > step - 2 else settings['frostColor']) + (a,))
                            else: expected.append((r, g, b, a))
                    with Image.open(io.BytesIO(z.read(m['frames'][i]['file']))) as frame:
                        self.assertEqual((frame.mode, frame.size), ('RGBA', (w, h))); self.assertEqual(list(frame.getdata()), expected, f'frame {i}')
            before = result.read_bytes(); run = self.run_cli(source, result, preset); self.assertNotEqual(run.returncode, 0); self.assertIn('already exists', run.stderr); self.assertEqual(result.read_bytes(), before)
            self.assertEqual(source.read_bytes(), raw)
            bad = root / 'bad.zip'; preset.write_text('{}', encoding='utf-8'); run = self.run_cli(source, bad, preset); self.assertNotEqual(run.returncode, 0); self.assertFalse(bad.exists()); self.assertFalse(list(root.glob('.freeze-*')))


if __name__ == '__main__':
    unittest.main()
