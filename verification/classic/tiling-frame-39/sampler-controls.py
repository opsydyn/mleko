"""Recreate constant-UV filter probes from the measured native sampling footprints."""
import json
from pathlib import Path
import sys

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
inputs = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).with_name("sampler-inputs.json")
for row in json.loads(inputs.read_text()):
    frame = row["frame"]
    uv = row["uv"]
    x, y = row["base"]
    red = row["red"]
    source = f'''MILKDROP_PRESET_VERSION=201
PSVERSION_WARP=3
PSVERSION_COMP=3
[preset00]
fWaveAlpha=0
warp=0
zoom=1
per_frame_1=q1={uv[0]:.17f};q2={uv[1]:.17f};
warp_1=`shader_body {{float lr=step({x + 1.5},uv_orig.x*640);float tb=step({y + 1.5},uv_orig.y*400);ret=lerp(lerp({red[0]}.0,{red[1]}.0,lr),lerp({red[2]}.0,{red[3]}.0,lr),tb)/255;}}
comp_1=`shader_body {{
comp_2=`float2 pos=float2(q1,q2);
comp_3=`float i=floor(uv_orig.y*8); float j=floor(uv_orig.x*8);
comp_4=`float2 duv=float2(j-3,i-3)*texsize.zw/4096;float red=tex2D(sampler_fw_main,pos+duv).r;
comp_5=`float3 packed=floor(frac(red*float3(1,256,65536))*256)/255;
comp_6=`ret=packed;
comp_7=`}}
'''
    (out / f"frame-{frame}.milk").write_text(source)
    for lane in "xy":
        encoded = source.replace("frac(red*float3", f"frac((pos+duv).{lane}*float3")
        (out / f"uv{lane}-{frame}.milk").write_text(encoded)
    decay = source.replace("ret=packed;", "ret=saturate(red)*.99-.005;")
    (out / f"decay-{frame}.milk").write_text(decay)
    taps = f"ret=tex2D(sampler_pc_main,(float2({x + .5},{y + .5})+float2(step(3.5,j),step(3.5,i)))*texsize.zw).rgb;"
    (out / f"taps-{frame}.milk").write_text(source.replace("ret=packed;", taps))
