// Compile immutable expression closures over a preset-local numeric register bank.
export type Registers = Record<string, number>;
export const registers = (): Registers => Object.create(null);
type Read = (state: Registers) => number;
const unary = {
  sin: Math.sin,
  cos: Math.cos,
  abs: Math.abs,
  sqrt: Math.sqrt,
  floor: Math.floor,
  int: Math.trunc,
  exp: Math.exp,
  log: Math.log,
  tan: Math.tan,
};
const binary = {
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  atan2: Math.atan2,
  above: (a: number, b: number) => Number(a > b),
  below: (a: number, b: number) => Number(a < b),
  equal: (a: number, b: number) => Number(Math.abs(a - b) < 0.00001),
};
export function compileEquations(source: string) {
  const statements = source
    .replace(/\/\/[^\n]*/g, "")
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean);
  if (statements.length > 256) throw new Error("Equation block exceeds 256 assignments");
  const assignments = statements.map((statement) => {
    const match = /^([a-z_][a-z_0-9]*)\s*=\s*(.+)$/is.exec(statement.toLowerCase());
    if (!match) throw new Error("Expected an assignment in " + statement.slice(0, 80));
    const tokens =
      match[2]!.match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z_][a-z_0-9]*|[^\s]/g) ?? [];
    if (tokens.length > 256) throw new Error("Equation exceeds 256 tokens");
    let at = 0;
    const take = (t: string) => {
      if (tokens[at++] !== t) throw new Error("Expected " + t + " in " + statement.slice(0, 80));
    };
    function atom(): Read {
      const token = tokens[at++];
      if (!token) throw new Error("Incomplete equation");
      if (token === "-") {
        const read = atom();
        return (s) => -read(s);
      }
      if (token === "+") return atom();
      if (token === "(") {
        const read = sum();
        take(")");
        return read;
      }
      if (/^[.\d]/.test(token) && Number.isFinite(Number(token))) {
        const n = Number(token);
        return () => n;
      }
      if (!/^[a-z_]\w*$/.test(token)) throw new Error("Unexpected equation token " + token);
      if (tokens[at] !== "(") return (s) => s[token] ?? 0;
      take("(");
      const a = sum();
      if (Object.hasOwn(unary, token)) {
        take(")");
        const f = unary[token as keyof typeof unary];
        return (s) => f(a(s));
      }
      take(",");
      const b = sum();
      if (token === "if") {
        take(",");
        const c = sum();
        take(")");
        return (s) => (Math.abs(a(s)) > 0.00001 ? b(s) : c(s));
      }
      take(")");
      if (!Object.hasOwn(binary, token)) throw new Error("Unsupported equation function " + token);
      const f = binary[token as keyof typeof binary];
      return (s) => f(a(s), b(s));
    }
    function product(): Read {
      let read = atom();
      while (tokens[at] === "*" || tokens[at] === "/") {
        const op = tokens[at++],
          a = read,
          b = atom();
        read =
          op === "*"
            ? (s) => a(s) * b(s)
            : (s) => {
                const v = b(s);
                return v === 0 ? 0 : a(s) / v;
              };
      }
      return read;
    }
    function sum(): Read {
      let read = product();
      while (tokens[at] === "+" || tokens[at] === "-") {
        const op = tokens[at++],
          a = read,
          b = product();
        read = op === "+" ? (s) => a(s) + b(s) : (s) => a(s) - b(s);
      }
      return read;
    }
    const read = sum();
    if (at !== tokens.length) throw new Error("Unexpected equation token " + tokens[at]);
    const name = match[1]!;
    return (s: Registers) => {
      const n = read(s);
      s[name] = Number.isFinite(n) ? n : 0;
    };
  });
  return (s: Registers) => {
    for (const assign of assignments) assign(s);
  };
}
