"""Derive candidate probes from preserved harnesses. Generated files stay local."""
from pathlib import Path
import hashlib

here = Path(__file__).resolve().parent
verification = here.parent
music = verification / "music-4.1.8"
bundle, = (verification.parent / "apps/playground/dist/assets").glob("index-*.js")
sha = hashlib.sha256(bundle.read_bytes()).hexdigest()
source = (music / "browser.mjs").read_text()
before = 'a45ab10956009291d8dc49be90d901152286d86cf1d8c064c522be96ffb74d5c'
assert source.count(before) == 1
(here / "browser.mjs").write_text(source.replace(before, sha))
profile = (verification / "flower-4.1.8/profile.mjs").read_text()
(here / "profile.mjs").write_text(profile.replace("../music-4.1.8/browser.mjs","./browser.mjs"))
(here / "live.py").write_text((music / "live.py").read_text())
print(sha)
(here / "run.py").write_text((music / "run.py").read_text())
