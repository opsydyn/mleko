"""Compare original and recovered EEL source using the pinned MilkDrop 2 loader.

Usage: python3 legacy-equations.py MILKDROP2_CHECKOUT ORIGINAL_PACK RECOVERED OUTPUT
OUTPUT must be new. Its oracle/ copies take their affected EEL block from the
original loader's output and can be rendered by the projectM reference harness.
"""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

revision = "f05b0d811a87a17c4624170c26c93bac39b05bde"
checkout, pack, recovered, output = map(Path, sys.argv[1:])
source = subprocess.check_output(["git", "-C", checkout, "show", revision + ":src/vis_milk2/state.cpp"]).decode("latin1")
source = source.replace("\r\n", "\n")

def definition(signature):
    start = source.index(signature)
    return source[start:source.index("\n}", start) + 2]

# Keep the upstream function bodies. Substitute standard containers for the two
# Winamp storage aliases and provide the constants from state.h and md_defines.h.
adapter = """#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
using VarNameList=std::vector<std::string>;
using IntList=std::vector<int>;
FILE* fLastFilePtr=nullptr;
#define MAX_BIGSTRING_LEN 32768
#define LINEFEED_CONTROL_CHAR 1
struct CState { static void StripLinefeedCharsAndComments(char*, char*); };
"""
for signature in ["bool _GetLineByName(", "void GetFastString(", "void ReadCode(",
                  "void CState::StripLinefeedCharsAndComments("]:
    body = definition(signature)
    if signature.startswith("bool _GetLineByName"):
        # Old MSVC kept for-loop counters in scope after the loop.
        assert body.count("for (int i=0; i<N; i++)") == 1
        body = body.replace("for (int i=0; i<N; i++)", "int i; for (i=0; i<N; i++)")
    adapter += body + "\n"
adapter += """int main(int argc, char** argv) {
    if(argc!=3)return 1;
    FILE* file=fopen(argv[1],"rb"); if(!file)return 2;
    char lines[MAX_BIGSTRING_LEN+2]={},code[MAX_BIGSTRING_LEN+2]={};
    ReadCode(file,lines,argv[2]);CState::StripLinefeedCharsAndComments(lines,code);
    return fwrite(code,1,strlen(code),stdout)!=strlen(code) || fclose(file);
}
"""
rows = []
files = {}
digest = lambda b: hashlib.sha256(b).hexdigest()
with tempfile.TemporaryDirectory() as temp:
    cpp = Path(temp) / "loader.cpp"
    binary = Path(temp) / "loader"
    cpp.write_text(adapter)
    subprocess.run(["c++", "-std=c++17", str(cpp), "-o", str(binary)], check=True)
    for line in Path(__file__).with_name("originals.jsonl").read_text().splitlines():
        row = json.loads(line)
        file = pack / row["name"]
        raw = file.read_bytes()
        if digest(raw) != row["sha256"]:
            sys.exit("Unexpected original bytes: " + row["name"])
        prefix = "per_pixel_" if "Unknown Power Source" in file.name else "per_frame_"
        code = subprocess.check_output([binary, file, prefix])
        repair = recovered / file.name
        if not code or code != subprocess.check_output([binary, repair, prefix]):
            sys.exit("Legacy EEL source differs: " + file.name)
        if "Starover" in file.name and b"yspeed = yspeed - cyyspeed + ydir*yamp" not in code:
            sys.exit("Unexpected Starover equation")
        # The independently generated oracle's single numbered entry bypasses
        # projectM's insertion of newlines between entries in the affected block.
        entries = re.compile(rb"^" + prefix.encode() + rb"\d+=[^\r\n]*(?:\r?\n|$)", re.M)
        oracle = entries.sub(b"", raw) + b"\n" + prefix.encode() + b"1=" + code + b"\n"
        files[file.name] = oracle
        rows.append(dict(name=row["name"], originalSha256=digest(raw), repairedSha256=digest(repair.read_bytes()),
                         block=prefix, equationBytes=len(code), equationSha256=digest(code), oracleSha256=digest(oracle)))
output.mkdir(parents=True, exist_ok=False)
(output / "oracle").mkdir()
for name, data in files.items():
    (output / "oracle" / name).write_bytes(data)
(output / "legacy-equations.json").write_text(json.dumps(dict(revision=revision, rows=rows), indent=2) + "\n")
