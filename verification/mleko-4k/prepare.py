"""Prepare both pinned probes against one local preview server."""
from pathlib import Path
import hashlib, sys
here = Path(__file__).resolve().parent
baseline = Path(sys.argv[1]).resolve()
old = "cdc62c219963cfd6ceb63d84be464a5b161d092d247dd4490c358f8fefaa5e19"
new = "dc3f06dd3f9b9cc11aca00ac2e0237eae6f89e10604a04774692fad6dc60a865"
for mode, root, digest, fill, encoder in [
    ("before", baseline, old, "me,l,h,p,m", "v"),
    ("after", here.parents[1]/"apps/playground/dist", new, "me,h,v,p,m", "y")
]:
    bundle, = (root/"assets").glob("index-*.js")
    assert hashlib.sha256(bundle.read_bytes()).hexdigest() == digest
    src = (here.parent/"music-4.1.8/browser.mjs").read_text()
    src = src.replace("a45ab10956009291d8dc49be90d901152286d86cf1d8c064c522be96ffb74d5c",digest)
    src = src.replace("k3(m,we)", "k3(f,we)").replace("profile=authentic","profile=enhanced")
    if mode == "before":
        src = src.replace("127.0.0.1:48768", "127.0.0.1:48769")
    (here/f"{mode}.mjs").write_text(src)
    profile = (here.parent/"flower-4.1.8/profile.mjs").read_text()
    profile = profile.replace("../music-4.1.8/browser.mjs",f"./{mode}.mjs")
    profile = profile.replace("fill(fe,h,g,u,d)",f"fill({fill})").replace("writeBuffer(p,0,u)","writeBuffer(g,0,p)")
    profile = profile.replace("v.beginRenderPass",encoder+".beginRenderPass").replace("le.length","fe.length")
    (here/f"profile-{mode}.mjs").write_text(profile)
