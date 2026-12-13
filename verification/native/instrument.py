"""Instrument a private copy of the checked upstream release. Rendering code stays intact."""
from pathlib import Path
import sys

root = Path(sys.argv[1]) / 'src/libprojectM'
def replace(file, old, new):
    p = root / file
    source = p.read_text()
    assert source.count(old) == 1, (file, old)
    p.write_text(source.replace(old, new))

replace('TimeKeeper.cpp', 'double currentFrameTime = std::chrono::duration<double>(currentTime - m_startTime).count();',
        'double currentFrameTime = m_currentTime + 1.0 / 60.0;')
p = root / 'MilkdropPreset/PresetState.cpp'
s = p.read_text()
start = s.index('    std::random_device randomDevice;')
end = s.index('\n}',start)
p.write_text(s[:start] + '    for (auto& offset : hueRandomOffsets) offset = 0.0f;' + s[end:])
replace('ProjectM.cpp', '#include "ProjectM.hpp"', '#include <cstdio>\n#include <cstdlib>\n#include "ProjectM.hpp"')
replace('ProjectM.cpp', 'auto renderContext = GetRenderContext();', '''auto renderContext = GetRenderContext();
    static FILE* trace = std::fopen(std::getenv("MLEKO_TRACE"), "wb");
    if (!trace) std::abort();
    const float scalars[] = {renderContext.time, audioData.bassAtt, audioData.vol};
    std::fwrite(scalars, sizeof(float), 3, trace);
    std::fwrite(audioData.waveformLeft.data(), sizeof(float), 480, trace);
    std::fwrite(audioData.waveformRight.data(), sizeof(float), 480, trace);
    std::fflush(trace);''')

# The original samples the wall clock separately for each noise texture. Pin the three full-size 2D textures.
replace('Renderer/MilkdropNoise.cpp',
        'std::default_random_engine randomGenerator(randomSeed);\n    std::uniform_int_distribution<int> randomDistribution(0, INT32_MAX);\n\n    std::vector<uint32_t> textureData;\n    textureData.resize(size * size);',
        'std::default_random_engine randomGenerator(size == 256 && (zoomFactor == 1 || zoomFactor == 4 || zoomFactor == 8) ? 1u : randomSeed);\n    std::uniform_int_distribution<int> randomDistribution(0, INT32_MAX);\n\n    std::vector<uint32_t> textureData;\n    textureData.resize(size * size);')

# macOS rand_r has the same sequence as rand. Isolate shader draws from unrelated
# process-wide callers (extra draws were observed around framebuffer captures).
replace('MilkdropPreset/MilkdropShader.cpp', 'static_cast<float>(rand() % 7381)',
        'static_cast<float>([] { static unsigned seed = 1; return rand_r(&seed); }() % 7381)')
replace('MilkdropPreset/MilkdropShader.cpp', '#include "MilkdropShader.hpp"',
        '#include <cstdio>\n#include <cstdlib>\n#include "MilkdropShader.hpp"')
replace('MilkdropPreset/MilkdropShader.cpp', '''m_shader.SetUniformFloat4("rand_frame", {floatRand(),
                                             floatRand(),
                                             floatRand(),
                                             floatRand()});''', '''const glm::vec4 frameRandom{floatRand(), floatRand(), floatRand(), floatRand()};
    m_shader.SetUniformFloat4("rand_frame", frameRandom);
    if (const char* path = std::getenv("MLEKO_RAND_TRACE")) {
        static FILE* trace = std::fopen(path, "w");
        if (!trace) std::abort();
        std::fprintf(trace, "%d %s %.9g %.9g %.9g %.9g\\n", presetState.renderContext.frame,
            m_type == ShaderType::WarpShader ? "warp" : "comp",
            frameRandom.x, frameRandom.y, frameRandom.z, frameRandom.w);
        std::fflush(trace);
    }''')

# Seed only the two 32³ volume generators for paired synthetic replays.
replace('Renderer/MilkdropNoise.cpp',
        'auto MilkdropNoise::generate3D(int size, int zoomFactor) -> std::vector<uint32_t>\n{\n    uint32_t randomSeed = static_cast<uint32_t>(std::chrono::system_clock::now().time_since_epoch().count());',
        'auto MilkdropNoise::generate3D(int size, int zoomFactor) -> std::vector<uint32_t>\n{\n    uint32_t randomSeed = 1u;')

# Observe the EEL register before/after the native clamp and the separate display setting.
replace('MilkdropPreset/MilkdropPreset.cpp', '#include "MilkdropPreset.hpp"',
        '#include <cstdio>\n#include <cstdlib>\n#include "MilkdropPreset.hpp"')
echo_clamp = '    *m_perFrameContext.echo_zoom = std::max(0.001, std::min(1000.0, *m_perFrameContext.echo_zoom));'
replace('MilkdropPreset/MilkdropPreset.cpp', echo_clamp,
        '    const auto rawEchoZoom = *m_perFrameContext.echo_zoom;\n' + echo_clamp + '''
    if (const char* path = std::getenv("MLEKO_ECHO_ZOOM_TRACE")) {
        static FILE* trace = std::fopen(path, "w");
        if (!trace) std::abort();
        std::fprintf(trace, "%.0f %.17g %.17g %.9g\\n", *m_perFrameContext.frame,
            rawEchoZoom, *m_perFrameContext.echo_zoom, static_cast<float>(m_state.videoEchoZoom));
        std::fflush(trace);
    }''')

# Opt-in trace for comparing native overload selection with Mleko's WGSL lowering.
replace('MilkdropPreset/MilkdropShader.cpp',
        '    // Now we have GLSL source for the preset shader program (hopefully it\'s valid!)',
        '''    if (const char* directory = std::getenv("MLEKO_SHADER_DUMP")) {
        const auto path = std::string(directory) + "/" +
                          (m_type == ShaderType::WarpShader ? "warp.glsl" : "comp.glsl");
        auto* output = std::fopen(path.c_str(), "w");
        if (!output) std::abort();
        std::fputs(generator.GetResult(), output);
        if (std::fclose(output)) std::abort();
    }''')
