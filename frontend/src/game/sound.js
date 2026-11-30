const IDLE_RPM = 850;
// Overall engine pitch for every vehicle (1.0 = original). Lower = deeper.
const ENGINE_PITCH_SCALE = 0.88;
const GEAR_SHIFT_MPH = [12, 22, 40];

// LS firing order 1-8-7-2-6-5-4-3: odd cylinders on the left bank, even on the right.
// The cross-plane crank fires each bank unevenly, which gives the V8 its burble.
const FIRING_BANKS = ['L', 'R', 'L', 'R', 'R', 'L', 'R', 'L'];
// Per-cylinder combustion strength; uneven like a big cam at low RPM
const CYLINDER_STRENGTH = [1.0, 0.92, 0.84, 1.0, 0.9, 0.97, 0.8, 0.95];

// One engine cycle (720° of crank) of exhaust pressure, turned into a PeriodicWave
function buildV8CycleWave(ctx, harmonics = 128) {
  const N = 2048;
  const slot = N / 8; // 90° of crank between firings
  const cycle = new Float32Array(N);
  for (let i = 0; i < 8; i++) {
    const isRight = FIRING_BANKS[i] === 'R';
    const amp = (isRight ? 0.72 : 1.0) * CYLINDER_STRENGTH[i];
    const start = i * slot + (isRight ? 20 : 0); // Longer pipe run on the far bank
    for (let k = 0; k < 220; k++) {
      // Sharp pressure pulse followed by a softer rarefaction
      const p = (k / 28) * Math.exp(1 - k / 28);
      const r = k > 60 ? ((k - 60) / 50) * Math.exp(1 - (k - 60) / 50) : 0;
      cycle[(start + k) % N] += amp * (p - 0.35 * r);
    }
  }

  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  for (let h = 1; h <= harmonics; h++) {
    let re = 0;
    let im = 0;
    for (let n = 0; n < N; n++) {
      const angle = (2 * Math.PI * h * n) / N;
      re += cycle[n] * Math.cos(angle);
      im += cycle[n] * Math.sin(angle);
    }
    real[h] = (2 / N) * re;
    imag[h] = (2 / N) * im;
  }
  return ctx.createPeriodicWave(real, imag);
}

function buildSoftClipCurve(k) {
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return curve;
}

class SoundManager {
  constructor() {
    this.ctx = null;
    this.isMuted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.evOsc = null;
    this.evGain = null;
    this.tireNoise = null;
    this.tireGain = null;
    this.isInitialized = false;
    this.engineType = 'v8_cammed';
    this.hornType = 'standard';
  }

  setVehicleAudio(engineType = 'v8_cammed', hornType = 'standard') {
    this.engineType = engineType || 'v8_cammed';
    this.hornType = hornType || 'standard';
  }

  init() {
    if (this.isInitialized) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master gain
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.3, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);

      // Procedural cammed LS V8: one oscillator period = one engine cycle (720° of crank),
      // shaped as 8 uneven exhaust pulses in LS firing order. Frequency = RPM / 120.
      const now = this.ctx.currentTime;
      this.rpm = IDLE_RPM;
      this.lopePhase = 0;
      this.lastEngineUpdate = now;

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.setPeriodicWave(buildV8CycleWave(this.ctx));
      this.engineOsc.frequency.setValueAtTime(IDLE_RPM / 120, now);

      // Drive into a soft clipper for exhaust grit; more drive under throttle
      this.engineDrive = this.ctx.createGain();
      this.engineDrive.gain.setValueAtTime(1.0, now);
      this.engineShaper = this.ctx.createWaveShaper();
      this.engineShaper.curve = buildSoftClipCurve(2.5);
      this.engineShaper.oversample = '2x';

      // Chest-thump low end
      this.engineThump = this.ctx.createBiquadFilter();
      this.engineThump.type = 'peaking';
      this.engineThump.frequency.setValueAtTime(65, now);
      this.engineThump.Q.setValueAtTime(0.9, now);
      this.engineThump.gain.setValueAtTime(12, now);

      // Exhaust tone; opens up as throttle engages
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.setValueAtTime(220, now);
      this.engineFilter.Q.setValueAtTime(0.9, now);

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.setValueAtTime(0.09, now);

      // Second exhaust bank, a hair out of tune with the first, so the two drift in and out
      // of phase instead of repeating one identical waveform forever
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.setPeriodicWave(buildV8CycleWave(this.ctx));
      this.engineOsc2.frequency.setValueAtTime((IDLE_RPM / 120) * 1.006, now);
      this.engineOsc2Gain = this.ctx.createGain();
      this.engineOsc2Gain.gain.setValueAtTime(0.55, now);
      this.engineOsc2.connect(this.engineOsc2Gain);
      this.engineOsc2Gain.connect(this.engineDrive);

      // Combustion flutter: tiny random level changes from firing to firing
      this.engineFlutter = this.ctx.createGain();
      this.engineFlutter.gain.setValueAtTime(1, now);

      this.engineOsc.connect(this.engineDrive);
      this.engineDrive.connect(this.engineShaper);
      this.engineShaper.connect(this.engineThump);
      this.engineThump.connect(this.engineFilter);
      this.engineFilter.connect(this.engineFlutter);
      this.engineFlutter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      // Exhaust rasp: band-passed noise, amplitude-modulated by the same pulse train
      const noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const noiseData = noiseBuffer.getChannelData(0);
      for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1;
      this.raspNoise = this.ctx.createBufferSource();
      this.raspNoise.buffer = noiseBuffer;
      this.raspNoise.loop = true;
      this.raspFilter = this.ctx.createBiquadFilter();
      this.raspFilter.type = 'bandpass';
      this.raspFilter.frequency.setValueAtTime(420, now);
      this.raspFilter.Q.setValueAtTime(0.8, now);
      this.raspGain = this.ctx.createGain();
      this.raspGain.gain.setValueAtTime(0, now);
      this.raspDepth = this.ctx.createGain();
      this.raspDepth.gain.setValueAtTime(0.025, now);

      this.raspNoise.connect(this.raspFilter);
      this.raspFilter.connect(this.raspGain);
      this.raspGain.connect(this.engineFilter);
      this.engineOsc.connect(this.raspDepth);
      this.raspDepth.connect(this.raspGain.gain);

      // Tire / road rumble that grows with speed (also under EVs and the golf cart)
      this.roadNoise = this.ctx.createBufferSource();
      this.roadNoise.buffer = noiseBuffer;
      this.roadNoise.loop = true;
      this.roadNoise.playbackRate.setValueAtTime(0.73, now); // offset from the rasp loop
      this.roadFilter = this.ctx.createBiquadFilter();
      this.roadFilter.type = 'lowpass';
      this.roadFilter.frequency.setValueAtTime(380, now);
      this.roadGain = this.ctx.createGain();
      this.roadGain.gain.setValueAtTime(0, now);
      this.roadNoise.connect(this.roadFilter);
      this.roadFilter.connect(this.roadGain);
      this.roadGain.connect(this.masterGain);

      this.engineOsc.start();
      this.engineOsc2.start();
      this.raspNoise.start();
      this.roadNoise.start();

      // Secondary electric/hybrid/flux motor whine oscillator
      this.evOsc = this.ctx.createOscillator();
      this.evOsc.type = 'sine';
      this.evOsc.frequency.setValueAtTime(180, now);
      this.evGain = this.ctx.createGain();
      this.evGain.gain.setValueAtTime(0, now);
      this.evOsc.connect(this.evGain);
      this.evGain.connect(this.masterGain);
      this.evOsc.start();

      this.isInitialized = true;
    } catch (e) {
      console.warn('AudioContext init failed:', e);
    }
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : 0.3, this.ctx.currentTime);
    }
    return this.isMuted;
  }

  updateEngine(speedMph, throttle, isBraking) {
    if (!this.isInitialized || this.isMuted || !this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    const dt = Math.min(0.1, Math.max(0, now - this.lastEngineUpdate));
    this.lastEngineUpdate = now;

    const absSpeed = Math.abs(speedMph);
    const load = Math.abs(throttle);

    // Simple automatic gearbox: RPM climbs through each gear, then drops on the shift
    let gearStart = 0;
    let gearEnd = GEAR_SHIFT_MPH[GEAR_SHIFT_MPH.length - 1];
    for (const shiftMph of GEAR_SHIFT_MPH) {
      gearEnd = shiftMph;
      if (absSpeed < shiftMph) break;
      gearStart = shiftMph;
    }
    const gearFrac = Math.min(1, (absSpeed - gearStart) / (gearEnd - gearStart));
    const speedRpm = absSpeed < 0.5 ? IDLE_RPM : 950 + gearFrac * 2500;
    // Throttle flares the revs, much more so when the tires aren't moving yet
    const targetRpm = Math.max(IDLE_RPM, speedRpm) + load * (absSpeed < 1 ? 900 : 450);
    const rate = targetRpm > this.rpm ? 6 : 3;
    this.rpm += (targetRpm - this.rpm) * (1 - Math.exp(-dt * rate));

    // Cam lope & per-vehicle engine character
    const et = this.engineType || 'v8_cammed';
    const isCammed = et === 'v8_cammed';
    const isMuscle = et === 'v8_muscle';
    const isHybrid = et === 'hybrid';
    const isGolf = et === 'golf_cart';
    const isBus = et === 'diesel_bus';
    const isFlux = et === 'synth_flux';

    const lopeStrength = isCammed ? 1.0 : (isMuscle ? 0.35 : 0.0);
    const lopeAmt = lopeStrength * Math.min(1, Math.max(0, 1 - (this.rpm - 900) / 900)) * (1 - load * 0.8);
    this.lopePhase = (this.lopePhase + dt * (this.rpm / 120) / 4) % 1000;
    const phase = 2 * Math.PI * this.lopePhase;
    const wobble = 0.6 * Math.sin(phase) + 0.4 * Math.sin(2.03 * phase + 1.3);
    const stumble = Math.pow(Math.max(0, Math.sin(phase + 0.5)), 6);
    // Real engines never hold perfectly steady: a slow wander in the revs plus quick
    // firing-to-firing jitter (smoothed random walks, so it never loops)
    this.rpmDrift = (this.rpmDrift || 0) * Math.exp(-dt * 0.8) + (Math.random() - 0.5) * dt * 36;
    this.rpmJitter = (this.rpmJitter || 0) * Math.exp(-dt * 12) + (Math.random() - 0.5) * dt * 120;
    const variation = this.rpm * (0.012 * this.rpmDrift + 0.006 * this.rpmJitter);
    const rpmOut = this.rpm + lopeAmt * 70 * wobble + variation;

    let pitchMult = 1.0;
    let baseFilter = 220;
    let driveBase = 1.0;
    let raspBase = 0.025;
    let iceMix = 1.0;
    let evMix = 0.0;
    let evFreq = 180 + absSpeed * 18;

    if (isHybrid) {
      // 2021 Corolla Hybrid: pure whisper-quiet EV crawl below ~7.5 mph, smooth I4 crossover above
      const gasBlend = Math.min(1, Math.max(0, (absSpeed - 6.5) / 5.5 + load * 0.35));
      iceMix = gasBlend * 0.55;
      evMix = (1 - gasBlend * 0.7) * (absSpeed > 0.3 ? 0.045 : 0.008);
      evFreq = 210 + absSpeed * 22;
      pitchMult = 1.45;
      baseFilter = 310;
      driveBase = 0.55;
      raspBase = 0.008;
    } else if (isGolf) {
      iceMix = 0.0;
      evMix = absSpeed > 0.2 ? (0.04 + Math.min(0.05, absSpeed * 0.003)) : 0.004;
      evFreq = 260 + absSpeed * 28;
    } else if (isFlux) {
      iceMix = 0.35;
      evMix = 0.045 + load * 0.03;
      evFreq = 140 + absSpeed * 24 + load * 80;
      pitchMult = 1.25;
      baseFilter = 420;
      driveBase = 0.7;
      raspBase = 0.01;
    } else if (isBus) {
      pitchMult = 0.62;
      baseFilter = 155;
      driveBase = 1.3;
      raspBase = 0.04;
    } else if (et === 'i4_sport' || et === 'i4_zippy') {
      pitchMult = 1.5;
      baseFilter = 340;
      driveBase = 0.72;
      raspBase = 0.012;
    } else if (et === 'i4_beater') {
      pitchMult = 1.42;
      baseFilter = 390;
      driveBase = 0.9;
      raspBase = 0.032;
    } else if (et === 'v6_suv') {
      pitchMult = 1.15;
      baseFilter = 250;
      driveBase = 0.8;
      raspBase = 0.015;
    }

    pitchMult *= ENGINE_PITCH_SCALE;
    this.engineOsc.frequency.setTargetAtTime((rpmOut / 120) * pitchMult, now, 0.03);
    // Other bank: detune wanders a little too, so the phasing between them keeps changing
    const detune = 1.004 + 0.004 * Math.sin(now * 0.37) + 0.002 * this.rpmDrift;
    this.engineOsc2.frequency.setTargetAtTime((rpmOut / 120) * pitchMult * detune, now, 0.05);
    this.engineFlutter.gain.setTargetAtTime(1 + (Math.random() - 0.5) * (0.18 + load * 0.12), now, 0.015);
    this.roadGain.gain.setTargetAtTime(Math.min(0.06, absSpeed * 0.0028), now, 0.2);
    this.roadFilter.frequency.setTargetAtTime(260 + absSpeed * 9, now, 0.2);
    this.engineDrive.gain.setTargetAtTime(driveBase + load * 0.75, now, 0.06);
    this.raspDepth.gain.setTargetAtTime(raspBase + load * 0.045, now, 0.06);

    // Everything that shapes the tone follows the revs, so the pitch you hear on small
    // speakers (which can't play the ~30-90 Hz firing note itself) still rises and falls.
    const firingHz = (rpmOut / 30) * pitchMult; // 4 firings per oscillator cycle
    const filterFreq = baseFilter + load * 360 + (this.rpm - IDLE_RPM) * 0.3;
    this.engineFilter.frequency.setTargetAtTime(filterFreq, now, 0.06);
    this.engineThump.frequency.setTargetAtTime(Math.max(45, firingHz), now, 0.05);
    this.raspFilter.frequency.setTargetAtTime(firingHz * 6 + 150, now, 0.06);

    const rpmGain = Math.min(this.rpm, 4000) / 4000;
    const targetGain = iceMix * (0.09 + load * 0.1 + rpmGain * 0.05) * (1 - lopeAmt * 0.4 * stumble);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.03);

    if (this.evOsc && this.evGain) {
      this.evOsc.type = isFlux ? 'triangle' : 'sine';
      this.evOsc.frequency.setTargetAtTime(evFreq, now, 0.04);
      this.evGain.gain.setTargetAtTime(evMix, now, 0.05);
    }
  }

  stopEngine() {
    if (!this.isInitialized || !this.ctx || !this.engineGain) return;
    try {
      this.engineGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.engineGain.gain.setValueAtTime(0, this.ctx.currentTime);
      if (this.roadGain) {
        this.roadGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.roadGain.gain.setValueAtTime(0, this.ctx.currentTime);
      }
      if (this.evGain) {
        this.evGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.evGain.gain.setValueAtTime(0, this.ctx.currentTime);
      }
    } catch {
      // ignore
    }
  }

  playHorn(overrideType = null) {
    if (!this.isInitialized) this.init();
    if (!this.ctx || this.isMuted) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const now = this.ctx.currentTime;
    const hType = overrideType || this.hornType || 'standard';

    const playTone = (type, f1, f2, start, dur, vol = 0.2) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f1, start);
      if (f2 !== f1) osc.frequency.linearRampToValueAtTime(f2, start + dur);
      gain.gain.setValueAtTime(vol, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + dur);
    };

    if (hType === 'truck_air' || hType === 'bus_air') {
      const fLow = hType === 'bus_air' ? 145 : 185;
      const fHigh = hType === 'bus_air' ? 185 : 233;
      playTone('sawtooth', fLow, fLow * 0.98, now, 0.55, 0.22);
      playTone('sawtooth', fHigh, fHigh * 0.98, now, 0.55, 0.22);
    } else if (hType === 'siren') {
      playTone('sawtooth', 680, 1280, now, 0.22, 0.2);
      playTone('sawtooth', 680, 1280, now + 0.24, 0.22, 0.2);
    } else if (hType === 'chime') {
      playTone('sine', 1046.5, 1046.5, now, 0.16, 0.22);
      playTone('sine', 1318.5, 1318.5, now + 0.14, 0.22, 0.22);
    } else if (hType === 'musical') {
      const notes = [392, 523.25, 659.25, 783.99, 659.25, 783.99];
      notes.forEach((f, idx) => playTone('triangle', f, f, now + idx * 0.09, 0.11, 0.2));
    } else if (hType === 'meep') {
      playTone('square', 640, 640, now, 0.1, 0.15);
      playTone('square', 640, 640, now + 0.14, 0.1, 0.15);
    } else if (hType === 'flux') {
      playTone('sawtooth', 220, 1760, now, 0.32, 0.18);
      playTone('sine', 880, 110, now + 0.08, 0.35, 0.16);
    } else if (hType === 'lion_roar') {
      playTone('sawtooth', 165, 72, now, 0.65, 0.28);
      playTone('triangle', 120, 55, now + 0.05, 0.6, 0.24);
    } else {
      playTone('sawtooth', 420, 420, now, 0.35, 0.18);
      playTone('sawtooth', 350, 350, now, 0.35, 0.18);
    }
  }

  playStrikeBuzzer() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.linearRampToValueAtTime(90, now + 0.3);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.linearRampToValueAtTime(0.01, now + 0.3);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.3);
  }

  playChime() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now); // A5
    osc.frequency.setValueAtTime(1174.66, now + 0.1); // D6

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.35);
  }

  playVictoryFanfare() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const noteTime = now + (i * 0.12);

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, noteTime);

      gain.gain.setValueAtTime(0.25, noteTime);
      gain.gain.exponentialRampToValueAtTime(0.001, noteTime + 0.4);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(noteTime);
      osc.stop(noteTime + 0.4);
    });
  }

  playTireScreech() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(850 + Math.random() * 200, now);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.2);
  }

  playCurbThud() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.16);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.16);
  }

  playTreeRustle() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(180, now);
    osc1.frequency.exponentialRampToValueAtTime(45, now + 0.25);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(90, now);
    osc2.frequency.exponentialRampToValueAtTime(30, now + 0.25);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.25);
    osc2.stop(now + 0.25);
  }

  makeNoiseBuffer(seconds, brown = false) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      } else {
        data[i] = white;
      }
    }
    return buf;
  }

  // Steady rainfall bed: looped noise through a band-pass, faded in
  startRain() {
    if (!this.ctx || this.rainSource) return;
    const now = this.ctx.currentTime;
    this.rainSource = this.ctx.createBufferSource();
    this.rainSource.buffer = this.makeNoiseBuffer(3);
    this.rainSource.loop = true;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(900, now);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(6500, now);
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.setValueAtTime(0, now);
    this.rainGain.gain.linearRampToValueAtTime(0.12, now + 1.5);
    this.rainSource.connect(hp);
    hp.connect(lp);
    lp.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    this.rainSource.start(now);
  }

  stopRain() {
    if (!this.ctx || !this.rainSource) return;
    const now = this.ctx.currentTime;
    const src = this.rainSource;
    this.rainGain.gain.cancelScheduledValues(now);
    this.rainGain.gain.setTargetAtTime(0, now, 0.25);
    src.stop(now + 1.2);
    this.rainSource = null;
    this.rainGain = null;
  }

  // Rolling thunder: low-passed brown noise with a sharp crack and a long decay
  playThunder() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime + 0.25 + Math.random() * 0.6; // sound lags the flash
    const src = this.ctx.createBufferSource();
    src.buffer = this.makeNoiseBuffer(4.5, true);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 3.5);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.9, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.35, now + 0.6);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 4.3);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 4.5);
  }
}

export const sounds = new SoundManager();
