"""Generate isolated outline inputs from the worktree root in a fresh directory."""
from pathlib import Path
import sys

out = Path(sys.argv[1])
out.mkdir(exist_ok=False)
preset = Path("apps/playground/src/brand/mleko.milk").read_text()
body = (
    preset.split("comp_1=")[0]
    .replace("shapecode_0_enabled=1", "shapecode_0_enabled=0")
    .replace("fWaveAlpha=0.950000", "fWaveAlpha=0")
    .replace("PSVERSION_WARP=0", "PSVERSION_WARP=2")
    + "warp_1=`shader_body { ret=float3(.1,.2,.3); }\n"
    + "comp_1=`shader_body { ret=tex2D(sampler_pc_main,uv-.5*texsize.zw).rgb; }\n"
)
for name, flag in [
    ("lower", "thickoutline=1"),
    ("thick", "thickOutline=1"),
    ("thin", "thickOutline=0"),
]:
    for add in (0, 1):
        source = body.replace("thickoutline=1", flag).replace("additive=1", f"additive={add}")
        (out / f"{name}-{add}.milk").write_text(source)

for path in Path("verification/fixtures").glob("*outline*.milk"):
    (out / ("control-" + path.name)).write_bytes(path.read_bytes())
