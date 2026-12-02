"""Apply after the early-frame native capture patch."""
import sys
from pathlib import Path
p = Path(sys.argv[1]) / "src/libprojectM/MilkdropPreset/MilkdropPreset.cpp"
s = p.read_text().replace("frame > 48", "frame > 2")
def before(marker, code):
    global s
    assert s.count(marker) == 1
    s = s.replace(marker, code + "\n" + marker)
before("        m_state.blurTexture.Update", "        GLint expected; glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &expected);\n        if (frame <= 2) std::fprintf(stderr, \"preblur %u %d\\n\", frame, expected);")
before("    m_border.Draw", """    if (frame <= 2) {
        GLint draw; glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &draw);
        std::fprintf(stderr, "border %u %d %.9g %.9g %.9g %.9g\\n", frame, draw,
            *m_perFrameContext.ob_r, *m_perFrameContext.ob_g, *m_perFrameContext.ob_b, *m_perFrameContext.ob_a);
    }""")
p.write_text(s)
