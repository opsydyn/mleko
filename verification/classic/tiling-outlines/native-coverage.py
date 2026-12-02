"""Add the floating-point measurement immediately after projectM's ordinary outline draw."""
from pathlib import Path
import shutil
import sys

directory = Path(sys.argv[1]) / "src/libprojectM/MilkdropPreset"
shape = directory / "CustomShape.cpp"
source = shape.read_text()
include = '#include "CustomShape.hpp"'
draw = "glDrawArrays(GL_LINE_LOOP, 0, sides);"
assert source.count(include) == source.count(draw) == 1
assert "captureOutlineCoverage(" not in source
shutil.copyfile(Path(__file__).with_name("native-coverage.hpp"), directory / "native-coverage.hpp")
shape.write_text(source.replace(include, include + '\n#include "native-coverage.hpp"')
                 .replace(draw, draw + "\n                captureOutlineCoverage(points);"))
