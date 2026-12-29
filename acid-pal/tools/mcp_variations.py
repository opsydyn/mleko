"""Replay the three authored Pressure Evolution proposals via the Python MCP SDK."""
import argparse
import asyncio
import json
from pathlib import Path
import subprocess

from jsonschema import Draft202012Validator
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

ROOT = Path(__file__).resolve().parents[1]
BINARY = ROOT / "target/release/acid-pal"
SCORE = ROOT / "compositions/ap-001/pressure-evolution.json"

# Recipes chosen from the actual note onsets and repeated pattern order.
# The client supplies musical intent. Only the Rust tools edit or render scores.
TAKES = {
    "glide": (
        (339, 0, 0, 75, 50), (303, 0, 0, 50, 0),
        "Link D to F and C to D. The shorter downbeat leaves space for the slides.",
        "Hear D slide up to F, then back through the octave. The last bar joins two low Ds without a retrigger.",
    ),
    "lift": (
        (3993, 25, 11, 25, 0), (313, 50, 20, 0, 0),
        "Lift step 7 an octave and slide into it. Accent C before the held D.",
        "Step 7 climbs two octaves and falls straight back. The final C now slides down to the low D.",
    ),
    "punch": (
        (473, 0, 33, 25, 60), (524, 50, 20, 50, 0),
        "Add accents on 4, 8 and 12 against short low notes. Slide into the held D.",
        "Accents on 4, 8 and 12 push the phrase forward. Listen for a sharp octave drop in the final bar.",
    ),
}


def vary(recipe):
    return dict(kind="vary", **dict(zip(("seed", "octave", "accent", "slide", "gate"), recipe, strict=True)))


async def create(project):
    project = project.resolve()
    project.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([BINARY, "branch", project, "init", SCORE], check=True)
    params = StdioServerParameters(command=str(BINARY), args=["mcp", "serve", str(project), "--actor", "codex"])
    async with stdio_client(params) as (read, write), ClientSession(read, write) as client:
        init = await client.initialize()
        print(init.serverInfo.name, init.protocolVersion, flush=True)
        tools = (await client.list_tools()).tools
        validators = {}
        for tool in tools:
            Draft202012Validator.check_schema(tool.inputSchema)
            validators[tool.name] = Draft202012Validator(tool.inputSchema)

        async def call(name, /, **arguments):
            validators[name].validate(arguments)
            result = await client.call_tool(name, arguments)
            if result.isError:
                raise RuntimeError(result.content[0].text)
            assert json.loads(result.content[0].text) == result.structuredContent
            return result.structuredContent

        main = await call("studio.inspect")
        instrument = await call("instrument.inspect")
        assert main["revision"] == 0 and main["bpm"] == 144 and instrument["voice"] == "evolution"
        for pattern, bars in [(18, [29, 30, 33]), (19, [36])]:
            part = await call("pattern.read", branch="main", pattern=pattern)
            assert part["bars"] == bars
        proposals = []
        for name, (first, last, phrase, note) in TAKES.items():
            head = await call("composition.fork", name=name, expected=0, operation_id=name+"-fork")
            for index, recipe, reason in [(18, first, phrase), (19, last, note)]:
                head = await call("pattern.transform", branch=name, pattern=index, expected=head["revision"],
                                  operation_id=f"{name}-{index}", note=reason, change=vary(recipe))
            diff = await call("composition.diff", branch=name)
            assert not diff["conflict"] and diff["agent"]["note"] == note
            assert [c["bars"] for c in diff["changes"]] == [[29, 30, 33], [36]]
            print(name, [(c["pattern"], [s["step"] for s in c["steps"]]) for c in diff["changes"]], flush=True)
            proposals.append(dict(branch=name, revision=head["revision"]))

        for choice in [dict(branch="main", revision=0), *proposals]:
            audition = dict(branch=choice["branch"], expected=choice["revision"], main_revision=0)
            stats = await call("audio.render", **audition)
            assert stats["frames"] == 2880000 and 0 < stats["peak"] < 1
            if choice["branch"] == "main":
                analysis = await call("audio.analyse", **audition)
                assert analysis.get("file") is None
                assert all(analysis[key] == stats[key] for key in ("peak", "rms", "rate", "frames"))
            print(stats["file"], "peak", round(stats["peak"], 5), "rms", round(stats["rms"], 5), flush=True)

        packet = await call("composition.submit", proposals=proposals, expected=0)
        assert packet["status"] == "awaiting_human_review"
        final = await call("studio.inspect")
        assert final["operations"] == 9 and final["revision"] == 0
        print(packet["file"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path, help="New project directory")
    asyncio.run(create(parser.parse_args().project))
