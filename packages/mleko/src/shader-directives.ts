// The supported preprocessor subset has literal branches and one-token object macros.
export function shaderDirectives(source: string) {
  if (!source.includes("#")) return source;
  const aliases = new Map<string, string>();
  const branches: { parent: boolean; condition: boolean; sawElse: boolean }[] = [];
  let active = true;
  const output: string[] = [];
  for (const line of source.split("\n")) {
    const text = line.trim();
    if (!text.startsWith("#")) {
      if (active)
        output.push(line.replace(/\b[A-Za-z_]\w*\b/g, (word) => aliases.get(word) ?? word));
      continue;
    }
    const condition = /^#\s*if\s+([01])$/.exec(text);
    if (condition) {
      branches.push({ parent: active, condition: condition[1] === "1", sawElse: false });
      active = active && condition[1] === "1";
      continue;
    }
    const branch = branches.at(-1);
    if (branch && /^#\s*else$/.test(text) && !branch.sawElse) {
      branch.sawElse = true;
      active = branch.parent && !branch.condition;
      continue;
    }
    if (branch && /^#\s*endif$/.test(text)) {
      branches.pop();
      active = branch.parent;
      continue;
    }
    const alias = /^#\s*define\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)$/.exec(text);
    if (!alias) throw new Error("Unsupported shader preprocessor directive");
    if (active) {
      const [, name, target] = alias;
      // Only direct aliases to shader functions and sampler names enter the translator.
      if (aliases.has(name!) || !/^(?:GetPixel|GetMain|GetBlur[123]|sampler_\w+)$/.test(target!))
        throw new Error("Unsupported shader preprocessor alias");
      aliases.set(name!, target!);
    }
  }
  if (branches.length) throw new Error("Unterminated shader conditional");
  return output.join("\n");
}
