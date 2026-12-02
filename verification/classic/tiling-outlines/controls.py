"""Generate the input presets for the controlled shape-outline comparison."""

import json
import math
from pathlib import Path
import struct
import sys


def float32(value):
    return struct.unpack("<f", struct.pack("<f", value))[0]


# Reference capture tick, original frame and the six implicated top-down texels.
CASES = [
    (30, 52, [(556, 4)]),
    (60, 57, [(564, 12), (565, 12), (566, 12)]),
    (90, 58, [(584, 13), (585, 13)]),
]
TIMES = [float32((frame + 1) / 60) for _, frame, _ in CASES]


def horizontal_coverage(time, row):
    center_y = (1 - (0.5 + 0.5 * math.cos(time / 1.5))) * 400
    edge_y = center_y - 40 / math.sqrt(2)
    return 1 - abs(row + 0.5 - edge_y)


WEIGHTS = [
    horizontal_coverage(time, points[0][1])
    for (_, _, points), time in zip(CASES, TIMES, strict=True)
]
BACKGROUNDS = {
    "black": (0, 0, 0),
    "dark": (31, 47, 83),
    "gray": (127, 127, 127),
    "light": (205, 173, 139),
    "white": (255, 255, 255),
    "original": None,
}
COLORS = {"white": (1.0, 1.0, 1.0), "red": (0.7, 0.0, 0.0), "tint": (0.2, 0.55, 0.9)}
OFFSETS = [-1, -0.5, -0.25, 0, 0.25, 0.5, 1]
LABELS = ["zero", "one", "byte"] + [str(v) for v in OFFSETS]


def pose(values):
    a, b, c = values
    return f"({a}+late*({b}-{a})+last*({c}-{b}))"


def shape(index, kind, color):
    fill = kind == "fill"
    edge = kind == "edge"
    alpha = 1 if fill else 0
    settings = {
        "enabled": 1, "sides": 4, "num_inst": 1 if edge else len(LABELS),
        "additive": 0, "thickOutline": 0, "textured": 0, "x": 0.5, "y": 0.5,
        "rad": 0.2 if edge else 0.019, "ang": 0, "a": alpha, "a2": alpha,
        "border_a": 1 - alpha,
    }
    for key, value in zip("rgb", color, strict=True):
        settings[key] = value
        settings[key + "2"] = value
        settings["border_" + key] = value
    code = ["late=above(time,0.75)", "last=above(time,1.25)"]
    if edge:
        code += ["t=" + pose(TIMES), "x=.5+.5*sin(t)", "y=.5+.5*cos(t/1.5)"]
    else:
        code += ["weight=" + pose(WEIGHTS), "x=" + pose([556.5 / 640, 565.5 / 640, 584.5 / 640])]
        # Fill centers land well inside the triangle. The other row set places the
        # top edge of the small square on a pixel center.
        if fill:
            code.append("y=1-(84.5+12*instance)/400")
        else:
            code.append("y=1-(220.5+12*instance+200*.019*0.7071067811865476)/400")
        values = ["0", "1", "int(weight*255+.5)/255"] + [
            f"weight+({offset}/255)" for offset in OFFSETS
        ]
        code.append("a=" + " + ".join(
            f"equal(instance,{i})*({a})" for i, a in enumerate(values)
        ))
        code += ["a2=a"] if fill else ["border_a=a", "a=0"]
    return [f"shapecode_{index}_{key}={v}" for key, v in settings.items()] + [
        f"shape_{index}_per_frame{i}={s};" for i, s in enumerate(code, 1)
    ]


def preset(background, color):
    if background is None:
        # Native post-fill RGB includes minor differences across neighboring texels.
        # Warp uv_orig includes projectM's half-texel offset.
        warp = (
            "float later=step(.75,time); float last=step(1.25,time);"
            "float3 bg0=float3(39,38,35);"
            "float3 bg1=float3(43,42,39+step(566.5,uv_orig.x*640));"
            "float3 bg2=float3(37,35-step(585.5,uv_orig.x*640),32);"
            "ret=lerp(lerp(bg0,bg1,later),bg2,last)/255;"
        )
    else:
        r, g, b = background
        warp = f"ret=float3({r},{g},{b})/255;"
    return "\n".join([
        "MILKDROP_PRESET_VERSION=201", "PSVERSION_WARP=2", "PSVERSION_COMP=2",
        "[preset00]", "fWaveAlpha=0", "bDarkenCenter=0",
        "warp_1=`shader_body { " + warp + " }",
        "comp_1=`shader_body { ret=tex2D(sampler_pc_main,uv-.5*texsize.zw).rgb; }",
        *shape(0, "edge", color), *shape(1, "fill", color), *shape(2, "line", color),
    ]) + "\n"


if __name__ == "__main__":
    dest = Path(sys.argv[1])
    dest.mkdir(parents=True, exist_ok=True)
    for bg, levels in BACKGROUNDS.items():
        for name, color in COLORS.items():
            (dest / f"{bg}-{name}.milk").write_text(preset(levels, color))
    plan = {
        "poses": [
            {"frame": tick, "originalFrame": frame, "points": positions, "analyticCoverage": w}
            for (tick, frame, positions), w in zip(CASES, WEIGHTS, strict=True)
        ],
        "controls": [
            {"label": label, "fillRow": 84 + 12 * i, "lineRow": 220 + 12 * i}
            for i, label in enumerate(LABELS)
        ],
    }
    (dest / "matrix.json").write_text(json.dumps(plan, indent=2) + "\n")
