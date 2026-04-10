"use client";
/**
 * Energy Hands Studio — Main Page (Silent Edition)
 * ──────────────────────────────────────────────────────────────────────
 * Wires together:
 *  - useHandTracking  (MediaPipe WebGL hand detection)
 *  - useThreeScene    (Three.js rendering engine)
 *  - LoadingScreen    (animated loading UI)
 *  - ModeSelector     (bottom glassmorphic control bar)
 *  - Instructions     (fade-out gesture tips)
 *  - HandOverlay      (optional 2D skeleton overlay)
 *
 * NOTE: This app is completely silent — no Web Audio API.
 */

import { useCallback, useRef, useState, useEffect } from "react";
import { useHandTracking } from "@/hooks/useHandTracking";
import { useThreeScene, type VisualMode, type EnergyPreset } from "@/hooks/useThreeScene";
import LoadingScreen   from "@/components/LoadingScreen";
import ModeSelector    from "@/components/ModeSelector";
import Instructions    from "@/components/Instructions";
import HandOverlay     from "@/components/HandOverlay";

export default function Home() {
  // ── State ─────────────────────────────────────────────────────────────────
  const [mode,         setMode]        = useState<VisualMode>(0);
  const [preset,       setPreset]      = useState<EnergyPreset>("normal");
  const [energyHue,    setEnergyHue]   = useState(0);
  const [fps,          setFps]         = useState(0);
  const [showSkeleton, setShowSkeleton] = useState(false);

  // ── Refs ──────────────────────────────────────────────────────────────────
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // ── Hand tracking ─────────────────────────────────────────────────────────
  const { hands, isReady, error } = useHandTracking();

  // ── Three.js scene ────────────────────────────────────────────────────────
  useThreeScene({ hands, mode, preset, energyHue, canvasRef, onFps: setFps });

  // ── Fullscreen toggle ─────────────────────────────────────────────────────
  const handleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      switch (e.key) {
        case "1": setMode(0); break;
        case "2": setMode(1); break;
        case "3": setMode(2); break;
        case "4": setMode(3); break;
        case "5": setMode(4); break;
        case "c": setPreset((p) => p === "calm"  ? "normal" : "calm");  break;
        case "x": setPreset((p) => p === "chaos" ? "normal" : "chaos"); break;
        case "f": handleFullscreen(); break;
        case "s": setShowSkeleton((v) => !v); break;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleFullscreen]);

  const MODE_NAMES: Record<VisualMode, string> = {
    0: "Constellation",
    1: "Ribbon Trail",
    2: "Lightning",
    3: "Particles",
    4: "Portal",
  };

  return (
    <main
      className="relative w-screen h-screen overflow-hidden select-none"
      style={{ background: "#050507", cursor: "crosshair" }}
    >
      {/* ── Three.js WebGL Canvas ───────────────────────────────────────── */}
      <canvas
        ref={canvasRef}
        id="energy-canvas"
        className="absolute inset-0 w-full h-full"
        style={{ display: "block" }}
      />

      {/* ── 2D Hand skeleton overlay ────────────────────────────────────── */}
      <HandOverlay hands={hands} visible={showSkeleton} />

      {/* ── Loading screen ──────────────────────────────────────────────── */}
      <LoadingScreen isReady={isReady} error={error} />

      {/* ── Instructions (fade after 5s) ─────────────────────────────────── */}
      <Instructions isReady={isReady} />

      {/* ── Top-right HUD ────────────────────────────────────────────────── */}
      {isReady && (
        <div className="fixed top-4 right-4 z-30 flex flex-col items-end gap-2">
          {/* Mode label */}
          <div
            className="glass px-3 py-1.5 rounded-lg"
            style={{ fontFamily: "'Orbitron', sans-serif", fontSize: 11 }}
          >
            <span style={{ color: "rgba(255,255,255,0.35)" }}>MODE </span>
            <span style={{ color: "#9b30ff", textShadow: "0 0 8px #9b30ff" }}>
              {MODE_NAMES[mode].toUpperCase()}
            </span>
          </div>

          {/* Hand count badge */}
          <div
            className="glass px-3 py-1.5 rounded-lg flex items-center gap-2"
            style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11 }}
          >
            <span
              className="inline-block w-2 h-2 rounded-full"
              style={{
                background: hands.length > 0 ? "#00ffe0" : "rgba(255,255,255,0.2)",
                boxShadow : hands.length > 0 ? "0 0 6px #00ffe0"  : "none",
              }}
            />
            <span style={{ color: "rgba(255,255,255,0.6)" }}>
              {hands.length === 0 ? "No hands" : hands.length === 1 ? "1 hand" : "2 hands"}
            </span>
          </div>

          {/* Skeleton toggle */}
          <button
            id="btn-skeleton"
            className={`toggle-btn text-xs ${showSkeleton ? "on" : ""}`}
            onClick={() => setShowSkeleton((v) => !v)}
            title="Toggle 2D overlay (S)"
          >
            {showSkeleton ? "◈ OVERLAY" : "◻ OVERLAY"}
          </button>

          {/* Fullscreen */}
          <button
            id="btn-fullscreen"
            className="toggle-btn text-xs"
            onClick={handleFullscreen}
            title="Toggle fullscreen (F)"
          >
            ⛶ FULLSCREEN
          </button>
        </div>
      )}

      {/* ── Top-left title ───────────────────────────────────────────────── */}
      {isReady && (
        <div className="fixed top-4 left-4 z-30">
          <h1
            style={{
              fontFamily   : "'Orbitron', sans-serif",
              fontSize     : 14,
              fontWeight   : 900,
              letterSpacing: "0.15em",
              background   : "linear-gradient(90deg, #9b30ff, #00cfff, #ff2d78)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor : "transparent",
              backgroundClip: "text",
            }}
          >
            ENERGY HANDS STUDIO
          </h1>
          <p
            className="text-xs mt-0.5"
            style={{
              color     : "rgba(255,255,255,0.25)",
              fontFamily: "'JetBrains Mono', monospace",
              letterSpacing: "0.1em",
            }}
          >
            MAGIC ENERGY MODE
          </p>
        </div>
      )}

      {/* ── Keyboard shortcuts chip (bottom-left) ─────────────────────────── */}
      {isReady && (
        <div
          className="fixed bottom-28 left-4 z-30"
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize  : 10,
            color     : "rgba(255,255,255,0.18)",
            lineHeight: "1.9",
          }}
        >
          {["1-5 modes", "C calm", "X chaos", "S overlay", "F fullscreen"].map((k) => (
            <div key={k}>{k}</div>
          ))}
        </div>
      )}

      {/* ── Bottom mode selector ─────────────────────────────────────────── */}
      {isReady && (
        <ModeSelector
          mode={mode}
          preset={preset}
          energyHue={energyHue}
          fps={fps}
          onMode={setMode}
          onPreset={setPreset}
          onHue={setEnergyHue}
          canvasRef={canvasRef}
        />
      )}

      {/* ── Ambient CSS grid (pure style) ───────────────────────────────── */}
      <div
        aria-hidden
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `
            linear-gradient(rgba(155,48,255,0.03) 1px, transparent 1px),
            linear-gradient(90deg, rgba(155,48,255,0.03) 1px, transparent 1px)
          `,
          backgroundSize: "48px 48px",
          zIndex: 0,
        }}
      />
    </main>
  );
}
