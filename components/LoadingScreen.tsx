"use client";
/**
 * LoadingScreen
 * Shows a hypnotic cyber loading animation while MediaPipe initialises.
 * Fades out automatically once `isReady` is true.
 */

import { useEffect, useState } from "react";

const STEPS = [
  "Loading vision runtime…",
  "Fetching hand model…",
  "Initialising energy pipeline…",
  "Calibrating spell sensors…",
  "Awakening your magic energy…",
  "Ready to cast.",
];

interface Props {
  isReady: boolean;
  error  : string | null;
}

export default function LoadingScreen({ isReady, error }: Props) {
  const [stepIdx,  setStepIdx]  = useState(0);
  const [progress, setProgress] = useState(0);
  const [fading,   setFading]   = useState(false);
  const [hidden,   setHidden]   = useState(false);

  useEffect(() => {
    if (isReady) {
      setProgress(100);
      setStepIdx(STEPS.length - 1);
      const t1 = setTimeout(() => setFading(true),  400);
      const t2 = setTimeout(() => setHidden(true),  1200);
      return () => { clearTimeout(t1); clearTimeout(t2); };
    }
    // Simulate progress
    const interval = setInterval(() => {
      setProgress((p) => {
        const next = Math.min(p + Math.random() * 12, 90);
        setStepIdx(Math.floor((next / 90) * (STEPS.length - 2)));
        return next;
      });
    }, 600);
    return () => clearInterval(interval);
  }, [isReady]);

  if (hidden) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center"
      style={{
        background: "radial-gradient(ellipse at center, #0f0820 0%, #050507 70%)",
        transition: "opacity 0.8s ease",
        opacity   : fading ? 0 : 1,
        pointerEvents: fading ? "none" : "auto",
      }}
    >
      {/* Scan-line overlay */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(155,48,255,0.03) 2px, rgba(155,48,255,0.03) 4px)",
        }}
      />

      {/* Rotating energy rings */}
      <div className="relative mb-10" style={{ width: 160, height: 160 }}>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="absolute inset-0 rounded-full border"
            style={{
              borderColor : i === 0 ? "rgba(155,48,255,0.7)"
                          : i === 1 ? "rgba(0,207,255,0.5)"
                          : "rgba(255,45,120,0.35)",
              animation   : `spin ${3 + i * 1.5}s linear infinite ${i % 2 === 1 ? "reverse" : ""}`,
              transform   : `scale(${1 - i * 0.15})`,
              boxShadow   : `0 0 ${12 + i * 8}px ${
                i === 0 ? "rgba(155,48,255,0.6)"
                : i === 1 ? "rgba(0,207,255,0.4)"
                : "rgba(255,45,120,0.3)"
              }`,
            }}
          />
        ))}
        {/* Centre dot */}
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            width    : 20,
            height   : 20,
            background: "radial-gradient(circle, #fff 0%, #9b30ff 60%, transparent 100%)",
            animation: "energy-pulse 1.5s ease-in-out infinite",
            boxShadow: "0 0 20px #9b30ff, 0 0 40px rgba(155,48,255,0.5)",
          }}
        />
      </div>

      {/* Title */}
      <h1
        className="mb-2 text-3xl font-black tracking-widest uppercase"
        style={{
          fontFamily: "'Orbitron', sans-serif",
          background: "linear-gradient(90deg, #9b30ff, #00cfff, #ff2d78, #ffcc00)",
          WebkitBackgroundClip: "text",
          WebkitTextFillColor : "transparent",
          backgroundClip: "text",
          animation: "energy-pulse 2s ease-in-out infinite",
        }}
      >
        Energy Hands Studio
      </h1>
      <p
        className="mb-8 text-xs tracking-[0.3em] uppercase"
        style={{ color: "rgba(255,255,255,0.35)", fontFamily: "'JetBrains Mono', monospace" }}
      >
        Awakening your magic energy…
      </p>

      {/* Error state */}
      {error && (
        <div
          className="mb-4 px-6 py-3 rounded-lg text-sm text-center max-w-sm"
          style={{
            background: "rgba(255,45,120,0.1)",
            border    : "1px solid rgba(255,45,120,0.4)",
            color     : "#ff2d78",
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          ⚠ {error}
          <br />
          <span className="text-xs opacity-70">Check camera permissions and reload.</span>
        </div>
      )}

      {/* Progress bar */}
      {!error && (
        <>
          <div
            className="mb-3 w-64 h-1 rounded-full overflow-hidden"
            style={{ background: "rgba(255,255,255,0.08)" }}
          >
            <div
              className="h-full rounded-full"
              style={{
                width     : `${progress}%`,
                background: "linear-gradient(90deg, #9b30ff, #00cfff)",
                boxShadow : "0 0 10px #9b30ff",
                transition: "width 0.5s ease",
              }}
            />
          </div>
          <p
            className="text-xs"
            style={{
              color     : "rgba(255,255,255,0.5)",
              fontFamily: "'JetBrains Mono', monospace",
              minHeight : "1em",
            }}
          >
            {STEPS[Math.min(stepIdx, STEPS.length - 1)]}
          </p>
        </>
      )}
    </div>
  );
}
