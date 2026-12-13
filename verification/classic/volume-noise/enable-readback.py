"""Enable RGBA byte readback on the seeded macOS verification build."""
from pathlib import Path
import sys
path = Path(sys.argv[1]) / "src/libprojectM/Renderer/MilkdropNoise.cpp"
source = "#include <cstdlib>\n#include <fstream>\n" + path.read_text()
upload = "glTexImage3D(GL_TEXTURE_3D, 0, GL_RGBA8, 32, 32, 32, 0, GetPreferredInternalFormat(), GL_UNSIGNED_BYTE, textureData.data());"
for zoom, quality in [(1, "lq"), (4, "hq")]:
    start = source.index(f"auto textureData = generate3D(32, {zoom});")
    end = source.index(upload, start) + len(upload)
    source = source[:end] + f'''
        if (const auto dir = std::getenv("MLEKO_VOLUME_OUTPUT")) {{
            glGetTexImage(GL_TEXTURE_3D, 0, GL_RGBA, GL_UNSIGNED_BYTE, textureData.data());
            std::ofstream out(std::string(dir) + "/noisevol-{quality}.rgba", std::ios::binary);
            out.write(reinterpret_cast<const char*>(textureData.data()), textureData.size()*4);
            if (!out) std::abort();
        }}''' + source[end:]
path.write_text(source)
