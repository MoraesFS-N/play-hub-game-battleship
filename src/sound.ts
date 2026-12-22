// Synthesized locally. No downloads, microphones or autoplay.
let audio: AudioContext | undefined;
let noise: AudioBuffer;
let wind: GainNode;
let enabled = false;

function spatial(volume: GainNode, pan: number) {
  const ctx = audio!;
  if (!ctx.createStereoPanner || !pan) return volume.connect(ctx.destination);
  const stereo = ctx.createStereoPanner();
  stereo.pan.value = pan;
  volume.connect(stereo).connect(ctx.destination);
}
function hiss(frequency: number, level: number, seconds = 0, delay = 0, pan = 0) {
  const ctx = audio!;
  const source = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    volume = ctx.createGain();
  source.buffer = noise;
  source.loop = true;
  filter.type = 'lowpass';
  filter.frequency.value = frequency;
  volume.gain.value = level;
  source.connect(filter).connect(volume);
  spatial(volume, pan);
  const at = ctx.currentTime + delay;
  source.start(at, Math.random());
  if (seconds) {
    volume.gain.setValueAtTime(level, at);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    source.stop(at + seconds);
  }
  return volume;
}
function ring(hz: number, end: number, level: number, seconds: number, delay: number, pan = 0) {
  const ctx = audio!,
    at = ctx.currentTime + delay;
  const tone = ctx.createOscillator(),
    volume = ctx.createGain();
  tone.frequency.setValueAtTime(hz, at);
  tone.frequency.exponentialRampToValueAtTime(end, at + seconds);
  volume.gain.setValueAtTime(level, at);
  volume.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  tone.connect(volume);
  spatial(volume, pan);
  tone.start(at);
  tone.stop(at + seconds);
}
export function weatherSound() {
  if (audio && wind)
    wind.gain.setTargetAtTime(document.body.dataset.scene === 'storm' ? 0.21 : 0.065, audio.currentTime, 0.5);
}
function sync() {
  if (audio) void (enabled && !document.hidden ? audio.resume() : audio.suspend());
}
export function soundControl() {
  const button = document.createElement('button');
  button.className = 'sound';
  const update = () => {
    button.textContent = enabled ? 'Som ligado' : 'Som desligado';
    button.setAttribute('aria-pressed', String(enabled));
  };
  update();
  button.disabled = !window.AudioContext;
  button.onclick = () => {
    if (!audio) {
      audio = new AudioContext();
      noise = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
      const channel = noise.getChannelData(0);
      for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
      wind = hiss(420, 0.06);
      const sea = hiss(1350, 0.045);
      const lfo = audio.createOscillator(),
        depth = audio.createGain();
      lfo.frequency.value = 0.19;
      depth.gain.value = 0.033;
      lfo.connect(depth).connect(sea.gain);
      lfo.start();
      document.addEventListener('visibilitychange', sync);
      weatherSound();
    }
    enabled = !enabled;
    sync();
    update();
  };
  return button;
}
export function fireSound(
  water: boolean,
  sunk: boolean,
  launch: number,
  delay: number,
  origin: number,
  target: number,
) {
  if (!enabled || !audio || document.hidden) return;
  hiss(950, 0.55, 0.26, launch, origin);
  ring(125, 34, 0.22, 0.34, launch, origin);
  if (water) {
    hiss(4300, 0.28, 0.66, delay, target);
    hiss(1200, 0.16, 0.52, delay + 0.13, target * 0.8);
    ring(320, 96, 0.07, 0.28, delay, target);
    return;
  }
  hiss(1750, 0.67, sunk ? 1.3 : 0.72, delay, target);
  ring(95, 23, 0.32, 1, delay, target);
  for (const hz of [423, 733, 1120]) ring(hz, hz * 0.97, 0.035, 0.58, delay + 0.03, target);
  if (sunk) hiss(660, 0.33, 1.4, delay + 0.42, target);
}
