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


class FreezeGridCLI(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / 'grid.png'
        self.w, self.h = 12, 5
        self.original = []
        sheet = Image.new('RGBA', (8 * self.w, 5 * self.h))
        for i in range(40):
            pixels = [(40+i, 80, 120, 0 if x == 6 or (i == 20 and (x,y) == (2,2)) else 1 + (i+x+y) % 255) for y in range(self.h) for x in range(self.w)]
            frame = Image.new('RGBA', (self.w, self.h)); frame.putdata(pixels)
            sheet.paste(frame, ((i % 8)*self.w, (i//8)*self.h))
            self.original.append(pixels)
        sheet.save(self.source)

    def run_cli(self, *args):
        return subprocess.run(['node', str(CLI), *map(str,args)], capture_output=True, text=True, timeout=30)

    def defaults(self):
        out = self.root / 'defaults.zip'
        run = self.run_cli(self.source, out, '--grid', 8, 5)
        self.assertEqual(run.returncode, 0, run.stderr)
        with zipfile.ZipFile(out) as z:
            return json.loads(z.read('sequence.json'))['settings']

    def preset(self):
        settings = self.defaults()
        settings.update(originX=2, originY=2, growthRadius=10, edgeWidth=2, neighborhood=4, noiseRoughness=0, glow=1, frostOpacity=1)
        for key in ('coverageCurve', 'edgeGlowCurve'):
            settings[key]['keys'] = [{'id':'start','x':0,'y':0 if key=='coverageCurve' else 1,'mode':'linear'}, {'id':'end','x':1,'y':1,'mode':'linear'}]
        return settings

    def test_dynamic_grid_pixels_and_repeated_archive(self):
        settings = self.preset()
        preset = self.root/'preset.json'; preset.write_text(json.dumps(settings), encoding='utf-8')
        out = self.root/'out.zip'; again = self.root/'again.zip'
        raw = self.source.read_bytes()
        run = self.run_cli(self.source,out,preset,'--grid',8,5); self.assertEqual(run.returncode,0,run.stderr)
        with zipfile.ZipFile(out) as z:
            self.assertIsNone(z.testzip()); self.assertEqual(len(z.namelist()),41)
            m=json.loads(z.read('sequence.json'))
            self.assertEqual(m['backend'],'cpu-animated-grid'); self.assertEqual(m['source']['sha256'],hashlib.sha256(raw).hexdigest())
            self.assertEqual(m['source']['frameCount'],40); self.assertEqual(m['source']['columns'],8); self.assertEqual(m['source']['rows'],5)
            self.assertEqual(m['diagnostics']['transparentOriginFrames'],[20]); self.assertEqual(m['sourceFrameFormula'],'frameIndex')
            for i in range(40):
                frame=m['frames'][i]; self.assertEqual(frame['timeSeconds'],i/60); self.assertEqual(frame['sourceFrame'],i)
                step=math.floor(i/39*10); expected=[]
                for y in range(self.h):
                    for x in range(self.w):
                        r,g,b,a=self.original[i][y*self.w+x]; d=abs(x-2)+abs(y-2)
                        if not a: expected.append((0,0,0,0))
                        elif i!=20 and x<6 and d<=step: expected.append(tuple(settings['edgeColor'] if d>step-2 else settings['frostColor'])+(a,))
                        else: expected.append((r,g,b,a))
                with Image.open(io.BytesIO(z.read(frame['file']))) as im:
                    self.assertEqual((im.mode,im.size),('RGBA',(self.w,self.h))); self.assertEqual(list(im.getdata()),expected,f'frame {i}')
        run=self.run_cli(self.source,again,preset,'--grid',8,5); self.assertEqual(run.returncode,0,run.stderr)
        self.assertEqual(out.read_bytes(),again.read_bytes()); self.assertEqual(self.source.read_bytes(),raw)

    def test_grid_rejects_wrong_count_fraction_and_layout(self):
        for columns,rows in [(4,5),(8,4),(0,5),('8.5',5),(5,8),('08',5)]:
            out=self.root/'bad.zip'; run=self.run_cli(self.source,out,'--grid',columns,rows)
            self.assertNotEqual(run.returncode,0); self.assertFalse(out.exists())
        self.assertFalse(list(self.root.glob('.freeze-*')))

    def test_additional_nucleus_blocked_in_later_frame_rejected(self):
        settings=self.preset(); settings.update(originX=0,originY=0,additionalNuclei=[[2,2]])
        preset=self.root/'blocked.json'; preset.write_text(json.dumps(settings),encoding='utf-8')
        out=self.root/'blocked.zip'; run=self.run_cli(self.source,out,preset,'--grid',8,5)
        self.assertNotEqual(run.returncode,0); self.assertIn('frame 20',run.stderr); self.assertFalse(out.exists())

    def test_static_mode_remains_single_image(self):
        im=Image.new('RGBA',(self.w,self.h)); im.putdata(self.original[0]); still=self.root/'still.png'; im.save(still)
        out=self.root/'still.zip'; run=self.run_cli(still,out); self.assertEqual(run.returncode,0,run.stderr)
        with zipfile.ZipFile(out) as z:
            m=json.loads(z.read('sequence.json')); self.assertEqual(m['backend'],'cpu-static'); self.assertNotIn('sourceFrameFormula',m)
            self.assertEqual(m['source']['format'],'png-rgba8'); self.assertNotIn('sourceFrame',m['frames'][0]); self.assertEqual(len(z.namelist()),41)


if __name__=='__main__':
    unittest.main()
