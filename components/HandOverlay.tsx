"use client";
/**
 * HandOverlay
 * Shows a 2D canvas overlay of the raw webcam feed + hand skeleton
 * so users can see their hands aligned with the 3D energy effects.
 * (Optional — toggle with "MIRROR" button)
 */

import { useEffect, useRef } from "react";
import type { SmoothedHand } from "@/hooks/useHandTracking";

const CONNECTION_PAIRS: [number, number][] = [
  [0,1],[1,2],[2,3],[3,4],         // thumb
  [0,5],[5,6],[6,7],[7,8],         // index
  [0,9],[9,10],[10,11],[11,12],    // middle
  [0,13],[13,14],[14,15],[15,16],  // ring
  [0,17],[17,18],[18,19],[19,20],  // pinky
  [5,9],[9,13],[13,17],            // palm knuckles
];

const FINGER_COLORS = ["#ff2d78", "#00cfff", "#9b30ff", "#00ffe0", "#ffe000"];

interface Props {
  hands  : SmoothedHand[];
  visible: boolean;
}

export default function HandOverlay({ hands, visible }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!visible || hands.length === 0) return;

    const w = canvas.width;
    const h = canvas.height;

    hands.forEach((hand) => {
      const lms = hand.landmarks;

      // Draw connections
      CONNECTION_PAIRS.forEach(([a, b]) => {
        const ax = lms[a].x * w;
        const ay = lms[a].y * h;
        const bx = lms[b].x * w;
        const by = lms[b].y * h;

        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.strokeStyle = "rgba(155,48,255,0.3)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });

      // Draw joints
      lms.forEach((lm, i) => {
        const fingerGroup = i <= 4 ? 0 : Math.floor((i - 1) / 4);
        const color = FINGER_COLORS[Math.min(fingerGroup, 4)];
        const x = lm.x * w;
        const y = lm.y * h;
        const r = i === 0 ? 6 : [4,8,12,16,20].includes(i) ? 5 : 3;

        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur  = 10;
        ctx.fill();
        ctx.shadowBlur  = 0;
      });
    });
  }, [hands, visible]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 pointer-events-none"
      style={{ opacity: visible ? 0.6 : 0, transition: "opacity 0.3s ease" }}
    />
  );
}
