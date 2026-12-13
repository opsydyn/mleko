"""Instrument the pinned projectM source after applying the early-frame patch."""
from pathlib import Path
import sys
src = Path(sys.argv[1]) / 'src/libprojectM/MilkdropPreset'
p = src / 'MilkdropPreset.cpp'
s = p.read_text().replace('#include <cstdio>', '#include <cstdio>\nunsigned mlekoTraceFrame = 0;')
s = s.replace('    static unsigned frame = 0;','    auto& frame = ::mlekoTraceFrame;')
p.write_text(s.replace('frame > 48','(frame < 4 || frame > 8)'))
p = src / 'CustomWaveform.cpp'
s = '#include <cstdio>\n#include <cstdlib>\nextern unsigned mlekoTraceFrame;\n' + p.read_text()
marker = '        glBufferSubData(GL_ARRAY_BUFFER, 0, sizeof(ColoredPoint) * smoothedVertexCount'
assert s.count(marker) == 1
p.write_text(s.replace(marker, '''        if (::mlekoTraceFrame >= 4 && ::mlekoTraceFrame <= 8) {
            const auto path = std::string(std::getenv("MLEKO_STAGES")) + "/" + std::to_string(::mlekoTraceFrame)
                + "-copy-" + std::to_string(iteration) + ".f32";
            FILE* file = std::fopen(path.c_str(), "wb");
            if (!file || smoothedVertexCount != 31 || iterations != 4) std::abort();
            for (int n = 0; n < smoothedVertexCount; ++n) {
                const auto& p = pointsSmoothed[n];
                const float clip[] = {p.x, -p.y, 0, 1, p.r, p.g, p.b, p.a};
                if (std::fwrite(clip,sizeof(float),8,file) != 8) std::abort();
            }
            if (std::fclose(file)) std::abort();
        }
''' + marker))
