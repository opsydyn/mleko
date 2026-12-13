export type Equation = (time: number, bass: number) => number;
const numeric = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i;
export function literal(value: string) {
  const match = numeric.exec(value.replace(/^[+-]/, ""));
  const n = Number(value);
  if (!match || match[0] !== value.replace(/^[+-]/, "") || !Number.isFinite(n))
    throw new Error("expected a finite number");
  return n;
}
// Interpret only this grammar. Imported source never reaches the JS or WGSL compiler.
export function equation(source: string): Equation {
  let index = 0,
    count = 0;
  function token(): string {
    while (/\s/.test(source.charAt(index)) && index < source.length) index++;
    if (index === source.length) return "";
    if (++count > 128) throw new Error("expression exceeds 128 tokens");
    const rest = source.slice(index);
    const item = numeric.exec(rest)?.[0] ?? /^[a-z_][a-z_0-9]*/i.exec(rest)?.[0] ?? rest[0]!;
    index += item.length;
    return item.toLowerCase();
  }
  let current = token();
  function take() {
    const t = current;
    current = token();
    return t;
  }
  function group() {
    if (take() !== "(") throw new Error("expected '(' in expression");
    const val = sum();
    if (take() !== ")") throw new Error("expected ')' in expression");
    return val;
  }
  function atom(): Equation {
    if (current === "(") return group();
    const t = take();
    if (t === "-") {
      const child = atom();
      return (time, bass) => -child(time, bass);
    }
    if (t === "+") return atom();
    if (t === "time") return (time) => time;
    if (t === "bass_att") return (_, bass) => bass;
    if (t === "sin" || t === "cos" || t === "abs") {
      const child = group();
      return (time, bass) => Math[t](child(time, bass));
    }
    if (!numeric.test(t)) throw new Error("unsupported expression symbol " + t);
    const v = literal(t);
    return () => v;
  }
  function product(): Equation {
    let value = atom();
    while (current === "*" || current === "/") {
      const op = take(),
        left = value,
        right = atom();
      value = (t, b) => {
        const a = left(t, b),
          c = right(t, b);
        return op === "*" ? a * c : c === 0 ? 0 : a / c;
      };
    }
    return value;
  }
  function sum(): Equation {
    let value = product();
    while (current === "+" || current === "-") {
      const op = take(),
        left = value,
        right = product();
      value = (t, b) => (op === "+" ? left(t, b) + right(t, b) : left(t, b) - right(t, b));
    }
    return value;
  }
  const result = sum();
  if (current !== "") throw new Error("unexpected expression token " + current);
  return result;
}
