"""Adapt the existing peak probe to Flexi's previous-frame blur reads."""
from pathlib import Path
import sys

p = Path(sys.argv[1]) / "src/libprojectM/MilkdropPreset/MilkdropPreset.cpp"
s = p.read_text().replace("(frame != 47 && frame != 48)", "frame != 120").replace("(frame == 47 || frame == 48)", "frame == 120")
marker = '    capture("feedback", m_state.mainTexture.lock(), false);'
assert s.count(marker) == 1
p.write_text(s.replace(marker, marker + '''
    if (frame == 120 && std::getenv("MLEKO_STAGES")) {
        const auto descriptors = m_state.blurTexture.GetDescriptorsForBlurLevel(BlurTexture::BlurLevel::Blur3);
        if (descriptors.size() != 3) std::abort();
        capture("prior1", descriptors[0].Texture(), false);
        capture("prior3", descriptors[2].Texture(), false);
    }'''))
