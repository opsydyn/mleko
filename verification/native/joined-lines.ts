// MilkDrop 2 joins a block's numbered equation lines with nothing between them, so a name split
// across two lines is one name. Widmo reads them the same way. projectM joins the lines with a
// newline and rejects such a preset. This returns a copy with each split name whole on its
// first line, which projectM reads as MilkDrop reads the original, or undefined when no line
// splits a name.
export function joinedLines(source: string) {
  const lines = source.split(/(\r\n?|\n)/);
  const numbered =
    /^(\s*(per_frame_init_|per_frame_|per_pixel_|(?:wave|shape)_[0-3]_(?:init|per_point|per_frame)_?)(\d{1,4})\s*=\s*)(.*?)\s*$/i;
  const blocks = new Map<string, Map<number, number>>();
  lines.forEach((line, at) => {
    const entry = numbered.exec(line);
    if (!entry) return;
    const block = entry[2]!.toLowerCase().replace(/_$/, "");
    const orders = blocks.get(block) ?? new Map<number, number>();
    blocks.set(block, orders);
    if (!orders.has(Number(entry[3]))) orders.set(Number(entry[3]), at);
  });
  let joined = false;
  for (const orders of blocks.values()) {
    let earlier: number | undefined;
    for (let order = 1; orders.has(order); order++) {
      const at = orders.get(order)!;
      const [, head, , , value] = numbered.exec(lines[at]!)!;
      const code = value!.replace(/\/\/.*$/, "");
      if (!code) continue;
      const name = /^[\w.]+/.exec(code)?.[0];
      if (earlier !== undefined && name) {
        const [, before, , , held] = numbered.exec(lines[earlier]!)!;
        const start = held!.replace(/\/\/.*$/, "");
        if (/[\w.]$/.test(start)) {
          lines[earlier] = before! + start + name;
          lines[at] = head! + value!.slice(name.length);
          joined = true;
          if (code.length === name.length) continue;
        }
      }
      earlier = at;
    }
  }
  return joined ? lines.join("") : undefined;
}
