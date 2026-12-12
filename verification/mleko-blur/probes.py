from pathlib import Path

music = Path(__file__).resolve().parent.parent / "music-4.1.8"
src = (music / "browser.mjs").read_text()
original = "a45ab10956009291d8dc49be90d901152286d86cf1d8c064c522be96ffb74d5c"
src = src.replace("k3(m,we)", "k3(f,we)").replace("profile=authentic", "profile=enhanced")
before = src.replace(original,"b986ebb429e24d66faee50ec0565e3d0d5eb43c2aaa94cb6104ff70c3a8f6fb7").replace("48768","48769")
after = src.replace(original,"484d66a3b11a0f4baba23f41480eacff4b374291d65c445388262d908c9f3729")
