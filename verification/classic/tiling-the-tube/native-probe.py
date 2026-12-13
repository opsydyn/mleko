"""Adapt the checked peak-frame patch to capture the tube composite and replay a saved main input."""
from pathlib import Path
import sys

p = Path(sys.argv[1]) / "src/libprojectM/MilkdropPreset/MilkdropPreset.cpp"
s = p.read_text()


def replace(old, new):
    global s
    if s.count(old) != 1:
        raise ValueError(f"Unexpected native source at {old!r}")
    s = s.replace(old, new)


replace("(frame != 47 && frame != 48)", "(frame != 59 && frame != 60)")
replace("(frame == 47 || frame == 48)", "(frame == 59 || frame == 60)")
replace("BlurTexture::BlurLevel::Blur3", "BlurTexture::BlurLevel::Blur1")
marker = '    capture("feedback", m_state.mainTexture.lock(), false);'
replace(marker, marker + '''
    if (frame == 60 && std::getenv("MLEKO_STAGES")) {
        auto prior = m_state.blurTexture.GetDescriptorsForBlurLevel(BlurTexture::BlurLevel::Blur1);
        capture("prior1", prior.at(0).Texture(), false);
    }''')
marker = '    capture("overlay", m_state.mainTexture.lock(), false);'
replace(marker, marker + '''
    if (frame == 60 && std::getenv("MLEKO_STAGES")) {
        auto path = std::string(std::getenv("MLEKO_STAGES")) + "/uniforms.tsv";
        FILE* uniforms = std::fopen(path.c_str(), "w");
        if (!uniforms) std::abort();
        std::fprintf(uniforms, "frame\\ttime\\tq1\\tq2\\tq28\\tq30\\n%u\\t%.9g\\t%.9g\\t%.9g\\t%.9g\\t%.9g\\n", frame,
                     renderContext.time, static_cast<double>(m_state.frameQVariables[0]),
                     static_cast<double>(m_state.frameQVariables[1]), static_cast<double>(m_state.frameQVariables[27]),
                     static_cast<double>(m_state.frameQVariables[29]));
        if (std::fclose(uniforms)) std::abort();

        if (const char* input = std::getenv("MLEKO_COMPOSITE_MAIN_RGBA")) {
            // The main texture has already been y-flipped. Its GL row order matches capture("overlay").
            auto tex = m_state.mainTexture.lock();
            const auto width = tex->Width(), height = tex->Height();
            std::vector<unsigned char> pixels(static_cast<size_t>(width) * height * 4);
            FILE* f = std::fopen(input, "rb");
            if (!f || std::fread(pixels.data(), 1, pixels.size(), f) != pixels.size()
                || std::fgetc(f) != EOF || std::fclose(f)) std::abort();
            GLint binding;
            glGetIntegerv(GL_TEXTURE_BINDING_2D, &binding);
            glBindTexture(GL_TEXTURE_2D, tex->TextureID());
            glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, width, height, GL_RGBA, GL_UNSIGNED_BYTE, pixels.data());
            glBindTexture(GL_TEXTURE_2D, binding);
            capture("injected", tex, false);
        }
    }''')
marker = '    PerFrameUpdate();'
replace(marker, marker + r'''
    if (const char* path = std::getenv("MLEKO_Q_TRACE")) {
        static FILE* trace = std::fopen(path, "w");
        if (!trace) std::abort();
        if (frame == 1) {
            std::fprintf(trace, "frame,time,fps,bass,mid,treb,bass_att,mid_att,treb_att");
            for (int i = 1; i <= 32; ++i) std::fprintf(trace, ",q%d", i);
            std::fprintf(trace, "\n");
        }
        std::fprintf(trace, "%u,%.12g,%.12g,%.12g,%.12g,%.12g,%.12g,%.12g,%.12g", frame,
            *m_perFrameContext.time, *m_perFrameContext.fps, *m_perFrameContext.bass,
            *m_perFrameContext.mid, *m_perFrameContext.treb, *m_perFrameContext.bass_att,
            *m_perFrameContext.mid_att, *m_perFrameContext.treb_att);
        for (const auto q : m_state.frameQVariables) std::fprintf(trace, ",%.12g", q);
        std::fprintf(trace, "\n");
        std::fflush(trace);
    }''')
p.write_text(s)
