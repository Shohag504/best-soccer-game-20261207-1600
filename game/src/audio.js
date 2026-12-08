// Synthesised sound effects with the Web Audio API. No audio files, no network:
// every sound is built from oscillators and filtered noise at play time.
export function createAudio() {
  let ctx = null;
  let muted = false;

  function context() {
    if (!ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (muted) return;
    const ac = context();
    if (!ac) return;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    osc.connect(g).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur);
  }

  function noise(dur, gain, filterFreq) {
    if (muted) return;
    const ac = context();
    if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const g = ac.createGain();
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    src.connect(filter).connect(g).connect(ac.destination);
    src.start();
  }

  return {
    unlock() {
      context();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    kick(power) {
      tone(140, 0.09, 'sine', 0.25, 60);
      noise(0.06, 0.12 * Math.min(1, power), 900);
    },
    pass() {
      tone(320, 0.07, 'triangle', 0.12, 520);
    },
    bounce() {
      tone(90, 0.05, 'sine', 0.1, 55);
    },
    whistle(long) {
      tone(2350, long ? 0.7 : 0.22, 'square', 0.06);
      tone(2480, long ? 0.7 : 0.22, 'square', 0.04);
    },
    goalCheer() {
      noise(1.6, 0.5, 1200);
      noise(1.2, 0.35, 700);
      tone(523, 0.5, 'triangle', 0.12);
      tone(659, 0.5, 'triangle', 0.12);
      tone(784, 0.8, 'triangle', 0.14);
    },
    click() {
      tone(660, 0.05, 'triangle', 0.08);
    },
  };
}
