from pathlib import Path
music = Path(__file__).resolve().parent.parent / "music-4.1.8"
src = (music / "browser.mjs").read_text()
original = "a45ab10956009291d8dc49be90d901152286d86cf1d8c064c522be96ffb74d5c"
src = src.replace("k3(m,we)", "k3(f,we)").replace("profile=authentic","profile=enhanced")
before = src.replace(original,"484d66a3b11a0f4baba23f41480eacff4b374291d65c445388262d908c9f3729").replace("48768","48769")
after = src.replace(original,"5a7f3253bedc46bd8ffdc75eee1df8ca8c291e5446a9063d44c498ba4afe4d13")
after = after.replace("profile=enhanced","profile=enhanced&aa=display")
