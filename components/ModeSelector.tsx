"use client";
/**
 * ModeSelector — floating bottom glassmorphic control panel
 *
 * Contains:
 *  - 5 visual mode buttons (Constellation, Ribbon, Lightning, Particle, Portal)
 *  - Calm / Chaos preset toggles
 *  - Record button (MediaRecorder → MP4)
 *  - Hue colour picker
 *  - FPS counter (dev only)
 */

import React, { useCallback, useRef, useState } from "react";
import type { VisualMode, EnergyPreset } from "@/hooks/useThreeScene";

const MODES: {
  label: string;
  icon : string;
  desc : string;
  id   : VisualMode;
}[] = [
  { id: 0, label: "Const.",    icon: "✦", desc: "Constellation" },
  { id: 1, label: "Ribbon",    icon: "〰", desc: "Ribbon Trail"  },
  { id: 2, label: "Lightning", icon: "⚡", desc: "Lightning"     },
  { id: 3, label: "Particle",  icon: "✺", desc: "Particles"     },
  { id: 4, label: "Portal",    icon: "◎", desc: "Portal"        },
];

interface Props {
  mode      : VisualMode;
  preset    : EnergyPreset;
  energyHue : number;
  fps       : number;
  onMode    : (m: VisualMode) => void;
  onPreset  : (p: EnergyPreset) => void;
  onHue     : (h: number) => void;
  canvasRef : React.RefObject<HTMLCanvasElement | null>;
}

export default function ModeSelector({
  mode,
  preset,
  energyHue,
  fps,
  onMode,
  onPreset,
  onHue,
  canvasRef,
}: Props) {
  const [recording, setRecording]   = useState(false);
  const [recCountdown, setCountdown] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef   = useRef<Blob[]>([]);
  const isDev       = process.env.NODE_ENV === "development";

  // ── Record 10s clip ───────────────────────────────────────────────────────
  const handleRecord = useCallback(async () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      const stream   = canvas.captureStream(60);
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";

      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const url  = URL.createObjectURL(blob);
        const a    = document.createElement("a");
        a.href     = url;
        a.download = `energy-hands-${Date.now()}.webm`;
        a.click();
        URL.revokeObjectURL(url);
        setRecording(false);
        setCountdown(0);
      };

      recorder.start(100);
      recorderRef.current = recorder;
      setRecording(true);

      // Auto-stop after 10 s
      let t = 10;
      setCountdown(t);
      const tick = setInterval(() => {
        t--;
        setCountdown(t);
        if (t <= 0) {
          clearInterval(tick);
          recorder.stop();
        }
      }, 1000);
    } catch (err) {
      console.error("Recording failed:", err);
    }
  }, [recording, canvasRef]);

  return (
    <div
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-3"
      style={{ width: "min(96vw, 640px)" }}
    >
      {/* ── Mode buttons ──────────────────────────────────────────────── */}
      <div
        className="glass flex items-center gap-1 px-3 py-2 rounded-2xl w-full justify-center"
        style={{ boxShadow: "0 0 40px rgba(155,48,255,0.15)" }}
      >
        {MODES.map((m) => (
          <button
            key={m.id}
            id={`mode-btn-${m.id}`}
            className={`mode-btn ${mode === m.id ? "active" : ""}`}
            onClick={() => onMode(m.id)}
            title={m.desc}
          >
            <span style={{ fontSize: 20 }}>{m.icon}</span>
            <span>{m.label}</span>
          </button>
        ))}
      </div>

      {/* ── Controls row ────────────────────────────────────────────────── */}
      <div className="glass flex items-center justify-between gap-2 px-4 py-2.5 rounded-2xl w-full">
        {/* Calm / Chaos */}
        <div className="flex items-center gap-2">
          <button
            id="btn-calm"
            className={`toggle-btn ${preset === "calm" ? "on" : ""}`}
            onClick={() => onPreset(preset === "calm" ? "normal" : "calm")}
          >
            {preset === "calm" ? "✦ CALM" : "CALM"}
          </button>
          <button
            id="btn-chaos"
            className={`toggle-btn ${preset === "chaos" ? "on" : ""}`}
            style={
              preset === "chaos"
                ? { borderColor: "rgba(255,45,120,0.5)", color: "#ff2d78", background: "rgba(255,45,120,0.08)" }
                : {}
            }
            onClick={() => onPreset(preset === "chaos" ? "normal" : "chaos")}
          >
            {preset === "chaos" ? "⚡ CHAOS" : "CHAOS"}
          </button>
        </div>

        {/* Hue picker */}
        <div className="flex items-center gap-2">
          <span
            className="text-xs"
            style={{ color: "rgba(255,255,255,0.4)", fontFamily: "'JetBrains Mono', monospace" }}
          >
            HUE
          </span>
          <input
            id="hue-picker"
            type="range"
            min={0}
            max={359}
            value={energyHue}
            onChange={(e) => onHue(Number(e.target.value))}
            style={{
              width     : 80,
              accentColor: `hsl(${energyHue}, 100%, 60%)`,
              cursor    : "pointer",
            }}
          />
        </div>

        {/* Record */}
        <button
          id="btn-record"
          className={`toggle-btn ${recording ? "record-btn-active" : ""}`}
          style={{
            borderColor: recording ? "rgba(255,45,120,0.7)" : undefined,
            color      : recording ? "#ff2d78" : undefined,
          }}
          onClick={handleRecord}
          title="Record 10s clip"
        >
          {recording ? `⏹ ${recCountdown}s` : "⏺ REC"}
        </button>

        {/* FPS (dev only) */}
        {isDev && (
          <span
            id="fps-counter"
            className="text-xs tabular-nums"
            style={{
              color     : fps > 50 ? "#00ffe0" : fps > 30 ? "#ffe000" : "#ff2d78",
              fontFamily: "'JetBrains Mono', monospace",
              minWidth  : 44,
              textAlign : "right",
            }}
          >
            {fps} fps
          </span>
        )}
      </div>
    </div>
  );
}
