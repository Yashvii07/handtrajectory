"use client";
/**
 * Instructions
 * Fades out after 5 seconds of being mounted.
 * Shows gesture tips for new users.
 */

import { useEffect, useState } from "react";

const TIPS = [
  { icon: "🤌", text: "Pinch thumb + index → energy burst" },
  { icon: "👋", text: "Fast flick → particle explosion" },
  { icon: "⭕", text: "Draw a circle → spawn portal" },
  { icon: "🤲", text: "Two hands detected → Lightning mode sparks" },
];

interface Props {
  isReady: boolean;
}

export default function Instructions({ isReady }: Props) {
  const [visible, setVisible] = useState(false);
  const [faded,   setFaded]   = useState(false);

  useEffect(() => {
    if (!isReady) return;
    setVisible(true);
    const t1 = setTimeout(() => setFaded(true),   5000);
    return () => clearTimeout(t1);
  }, [isReady]);

  if (!visible) return null;

  return (
    <div
      className="fixed top-6 left-1/2 -translate-x-1/2 z-30 pointer-events-none"
      style={{
        transition: "opacity 1s ease",
        opacity   : faded ? 0 : 1,
      }}
    >
      <div className="glass-strong rounded-2xl px-6 py-4">
        <p
          className="text-center text-xs mb-3 tracking-widest uppercase"
          style={{ color: "rgba(255,255,255,0.4)", fontFamily: "'Orbitron', sans-serif" }}
        >
          Hold both hands in view
        </p>
        <div className="flex flex-col gap-2">
          {TIPS.map((tip, i) => (
            <div key={i} className="flex items-center gap-3">
              <span style={{ fontSize: 16 }}>{tip.icon}</span>
              <span
                className="text-xs"
                style={{
                  color     : "rgba(255,255,255,0.65)",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {tip.text}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
