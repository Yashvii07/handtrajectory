"use client";
/**
 * useHandTracking
 * ──────────────────────────────────────────────────────────────────────
 * Initialises MediaPipe Tasks-Vision HandLandmarker, runs it in
 * VIDEO mode at 60 fps, applies lerp smoothing on every landmark,
 * and exposes:
 *   - hands      : smoothed landmark arrays (up to 2)
 *   - velocity   : per-hand scalar speed
 *   - isReady    : true when WASM is loaded and webcam is streaming
 *   - error      : any initialisation error string
 *
 * All landmark coordinates are NORMALISED [0-1] (as MediaPipe returns).
 * Call `stopCamera()` on unmount to release the MediaStream.
 */

import { useEffect, useRef, useState, useCallback } from "react";
import {
  HandLandmarker,
  FilesetResolver,
  type HandLandmarkerResult,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";

// ── Types ────────────────────────────────────────────────────────────────────
export interface SmoothedHand {
  /** 21 smoothed landmarks */
  landmarks: NormalizedLandmark[];
  /** Scalar velocity (sum of delta distances per frame) */
  velocity: number;
  /** Normalised centroid of the palm */
  palmCenter: { x: number; y: number; z: number };
  /** Handedness label */
  label: "Left" | "Right";
}

export interface HandTrackingState {
  hands: SmoothedHand[];
  isReady: boolean;
  error: string | null;
  videoEl: HTMLVideoElement | null;
}

// ── Constants ────────────────────────────────────────────────────────────────
const LERP_FACTOR = 0.35;           // smoothing strength (0=no movement, 1=no smoothing)
const WASM_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task";

// Palm landmark indices used to compute a centroid
const PALM_INDICES = [0, 1, 5, 9, 13, 17];

// ─────────────────────────────────────────────────────────────────────────────

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function lerpLandmark(
  prev: NormalizedLandmark,
  next: NormalizedLandmark,
  t: number
): NormalizedLandmark {
  return {
    x: lerp(prev.x, next.x, t),
    y: lerp(prev.y, next.y, t),
    z: lerp(prev.z, next.z, t),
    visibility: next.visibility,
  };
}

function palmCenter(lms: NormalizedLandmark[]) {
  let x = 0, y = 0, z = 0;
  for (const i of PALM_INDICES) {
    x += lms[i].x; y += lms[i].y; z += lms[i].z;
  }
  const n = PALM_INDICES.length;
  return { x: x / n, y: y / n, z: z / n };
}

function calcVelocity(
  prev: NormalizedLandmark[],
  next: NormalizedLandmark[]
): number {
  let total = 0;
  for (let i = 0; i < prev.length; i++) {
    const dx = next[i].x - prev[i].x;
    const dy = next[i].y - prev[i].y;
    total += Math.sqrt(dx * dx + dy * dy);
  }
  return total / prev.length; // normalised average delta
}

// ─────────────────────────────────────────────────────────────────────────────

export function useHandTracking(): HandTrackingState & {
  stopCamera: () => void;
} {
  const [hands, setHands]     = useState<SmoothedHand[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [error, setError]     = useState<string | null>(null);

  const landmarkerRef   = useRef<HandLandmarker | null>(null);
  const videoRef        = useRef<HTMLVideoElement | null>(null);
  const streamRef       = useRef<MediaStream | null>(null);
  const rafRef          = useRef<number | null>(null);
  const smoothedRef     = useRef<NormalizedLandmark[][]>([]); // one array per hand
  const lastHandsRef    = useRef<SmoothedHand[]>([]);

  // ── Stop camera helper ───────────────────────────────────────────────────
  const stopCamera = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // ── Main initialisation ──────────────────────────────────────────────────
  useEffect(() => {
    let destroyed = false;

    async function init() {
      try {
        // 1. Create a hidden video element
        const video = document.createElement("video");
        video.playsInline = true;
        video.muted = true;
        video.style.cssText =
          "position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;";
        document.body.appendChild(video);
        videoRef.current = video;

        // 2. Load MediaPipe WASM + model
        const vision = await FilesetResolver.forVisionTasks(WASM_CDN);

        const landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });

        if (destroyed) return;
        landmarkerRef.current = landmarker;

        // 3. Request webcam
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480, facingMode: "user" },
          audio: false,
        });
        if (destroyed) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;

        video.srcObject = stream;
        await video.play();

        if (destroyed) return;
        setIsReady(true);

        // 4. Detection loop
        let lastTime = -1;

        function detect() {
          if (destroyed) return;
          const now = performance.now();
          if (now !== lastTime && video.readyState >= 2) {
            lastTime = now;

            const result: HandLandmarkerResult =
              landmarker.detectForVideo(video, now);

            const rawHands = result.landmarks;        // normalised landmarks
            const labels   = result.handedness;       // Left / Right

            // Ensure smoothed cache has right length
            while (smoothedRef.current.length < rawHands.length) {
              smoothedRef.current.push([...rawHands[smoothedRef.current.length]]);
            }
            if (smoothedRef.current.length > rawHands.length) {
              smoothedRef.current = smoothedRef.current.slice(0, rawHands.length);
            }

            const newHands: SmoothedHand[] = rawHands.map((raw, hi) => {
              // Lerp each of the 21 landmarks
              if (!smoothedRef.current[hi]) smoothedRef.current[hi] = [...raw];
              const prev = smoothedRef.current[hi];
              const smoothed = prev.map((p, li) => lerpLandmark(p, raw[li], LERP_FACTOR));
              smoothedRef.current[hi] = smoothed;

              const prevHand = lastHandsRef.current[hi];
              const velocity = prevHand
                ? calcVelocity(prevHand.landmarks, smoothed) * 300 // scale to [0-ish]
                : 0;

              return {
                landmarks: smoothed,
                velocity: Math.min(velocity, 1),
                palmCenter: palmCenter(smoothed),
                label: (labels[hi]?.[0]?.categoryName ?? "Right") as "Left" | "Right",
              };
            });

            lastHandsRef.current = newHands;
            setHands(newHands);
          }

          rafRef.current = requestAnimationFrame(detect);
        }

        rafRef.current = requestAnimationFrame(detect);
      } catch (err: unknown) {
        console.error("[HandTracking] init error:", err);
        if (!destroyed) {
          setError(
            err instanceof Error ? err.message : "Failed to start hand tracking"
          );
        }
      }
    }

    init();

    return () => {
      destroyed = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      landmarkerRef.current?.close();
      if (videoRef.current?.parentNode) {
        videoRef.current.parentNode.removeChild(videoRef.current);
      }
    };
  }, []);

  return {
    hands,
    isReady,
    error,
    videoEl: videoRef.current,
    stopCamera,
  };
}
