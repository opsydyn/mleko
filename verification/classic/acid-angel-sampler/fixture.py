"""Write a 640 x 400 top-down linear RGBA8 sampler test texture to stdout."""
import sys

width, height = 640, 400
pixels = bytearray()
for y in range(height):
    for x in range(width):
        pixels.extend((255 * (x % 2), 255 * (y % 2), (37*x + 73*y + 19) % 256, 255))
sys.stdout.buffer.write(pixels)
