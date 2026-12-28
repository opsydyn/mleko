// The preview consumes the same section map as the audio detector. No clock
// here reads or writes the active engine's playback or its detected events.
export function createSceneClock(arrangeSections) {
  const routes = Object.freeze({ start: 'buildup', tool: 'drop', finish: 'breakdown' });
  function trace(input) {
    if (!Array.isArray(input) || !input.length || input.length > 256)
      throw Error('Use 1 to 256 ordered events.');
    let last = -1;
    return Object.freeze(
      Array.from(input, (e, i) => {
        if (!e || !Number.isFinite(e.at) || e.at <= last || e.at > 65536 || (!i && e.at !== 0))
          throw Error('Start at beat 0 and increase the beat for each event.');
        if (
          typeof e.agent !== 'string' ||
          !e.agent.trim() ||
          e.agent.length > 64 ||
          /[\x00-\x1F]/.test(e.agent)
        )
          throw Error('Each event needs a short agent name.');
        if (typeof e.event !== 'string' || !Object.hasOwn(routes, e.event))
          throw Error('Choose start, tool or finish for each event.');
        last = e.at;
        return Object.freeze({
          at: e.at,
          agent: e.agent.trim(),
          event: e.event,
          section: routes[e.event],
        });
      })
    );
  }
  function schedule(timeline, bpm, input) {
    if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300) throw Error('Use 30 to 300 BPM.');
    const events = typeof input === 'string' ? [{ at: 0, section: input }] : trace(input);
    const seconds = 60 / bpm;
    const blocks = events.map((e, i) => {
      const reaction = timeline?.reactions?.[e.section];
      if (!reaction) throw Error('Missing ' + e.section + ' choreography.');
      const end = events[i + 1]?.at ?? e.at + reaction.length;
      const duration = Math.min(end - e.at, reaction.length);
      return { ...e, end, duration, beats: reaction.length };
    });
    const length = blocks.at(-1).end;
    const track = arrangeSections(timeline, {
      tempo: bpm,
      duration: length * seconds,
      events: blocks.map((b) => ({
        kind: b.section,
        confidence: 1,
        bpm,
        time: b.at * seconds,
        end: (b.at + b.duration) * seconds,
      })),
    });
    function sample(at) {
      const beat = Math.min(length, Math.max(0, at));
      const block = blocks.findLast((b) => b.at <= beat);
      const local = Math.min(1, (beat - block.at) / block.duration) * block.beats;
      return { beat, time: beat * seconds, local, block, track };
    }
    return { blocks, length, sample };
  }
  const example = trace([
    { at: 0, event: 'start', agent: 'Scout' },
    { at: 5, event: 'tool', agent: 'Builder' },
    { at: 17, event: 'finish', agent: 'Reviewer' },
  ]);
  return { example, routes, schedule, trace };
}
