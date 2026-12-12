# Hardware WebGPU Developer ZIP: all attempts, including the unsuccessful ones

NVIDIA Blackwell (hardware, `isFallbackAdapter` false). Every file below is a full 18-case run
(9 editors x WebGL + WebGPU) unless stated. WebGL cases passed with 0 differing pixels in every run; every failure is a
WebGPU case.

| File | Oracle/budget at the time | Result | Failures |
|---|---|---|---|
| `00-first-hw-run-extractBytes-oracle.*` | `extractBytes()` reference (alpha-convention mismatch), superseded | 9 WebGL PASS, 9 WebGPU FAIL | methodology error, not a state difference |
| `01-screenshot-oracle-no-settle-fixed160-17of18.log` | canvas screenshot, fixed budget 160 px | 17/18 | rain-webgpu 917 px |
| `02-settle400-fixed160-16of18.log` | + 400 ms settle, fixed 160 | 16/18 | embers-webgpu (control margin 157 px), rain-webgpu 342 px |
| `03-settle400-fixed160-17of18.log` | same | 17/18 | one WebGPU case |
| `04-best-of-3-fixed160-16of18.log` (+`04-results.json`) | best of 3 launches, fixed 160 | 16/18 | embers-webgpu (control margin), rain-webgpu [428, 680, 582] px in the three launches |
| `05-best-of-3-fixed160-18of18.log` (+`05-results.json`) | same | 18/18 | none |
| `adaptive-run1..3.results.json` | adaptive budget (35 % of nearest wrong state, cap 1024) + best of 3 | 18/18 three times | none |

Sensitivity self-checks (`mutation-*.log`): tampered states fail (software rain 3935 px; hardware WebGPU embers 364 px vs
allowed 63, wind 519 px vs allowed 91).

## What the passing result does and does not show

The adaptive budget and "one successful launch out of up to three" show **acceptable visual parity of the Developer
ZIP with the editor within this oracle** (a wrong state differs by hundreds to thousands of pixels from the nearest
alternative, the residual stays below 35 % of that distance, and tampered states are rejected). They do **not**
guarantee that every individual hardware WebGPU launch matches: rasterisation at particle edges is not
deterministic launch to launch on this GPU (the exported app differs from itself by up to ~90 px, single launches
differed from the editor by up to ~1000 px), and runs 01-04 above failed for exactly that reason. The tolerances are
a statement about this machine's GPU; another GPU may need a larger cap, and a pixel-exact WebGPU test is not
possible with this setup. Documented as F-5 in
`developer-zip-oracle.md`.
