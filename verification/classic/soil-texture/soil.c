// Writes an image as projectM 4.1.3's TextureManager loads it from disk: stb_image from
// its vendored SOIL2 decodes it to RGBA, then SOIL_FLAG_MULTIPLY_ALPHA replaces every
// colour channel c with (c*a+128)>>8. The result is written as an RGB PNG.
//   cc -O2 soil.c "$SOIL2/etc1_utils.c" -I"$SOIL2" -o soil && ./soil cells.jpg cells.png
#define STB_IMAGE_IMPLEMENTATION
#include "stb_image.h"
#define STB_IMAGE_WRITE_IMPLEMENTATION
#include "stb_image_write.h"
#include <stdio.h>
#include <stdlib.h>

int main(int argc, char **argv) {
  if (argc != 3) return fprintf(stderr, "usage: soil input output.png\n"), 2;
  int w, h, n;
  unsigned char *rgba = stbi_load(argv[1], &w, &h, &n, 4);
  if (!rgba) return fprintf(stderr, "%s\n", stbi_failure_reason()), 1;
  unsigned char *rgb = malloc((size_t)w * h * 3);
  for (int i = 0; i < w * h; i++)
    for (int c = 0; c < 3; c++) rgb[3 * i + c] = (rgba[4 * i + c] * rgba[4 * i + 3] + 128) >> 8;
  if (!stbi_write_png(argv[2], w, h, 3, rgb, w * 3)) return fprintf(stderr, "write failed\n"), 1;
  return 0;
}
