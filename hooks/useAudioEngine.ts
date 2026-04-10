"use client";
/**
 * useAudioEngine
 * ──────────────────────────────────────────────────────────────────────
 * Web Audio API reactive ambient synthesiser.
 * Builds a layered drone from:
 *   - 3 oscillators (sub bass, mid, high shimmer) with LFO modulation
 *   - Pink noise generator for atmosphere
 *   - Dynamic gain tied to combined hand velocity
 *
 * Usage:
 *   const { startAudio, stopAudio, setHandSpeed } = useAudioEngine();
 */

import { useRef, useCallback } from "react";

const BASE_FREQ  = 55;   // A1 — sub bass root
const SHIMMER    = 220;  // A3 — high shimmer
const MID_RATIO  = 3;    // 5th above root
const NOISE_GAIN = 0.018;

export function useAudioEngine() {
  const ctxRef      = useRef<AudioContext | null>(null);
  const masterRef   = useRef<GainNode | null>(null);
  const speedGainRef = useRef<GainNode | null>(null);
  const started     = useRef(false);

  // ── Pink Noise buffer (static) ───────────────────────────────────────────
  const createNoiseBuffer = (ctx: AudioContext) => {
    const bufferSize = ctx.sampleRate * 2;
    const buffer     = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data       = buffer.getChannelData(0);
    // Paul Kellet's pink noise approximation
    let b0=0, b1=0, b2=0, b3=0, b4=0, b5=0, b6=0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0+b1+b2+b3+b4+b5+b6 + white*0.5362) / 7;
      b6 = white * 0.115926;
    }
    return buffer;
  };

  // ── Start audio ──────────────────────────────────────────────────────────
  const startAudio = useCallback(async () => {
    if (started.current) return;
    started.current = true;

    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    await ctx.resume();
    ctxRef.current = ctx;

    // Master gain (low so it feels ambient)
    const master = ctx.createGain();
    master.gain.setValueAtTime(0, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.22, ctx.currentTime + 2);
    master.connect(ctx.destination);
    masterRef.current = master;

    // Speed-reactive gain layer (0 → 1 based on hand velocity)
    const speedGain = ctx.createGain();
    speedGain.gain.setValueAtTime(0.4, ctx.currentTime);
    speedGain.connect(master);
    speedGainRef.current = speedGain;

    // Soft compressor to avoid clipping
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value     = 4;
    compressor.connect(speedGain);

    // Helper: make a detuned oscillator pair (chorus-like)
    const makeOsc = (freq: number, type: OscillatorType, gain: number, detune = 0) => {
      const osc = ctx.createOscillator();
      const g   = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value    = detune;
      g.gain.setValueAtTime(gain, ctx.currentTime);
      osc.connect(g);
      g.connect(compressor);
      osc.start();
      return { osc, g };
    };

    // Sub bass
    makeOsc(BASE_FREQ,            "sine",     0.55);
    makeOsc(BASE_FREQ * 1.003,    "sine",     0.30, 3);   // slight chorus

    // Mid pad (triangle, mellow)
    makeOsc(BASE_FREQ * MID_RATIO, "triangle", 0.18);

    // High shimmer (sawtooth, very low gain)
    const { osc: shim } = makeOsc(SHIMMER,    "sawtooth", 0.06);

    // Lowpass to tame the shimmer
    const lpf = ctx.createBiquadFilter();
    lpf.type  = "lowpass";
    lpf.frequency.value = 800;
    lpf.Q.value = 1;
    shim.connect(lpf);
    lpf.connect(compressor);

    // LFO modulates the bass frequency (slow wobble)
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.type = "sine";
    lfo.frequency.value = 0.07;   // 0.07 Hz — very slow
    lfoG.gain.value     = 1.2;    // ±1.2 Hz pitch wobble
    lfo.connect(lfoG);
    // lfoG.connect(shim.frequency); // not wired by default, optional

    // Pink noise — constant background atmosphere
    const noiseBuffer = createNoiseBuffer(ctx);
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop   = true;
    const noiseGain    = ctx.createGain();
    noiseGain.gain.value = NOISE_GAIN;
    noiseSource.connect(noiseGain);
    noiseGain.connect(compressor);
    noiseSource.start();

    lfo.start();
  }, []);

  // ── Stop audio ───────────────────────────────────────────────────────────
  const stopAudio = useCallback(() => {
    ctxRef.current?.close();
    started.current = false;
  }, []);

  // ── Set hand speed (0-1) ─────────────────────────────────────────────────
  const setHandSpeed = useCallback((speed: number) => {
    if (!speedGainRef.current || !ctxRef.current) return;
    // Map speed → gain modifier.  At speed=0 → 0.3, at speed=1 → 1.0
    const targetGain = 0.3 + speed * 0.7;
    speedGainRef.current.gain.linearRampToValueAtTime(
      targetGain,
      ctxRef.current.currentTime + 0.08
    );
  }, []);

  return { startAudio, stopAudio, setHandSpeed };
}
