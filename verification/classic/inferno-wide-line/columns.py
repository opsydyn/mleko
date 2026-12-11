"""Compares drawings' interpolated positions with the smooth line's, column by column.

A smooth line's position does not change across its width, so a drawing that covers other pixels
of a column (or of a row, for a line that runs along y) can still be compared with it.

    python3 columns.py SEGMENTS SMOOTH DRAWN...

SEGMENTS holds each line's clip coordinates at 640x400, and the other files are wide-line's
output. Prints, for each DRAWN: positions equal, positions differing and the lines they are in,
pixels outside the line's columns, and how many of the smooth line's pixels it covers.
"""

import math
import struct
import sys


def load(path):
    lines = {}
    for row in open(path):
        index, x, y, _, wx, wy = row.split()
        lines.setdefault(int(index), {})[(int(x), int(y))] = (wx, wy)
    return lines


def f32(value):
    return struct.unpack("f", struct.pack("f", value))[0]


def viewport_product(a, b):
    """The GPU's product of a clip coordinate and half the viewport, as wide-line.mm has it."""
    ua, ub = (struct.unpack("I", struct.pack("f", value))[0] for value in (a, b))
    ea, eb = (ua >> 23) & 255, (ub >> 23) & 255
    if ea in (0, 255) or eb in (0, 255):
        return f32(a * b)
    ma, mb = (ua & 0x7FFFFF) | 0x800000, (ub & 0x7FFFFF) | 0x800000
    ah, al, bh, bl = ma >> 12, ma & 0xFFF, mb >> 12, mb & 0xFFF
    mid = ah * bl + al * bh
    low = (((mid & 0xFFF) << 12) + al * bl + 0x400000) & 0xFFFFFFFF
    high = (ah * bh + (mid >> 12) + (low >> 24)) & 0xFFFFFFFF
    carry = high >> 23
    mantissa = high if carry == 1 else ((high << 1) | ((low >> 23) & 1)) & 0xFFFFFFFF
    exponent = ea + eb + carry
    if exponent < 128 or exponent > 381:
        return f32(a * b)
    bits = ((ua ^ ub) & 0x80000000) | ((exponent - 127) << 23) | (mantissa & 0x7FFFFF)
    return struct.unpack("f", struct.pack("I", bits))[0]


def major_axes(path):
    """0 where a line runs along x and 1 where it runs along y, by its snapped ends."""
    axes = []
    for row in open(path):
        clip = [f32(float(value)) for value in row.split()]
        half = (320.0, 200.0, 320.0, 200.0)
        ax, ay, bx, by = (
            math.floor(f32(viewport_product(c, h) + h) * 256 + 0.5) for c, h in zip(clip, half)
        )
        axes.append(0 if abs(bx - ax) >= abs(by - ay) else 1)
    return axes


if __name__ == "__main__":
    axes = major_axes(sys.argv[1])
    smooth = load(sys.argv[2])
    column = {}
    for index, pixels in smooth.items():
        for pixel, position in pixels.items():
            column[(index, pixel[axes[index]])] = position
    total = sum(len(pixels) for pixels in smooth.values())
    for path in sys.argv[3:]:
        equal = differing = outside = 0
        covered = set()
        lines = set()
        for index, pixels in load(path).items():
            for pixel, position in pixels.items():
                key = (index, pixel[axes[index]])
                if key not in column:
                    outside += 1
                    continue
                if column[key] == position:
                    equal += 1
                else:
                    differing += 1
                    lines.add(index)
                if pixel in smooth[index]:
                    covered.add((index, pixel))
        print(
            f"{path}: {equal} equal, {differing} differing in {len(lines)} lines, "
            f"{outside} outside the line's columns, covers {len(covered)} of {total}"
        )
