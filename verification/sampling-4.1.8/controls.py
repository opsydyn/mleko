"""Generate fresh projectM 4.1.8 sampling controls from the checkout root."""
from pathlib import Path
import sys

out = Path(sys.argv[1])
out.mkdir(exist_ok=False)
for name, count, sep, spectrum in [
    ("short", 129, 0, 0),
    ("expanded", 512, 120, 0),
    ("spectrum", 173, 61, 1),
    ("clamped", 640, 500, 1),
]:
    (out / f"{name}.milk").write_text(f"""MILKDROP_PRESET_VERSION=201
PSVERSION_WARP=2
PSVERSION_COMP=2
[preset00]
fWaveAlpha=0
fWaveScale=1
wavecode_0_enabled=1
wavecode_0_samples={count}
wavecode_0_sep={sep}
wavecode_0_bSpectrum={spectrum}
wavecode_0_bUseDots=0
wavecode_0_bDrawThick=0
wavecode_0_scaling=1
wavecode_0_smoothing=0
wavecode_0_r=1
wavecode_0_g=1
wavecode_0_b=1
wavecode_0_a=1
wave_0_per_point1=x=sample;y=.5+.14*sin(value1+value2*.4);
warp_1=`shader_body {{ ret=0.; }}
comp_1=`shader_body {{ ret=tex2D(sampler_pc_main,uv-.5*texsize.zw).rgb; }}
""")
(out / "sampling-thin.milk").write_bytes(Path("verification/fixtures/thin-custom-line-rows.milk").read_bytes())
source = (out / "short.milk").read_text()
(out / "animated.milk").write_text(source + "wave_0_per_frame1=samples=if(below(frame,2),1,if(below(frame,50),600,if(below(frame,80),2,137)));\n")
