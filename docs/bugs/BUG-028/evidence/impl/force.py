"""Propagation harness (scratch): force per-target oracle verdicts, run the REAL test script as __main__, report exit code.
usage: force.py '<json {target: status}>' <script> [script args...]"""
import json, runpy, sys
sys.path.insert(0, 'e:/muse/Spine2D_curve_optimization/promo/PixiSpineFXLab/pixi-spine-fx-lab/scripts')
import developer_demo_oracle as o
forced = json.loads(sys.argv[1]); script = sys.argv[2]; sys.argv = [script] + sys.argv[3:]
def verdict(self, canvas, target):
    st = forced.get(target)
    return {'status': st, 'reason': 'forced ' + str(st), 'evidence': None} if st else orig(self, canvas, target)
orig = o.Oracle.verdict; o.Oracle.verdict = verdict
code = 'no SystemExit'
try:
    runpy.run_path(script, run_name='__main__')
except SystemExit as e:
    code = e.code
print('PROCESS_EXIT', code)
sys.exit(code if isinstance(code, int) else 1)
