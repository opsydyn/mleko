// Accept top-level counted loops with literal scalar controls and an unconditional unit step.
// Record the loop header and its final increment for the statement translator.
export function boundedLoops(statements: readonly string[]) {
  const headers = new Map<number, string>();
  const increments = new Map<number, string>();
  const locals = new Set<string>();
  const constants = new Map<string, number>();
  let depth = 0;
  for (const [index, raw] of statements.entries()) {
    const s = raw.trim();
    const loop = /^while\s*\(\s*(\w+)\s*(<=|>=)\s*(\w+)\s*\)\s*\{$/.exec(s);
    if (loop) {
      const counter = loop[1]!,
        op = loop[2]!,
        bound = loop[3]!,
        ascending = op === "<=";
      const begin = constants.get(counter),
        end = /^\d+$/.test(bound) ? Number(bound) : constants.get(bound);
      if (
        depth ||
        counter === bound ||
        begin === undefined ||
        end === undefined ||
        end > 65535 ||
        (ascending ? end - begin : begin - end) >= 32
      )
        throw new Error("Unsupported shader loop bounds");
      let next = index + 1;
      // Inner blocks are outside this restricted grammar.
      while (next < statements.length && !/[{}]/.test(statements[next]!)) next++;
      let last = next - 1;
      while (last > index && !statements[last]!.trim()) last--;
      if (
        statements[next]?.trim() !== "}" ||
        statements[last]!.replace(/\s/g, "") !== counter + (ascending ? "++" : "--")
      )
        throw new Error("Expected unconditional shader loop increment");
      for (const line of statements.slice(index + 1, last)) {
        const write = /^(?:(?:float\w*|int)\s+)?(\w+)\s*(?:\.|\+\+|--|[+*/-]?=)/.exec(line.trim());
        if (write && (write[1] === counter || write[1] === bound))
          throw new Error("Shader loop controls must stay fixed");
      }
      const limit = /^\d+$/.test(bound) ? bound : "m_" + bound;
      headers.set(index, "while (f32(m_" + counter + ") " + op + " f32(" + limit + ")) {");
      increments.set(last, "m_" + counter + (ascending ? " += 1;" : " -= 1;"));
      constants.delete(counter);
    }
    const local = /^(?:int|float)\s+([A-Za-z_]\w*)\b/.exec(s);
    if (local) {
      constants.delete(local[1]!);
      if (depth === 0) locals.add(local[1]!);
    }
    const declaration = /^(?:(?:int|float)\s+)?([A-Za-z_]\w*)\s*=\s*(\w+)$/.exec(s);
    const write = /^(\w+)\s*(?:\.|\+\+|--|[+*/-]?=)/.exec(s);
    const rhs = declaration?.[2];
    const literal =
      rhs === undefined ? undefined : /^\d+$/.test(rhs) ? Number(rhs) : constants.get(rhs);
    if (write) constants.delete(write[1]!);
    if (
      depth === 0 &&
      declaration &&
      locals.has(declaration[1]!) &&
      literal !== undefined &&
      literal <= 65535
    )
      constants.set(declaration[1]!, literal);
    if (s.endsWith("{")) depth++;
    if (s === "}") depth--;
  }
  return { headers, increments };
}
