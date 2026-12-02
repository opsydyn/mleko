// This silent, parallel branch observes the same samples as the playback or capture graph.
class PulseTap extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      if (Math.abs(channel[i]) <= 0.025) continue;
      const time = (currentFrame + i) / sampleRate;
      if (this.last === undefined || time - this.last > 0.26) this.port.postMessage(time);
      this.last = time;
    }
    return true;
  }
}
registerProcessor("widmo-measure-pulse", PulseTap);
