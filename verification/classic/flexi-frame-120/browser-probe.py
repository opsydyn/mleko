"""Apply in the disposable Widmo checkout after the Acid Angel peak browser patch."""
from pathlib import Path

p = Path("packages/webgpu/src/graph-session.ts")
s = p.read_text()
marker = '          if (tracing && warp) capture("feedback",history[previous]!.texture);'
assert s.count(marker) == 1
p.write_text(s.replace(marker, marker + '''
          if (tracing && warp) {
            for (const key of auxiliaryTargets(stage)) capture("prior"+key.slice(-1),scratch.get(key)!.texture);
          }'''))

p = Path("apps/playground/browser/peak.spec.ts")
s = p.read_text().replace('["feedback","warp","overlay","blur1","blur2","blur3"]', '["feedback","prior1","prior3","warp","overlay","blur1"]')
i = s.index("for (const frame"); j = s.index("  test(", i)
s = s[:i] + '''const modes: Record<string,string[]> = {
  none: [], feedback: ["feedback"], priorBlurs: ["prior1","prior3"],
  warpInputs: ["feedback","prior1","prior3"], warp: ["warp"],
  overlay: ["overlay"], blur1: ["blur1"], compositeInputs: ["overlay","blur1"]
};
for (const frame of [120]) for (const [reset, replacements] of Object.entries(modes)) {
''' + s[j:]
i=s.index('      if((reset');j=s.index(' {',i)
s=s[:i]+'      if(replacements.includes(stage))'+s[j:]
p.write_text(s)

p=Path("verification/native/peak-stages.ts")
s=p.read_text().replace("  blur2: [80, 52],", "  prior1: [160, 100],").replace("  blur3: [32, 28],", "  prior3: [32, 28],")
s=s.replace("frame-(47|48)-(none|feedback|warp|overlay|blurs|all|blur[123])$", "frame-(120)-(none|feedback|priorBlurs|warpInputs|warp|overlay|blur1|compositeInputs)$")
s=s.replace('if (!results.length)', 'if (results.length !== 8)')
p.write_text(s)
