// The UI provides one complete, validated order per launch. Both the
// worklet and the offline sound check use this adapter.
export function bindGrid(api) {
  const order = new Uint8Array(api.memory.buffer, api.order_ptr(), 16)
  function cell(slot, i, s) {
    return api.pattern_cell(slot, i, s.kind === 'tie' ? -1 : s.kind === 'rest' ? 0 : s.pitch,
      s.accent, s.slide, s.gate)
  }
  function pattern(slot, cells) {
    for (let i = 0; i < 16; i++) if (!cell(slot, i, cells[i])) return false
    return true
  }
  function launch(ids, cells) {
    if (ids.length > order.length) return false
    if (cells) {
      const slot = ids[0] ?? 0
      api.begin_copy(slot)
      if (!pattern(slot, cells)) return false
    }
    if (!ids.length) return !!api.preview()
    order.set(ids)
    return !!api.launch(ids.length)
  }
  function enter(bar, scratch, slots, ids) {
    if (!api.edit_bar(bar) || !pattern(0, scratch)) return false
    for (let i = 0; i < slots.length; i++) {
      if (slots[i] && !pattern(i + 1, slots[i].cells)) return false
    }
    return !ids.length || launch(ids)
  }
  return { cell, launch, enter }
}
