/**
 * Procedural Web Audio synthesizer for the optional Doctor Doom storm soundscape.
 * Zero external audio assets and zero autoplay: strictly OFF by default and only
 * activates when the user explicitly clicks the mute/unmute toggle while Doctor Doom is active.
 */

export interface DoomAudioEngine {
  enable: () => boolean;
  disable: () => void;
  isEnabled: () => boolean;
  playThunder: (intensity?: number) => void;
  playArcCrackle: (intensity?: number) => void;
  playClickSpark: () => void;
  setAmbientIntensity: (level: number) => void;
  dispose: () => void;
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number, brown = false): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.032 * white) / 1.032;
      data[i] = Math.max(-1, Math.min(1, last * 3.4));
    } else {
      data[i] = white;
    }
  }
  return buffer;
}

export function createDoomAudioEngine(): DoomAudioEngine {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let ambientGain: GainNode | null = null;
  let ambientOscA: OscillatorNode | null = null;
  let ambientOscB: OscillatorNode | null = null;
  let brownNoiseBuf: AudioBuffer | null = null;
  let whiteNoiseBuf: AudioBuffer | null = null;
  let enabled = false;

  const ensureNodes = (): boolean => {
    if (ctx) return true;
    const AudioCtor = getAudioContextConstructor();
    if (!AudioCtor) return false;
    try {
      ctx = new AudioCtor();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.65;
      masterGain.connect(ctx.destination);

      brownNoiseBuf = createNoiseBuffer(ctx, 4.2, true);
      whiteNoiseBuf = createNoiseBuffer(ctx, 1.0, false);

      // Subtle dark fifth citadel hum (barely perceptible)
      ambientGain = ctx.createGain();
      ambientGain.gain.value = 0;

      const ambFilter = ctx.createBiquadFilter();
      ambFilter.type = 'lowpass';
      ambFilter.frequency.value = 115;

      ambientOscA = ctx.createOscillator();
      ambientOscA.type = 'sawtooth';
      ambientOscA.frequency.value = 41.2; // Low E1

      ambientOscB = ctx.createOscillator();
      ambientOscB.type = 'triangle';
      ambientOscB.frequency.value = 61.74; // Dark fifth B1

      ambientOscA.connect(ambFilter);
      ambientOscB.connect(ambFilter);
      ambFilter.connect(ambientGain);
      ambientGain.connect(masterGain);

      ambientOscA.start();
      ambientOscB.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  };

  const setAmbientIntensity = (level: number) => {
    if (!ctx || !ambientGain || !enabled) return;
    const target = Math.max(0, Math.min(0.055, level * 0.048));
    const now = ctx.currentTime;
    ambientGain.gain.cancelScheduledValues(now);
    ambientGain.gain.setTargetAtTime(target, now, 0.45);
  };

  const enable = (): boolean => {
    if (!ensureNodes() || !ctx) return false;
    enabled = true;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    setAmbientIntensity(0.45);
    return true;
  };

  const disable = () => {
    enabled = false;
    if (ctx && ambientGain) {
      const now = ctx.currentTime;
      ambientGain.gain.cancelScheduledValues(now);
      ambientGain.gain.setTargetAtTime(0, now, 0.18);
    }
  };

  const playThunder = (intensity = 0.75) => {
    if (!enabled || !ctx || !masterGain || !brownNoiseBuf) return;
    if (ctx.state === 'suspended') return;
    const clamped = Math.max(0.15, Math.min(1, intensity));
    const now = ctx.currentTime;

    const rumble = ctx.createBufferSource();
    rumble.buffer = brownNoiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(140 + clamped * 220, now);
    filter.frequency.exponentialRampToValueAtTime(48, now + 3.4);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28 * clamped, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.09 * clamped, now + 0.75);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 3.6);

    rumble.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    rumble.start(now);
    rumble.stop(now + 3.8);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(72, now + 0.02);
    sub.frequency.exponentialRampToValueAtTime(28, now + 1.1);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now + 0.02);
    subGain.gain.linearRampToValueAtTime(0.16 * clamped, now + 0.06);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);

    sub.connect(subGain);
    subGain.connect(masterGain);
    sub.start(now + 0.02);
    sub.stop(now + 1.3);
  };

  const playArcCrackle = (intensity = 0.65) => {
    if (!enabled || !ctx || !masterGain || !whiteNoiseBuf) return;
    if (ctx.state === 'suspended') return;
    const clamped = Math.max(0.1, Math.min(1, intensity));
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600 + Math.random() * 1400, now);
    bp.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09 * clamped, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(masterGain);
    src.start(now);
    src.stop(now + 0.25);
  };

  const playClickSpark = () => {
    if (!enabled || !ctx || !masterGain || !whiteNoiseBuf) return;
    if (ctx.state === 'suspended') return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuf;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3400;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(masterGain);
    src.start(now);
    src.stop(now + 0.05);
  };

  const dispose = () => {
    enabled = false;
    try {
      ambientOscA?.stop();
      ambientOscB?.stop();
      void ctx?.close();
    } catch {
      // Ignore already-closed contexts
    }
    ctx = null;
    masterGain = null;
    ambientGain = null;
    ambientOscA = null;
    ambientOscB = null;
  };

  return {
    enable,
    disable,
    isEnabled: () => enabled,
    playThunder,
    playArcCrackle,
    playClickSpark,
    setAmbientIntensity,
    dispose,
  };
}
