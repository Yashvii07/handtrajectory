"use client";
/**
 * ThreeScene — Energy Hands Studio
 * ──────────────────────────────────────────────────────────────────────
 * The core WebGL rendering engine. All visual modes live here.
 *
 * Visual Modes:
 *  0 = Constellation  (fingertips as stars, auto-connected lines)
 *  1 = Ribbon Trail   (glowing colour-gradient trails per fingertip)
 *  2 = Lightning      (electric arcs between both hands)
 *  3 = Particle       (velocity-driven particle emitters)
 *  4 = Portal         (circular-motion triggered portal rings)
 *
 * Architecture:
 *  - One Three.js scene with EffectComposer + UnrealBloomPass
 *  - Shared geometry pools to avoid per-frame allocation
 *  - requestAnimationFrame loop, targets 60 fps
 *  - All coordinates mapped from MediaPipe's [0-1] NDC space to
 *    Three.js [-aspect..aspect] × [-1..1] world space
 */

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass }     from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass }     from "three/examples/jsm/postprocessing/OutputPass.js";
import type { SmoothedHand } from "@/hooks/useHandTracking";

// ── Constants & palette ──────────────────────────────────────────────────────

export type VisualMode = 0 | 1 | 2 | 3 | 4;
export type EnergyPreset = "normal" | "calm" | "chaos";

const COLORS = {
  purple : new THREE.Color(0x9b30ff),
  blue   : new THREE.Color(0x00cfff),
  pink   : new THREE.Color(0xff2d78),
  cyan   : new THREE.Color(0x00ffe0),
  yellow : new THREE.Color(0xffe000),
  white  : new THREE.Color(0xffffff),
};

// Fingertip landmark indices (MediaPipe hand model)
const FINGERTIP_INDICES = [4, 8, 12, 16, 20];
const ALL_INDICES       = Array.from({ length: 21 }, (_, i) => i);

// ── Hand bone connections (MediaPipe 21-landmark model) ──────────────────────
// Each pair [a,b] draws a bone line between landmarks a and b.
const HAND_BONES: [number, number][] = [
  // Thumb
  [0,1],[1,2],[2,3],[3,4],
  // Index
  [5,6],[6,7],[7,8],
  // Middle
  [9,10],[10,11],[11,12],
  // Ring
  [13,14],[14,15],[15,16],
  // Pinky
  [17,18],[18,19],[19,20],
  // Palm (knuckle connections + wrist-to-knuckle)
  [0,5],[0,9],[0,13],[0,17],[5,9],[9,13],[13,17],
];

// Per-finger neon colours: thumb, index, middle, ring, pinky
const FINGER_COLORS_BASE = [
  new THREE.Color(0xcc44ff), // thumb  — violet
  new THREE.Color(0x00dfff), // index  — cyan
  new THREE.Color(0x00ff99), // middle — mint
  new THREE.Color(0xff44aa), // ring   — hot pink
  new THREE.Color(0xffcc00), // pinky  — gold
];

// Which landmark indices belong to which finger (for colour lookup)
const LANDMARK_FINGER: number[] = [
  4, // 0  wrist       → palm (use violet)
  0,0,0,0,  // 1-4   thumb
  1,1,1,1,  // 5-8   index
  2,2,2,2,  // 9-12  middle
  3,3,3,3,  // 13-16 ring
  4,4,4,4,  // 17-20 pinky
];
// Remap: 0=thumb colour for wrist too:
LANDMARK_FINGER[0] = 4; // wrist → neutral (pinky gold)

// ── Helper: map normalised [0-1] coords to world space ──────────────────────
function toWorld(x: number, y: number, z: number, aspect: number) {
  return new THREE.Vector3(
    (x - 0.5) * 2 * aspect,  // flip: cam is mirrored
    -(y - 0.5) * 2,          // Y is inverted in screen space
    z * -0.5                 // subtle Z depth
  );
}

// ── Particle pool ────────────────────────────────────────────────────────────
interface Particle {
  pos  : THREE.Vector3;
  vel  : THREE.Vector3;
  life : number;      // [0-1]
  maxLife: number;
  size : number;
  color: THREE.Color;
}

// Max particles cap (keeps GPU happy)
const MAX_PARTICLES = 4000;

// ─────────────────────────────────────────────────────────────────────────────

export interface ThreeSceneProps {
  hands      : SmoothedHand[];
  mode       : VisualMode;
  preset     : EnergyPreset;
  energyHue  : number;        // 0-360
  canvasRef  : React.RefObject<HTMLCanvasElement | null>;
  onFps      : (fps: number) => void;
}

export function useThreeScene({
  hands,
  mode,
  preset,
  energyHue,
  canvasRef,
  onFps,
}: ThreeSceneProps) {
  // Keep live refs for values used inside the rAF loop
  const handsRef   = useRef(hands);
  const modeRef    = useRef(mode);
  const presetRef  = useRef(preset);
  const hueRef     = useRef(energyHue);

  useEffect(() => { handsRef.current  = hands;     }, [hands]);
  useEffect(() => { modeRef.current   = mode;      }, [mode]);
  useEffect(() => { presetRef.current = preset;    }, [preset]);
  useEffect(() => { hueRef.current    = energyHue; }, [energyHue]);

  // ── Init Three.js once ────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // ── Renderer ──────────────────────────────────────────────────────────
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias : true,
      alpha     : true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping      = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.setClearColor(0x050507, 1);

    // ── Scene & Camera ────────────────────────────────────────────────────
    const scene  = new THREE.Scene();
    const aspect = window.innerWidth / window.innerHeight;
    const camera = new THREE.OrthographicCamera(
      -aspect, aspect, 1, -1, 0.01, 100
    );
    camera.position.z = 5;

    // ── PostProcessing ────────────────────────────────────────────────────
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      1.4,   // strength
      0.5,   // radius
      0.2    // threshold
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    // ── Shared materials ──────────────────────────────────────────────────
    const glowMat = new THREE.PointsMaterial({
      size       : 0.03,
      vertexColors: true,
      blending   : THREE.AdditiveBlending,
      transparent: true,
      depthWrite : false,
      sizeAttenuation: true,
    });

    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      blending    : THREE.AdditiveBlending,
      transparent : true,
      depthWrite  : false,
      linewidth   : 1,
    });

    // ── Constellation mode objects ────────────────────────────────────────
    // Stars (fingertip point cloud)
    const starGeo  = new THREE.BufferGeometry();
    const starPts  = new THREE.Points(starGeo, glowMat.clone());
    scene.add(starPts);

    // Connection lines
    const connGeo  = new THREE.BufferGeometry();
    const connLine = new THREE.LineSegments(connGeo, lineMat.clone());
    scene.add(connLine);

    // ── Ribbon Trail mode ─────────────────────────────────────────────────
    // We keep a history buffer per fingertip per hand
    const TRAIL_LENGTH = 60;
    type TrailEntry = THREE.Vector3;
    // trails[handIdx][fingerIdx][historyIdx]
    const trails: TrailEntry[][][] = [];
    const ribbonLines: THREE.Line[] = [];

    const ribbonMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      blending    : THREE.AdditiveBlending,
      transparent : true,
      depthWrite  : false,
    });

    for (let h = 0; h < 2; h++) {
      trails.push([]);
      for (let f = 0; f < FINGERTIP_INDICES.length; f++) {
        const history: TrailEntry[] = [];
        for (let t = 0; t < TRAIL_LENGTH; t++) history.push(new THREE.Vector3());
        trails[h].push(history);
        const geo  = new THREE.BufferGeometry();
        const line = new THREE.Line(geo, ribbonMat.clone());
        scene.add(line);
        ribbonLines.push(line);
      }
    }

    // ── Particle system ───────────────────────────────────────────────────
    const particles: Particle[] = [];
    const partGeo = new THREE.BufferGeometry();
    const partPts = new THREE.Points(
      partGeo,
      new THREE.PointsMaterial({
        size          : 0.025,
        vertexColors  : true,
        blending      : THREE.AdditiveBlending,
        transparent   : true,
        depthWrite    : false,
        sizeAttenuation: true,
      })
    );
    scene.add(partPts);

    // ── Lightning mode ────────────────────────────────────────────────────
    const LIGHTNING_SEGMENTS = 12;
    const lightningGeos : THREE.BufferGeometry[] = [];
    const lightningLines: THREE.Line[] = [];
    const lightningMat  = new THREE.LineBasicMaterial({
      color   : 0x00cfff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });

    for (let i = 0; i < FINGERTIP_INDICES.length; i++) {
      const geo  = new THREE.BufferGeometry();
      const line = new THREE.Line(geo, lightningMat.clone());
      scene.add(line);
      lightningGeos.push(geo);
      lightningLines.push(line);
    }

    // Lightning sparks
    const sparkGeo = new THREE.BufferGeometry();
    const sparkPts = new THREE.Points(
      sparkGeo,
      new THREE.PointsMaterial({
        size       : 0.02,
        color      : 0x00ffe0,
        blending   : THREE.AdditiveBlending,
        transparent: true,
        depthWrite : false,
      })
    );
    scene.add(sparkPts);
    const sparks: Particle[] = [];

    // ── Glowing Hand Skeleton ─────────────────────────────────────────────
    // Always-visible foundational layer: bones (lines) + joints (points).
    // Supports up to 2 hands. Glow intensity scales with velocity.

    // 2 hands × up to 21 joints each → point cloud
    const skelJointGeo = new THREE.BufferGeometry();
    const skelJointMat = new THREE.PointsMaterial({
      size          : 0.045,
      vertexColors  : true,
      blending      : THREE.AdditiveBlending,
      transparent   : true,
      depthWrite    : false,
      sizeAttenuation: true,
    });
    const skelJointPts = new THREE.Points(skelJointGeo, skelJointMat);
    scene.add(skelJointPts);

    // 2 hands × HAND_BONES.length × 2 verts each → line segments
    const skelBoneGeo  = new THREE.BufferGeometry();
    const skelBoneMat  = new THREE.LineBasicMaterial({
      vertexColors: true,
      blending    : THREE.AdditiveBlending,
      transparent : true,
      depthWrite  : false,
      linewidth   : 1,
    });
    const skelBoneLines = new THREE.LineSegments(skelBoneGeo, skelBoneMat);
    scene.add(skelBoneLines);

    // ── Portal mode ───────────────────────────────────────────────────────
    interface PortalRing {
      mesh : THREE.Mesh;
      age  : number;
      life : number;
    }
    const portalRings: PortalRing[] = [];
    const portalCenter = new THREE.Vector3();
    // Motion history for circular gesture detection
    const motionHistory: THREE.Vector2[] = [];
    let portalCooldown = 0;

    // ── Resize handler ────────────────────────────────────────────────────
    function onResize() {
      const w  = window.innerWidth;
      const h  = window.innerHeight;
      const a  = w / h;
      camera.left   = -a; camera.right = a;
      camera.top    = 1;  camera.bottom = -1;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
    }
    window.addEventListener("resize", onResize);

    // ── Utility: hue-shifted colour ───────────────────────────────────────
    function hueColor(base: THREE.Color, shift: number) {
      const hsl = { h: 0, s: 0, l: 0 };
      base.getHSL(hsl);
      return new THREE.Color().setHSL(
        (hsl.h + shift / 360) % 1, hsl.s, hsl.l
      );
    }

    function getAccentColor(t: number): THREE.Color {
      // Cycles through purple → blue → pink → cyan based on t [0-1]
      const colors = [COLORS.purple, COLORS.blue, COLORS.pink, COLORS.cyan];
      const seg    = t * (colors.length - 1);
      const i      = Math.floor(seg);
      const f      = seg - i;
      const c1     = colors[Math.min(i, colors.length - 1)];
      const c2     = colors[Math.min(i + 1, colors.length - 1)];
      return c1.clone().lerp(c2, f);
    }

    // ── Particle spawner ──────────────────────────────────────────────────
    function spawnParticles(
      pos: THREE.Vector3,
      count: number,
      speed: number,
      col: THREE.Color,
      maxLife: number
    ) {
      if (particles.length >= MAX_PARTICLES) return;
      for (let i = 0; i < count && particles.length < MAX_PARTICLES; i++) {
        const angle  = Math.random() * Math.PI * 2;
        const magnitude = speed * (0.5 + Math.random() * 0.5);
        particles.push({
          pos   : pos.clone().addScalar((Math.random() - 0.5) * 0.04),
          vel   : new THREE.Vector3(
            Math.cos(angle) * magnitude,
            Math.sin(angle) * magnitude + 0.002,
            0
          ),
          life   : 1,
          maxLife,
          size   : 0.01 + Math.random() * 0.025,
          color  : col.clone(),
        });
      }
    }

    // ── Detect circular gesture ───────────────────────────────────────────
    function detectCircularGesture(hand: SmoothedHand): {
      detected: boolean;
      center  : THREE.Vector2;
      radius  : number;
    } {
      const a  = window.innerWidth / window.innerHeight;
      const tip = hand.landmarks[8]; // index fingertip
      const pt  = new THREE.Vector2(
        (tip.x - 0.5) * 2 * a,
        -(tip.y - 0.5) * 2
      );
      motionHistory.push(pt);
      if (motionHistory.length > 80) motionHistory.shift();
      if (motionHistory.length < 50) return { detected: false, center: new THREE.Vector2(), radius: 0 };

      // Compute centroid
      const cx = motionHistory.reduce((s, p) => s + p.x, 0) / motionHistory.length;
      const cy = motionHistory.reduce((s, p) => s + p.y, 0) / motionHistory.length;

      // Check if all points are roughly equidistant from centroid
      const radii = motionHistory.map((p) => Math.sqrt((p.x-cx)**2+(p.y-cy)**2));
      const meanR = radii.reduce((s, r) => s+r, 0) / radii.length;
      const variance = radii.reduce((s, r) => s+(r-meanR)**2, 0) / radii.length;

      const circleScore = variance < 0.01 && meanR > 0.1 && meanR < 0.6;
      return {
        detected: circleScore,
        center  : new THREE.Vector2(cx, cy),
        radius  : meanR,
      };
    }

    // ── Lightning zig-zag path ────────────────────────────────────────────
    function buildLightningPath(
      from: THREE.Vector3,
      to  : THREE.Vector3,
      segs: number,
      intensity: number
    ): Float32Array {
      const positions: number[] = [];
      const dir = to.clone().sub(from);
      for (let s = 0; s <= segs; s++) {
        const t    = s / segs;
        const base = from.clone().addScaledVector(dir, t);
        if (s > 0 && s < segs) {
          // perpendicular jitter
          const perp = new THREE.Vector3(-dir.y, dir.x, 0).normalize();
          base.addScaledVector(perp, (Math.random() - 0.5) * intensity);
        }
        positions.push(base.x, base.y, base.z);
      }
      return new Float32Array(positions);
    }

    // ── FPS tracking ──────────────────────────────────────────────────────
    let lastFpsTime = performance.now();
    let frameCount  = 0;

    // ── Main render loop ──────────────────────────────────────────────────
    let rafId: number;
    let time = 0;

    function render() {
      rafId = requestAnimationFrame(render);
      time += 0.016;

      // FPS
      frameCount++;
      const now = performance.now();
      if (now - lastFpsTime >= 500) {
        onFps(Math.round((frameCount * 1000) / (now - lastFpsTime)));
        frameCount  = 0;
        lastFpsTime = now;
      }

      const currentHands  = handsRef.current;
      const currentMode   = modeRef.current;
      const currentPreset = presetRef.current;
      const currentHue    = hueRef.current;
      const a             = window.innerWidth / window.innerHeight;

      // Preset multipliers
      const particleMultiplier = currentPreset === "calm" ? 0.3
                               : currentPreset === "chaos" ? 3.0
                               : 1.0;
      const bloomStrength = currentPreset === "calm" ? 0.8
                          : currentPreset === "chaos" ? 2.2
                          : 1.4;
      bloomPass.strength = bloomStrength;

      // Convert hands to world coords
      const worldHands = currentHands.map((h) => ({
        ...h,
        worldPoints: h.landmarks.map((lm) => toWorld(lm.x, lm.y, lm.z, a)),
        velocity   : h.velocity,
      }));

      // ── Hide all by default ───────────────────────────────────────────
      starPts.visible     = false;
      connLine.visible    = false;
      ribbonLines.forEach((l) => (l.visible = false));
      partPts.visible     = false;
      lightningLines.forEach((l) => (l.visible = false));
      sparkPts.visible    = false;

      // ══════════════════════════════════════════════════════════════════
      // ALWAYS-ON — GLOWING HAND SKELETON (foundational layer)
      // Rendered under all modes. Glow intensifies with velocity.
      // ══════════════════════════════════════════════════════════════════
      {
        const jointPositions: number[] = [];
        const jointColors   : number[] = [];
        const bonePositions : number[] = [];
        const boneColors    : number[] = [];

        worldHands.forEach((h) => {
          const vel       = h.velocity;
          // Base opacity: 0.35 at rest → up to 0.95 when fast
          const baseAlpha = 0.35 + vel * 0.6;
          // Extra brightness boost at high speed
          const bright    = 1.0 + vel * 1.5;

          // Draw joints
          h.worldPoints.forEach((pt, li) => {
            const fingerIdx = LANDMARK_FINGER[li] ?? 4;
            const baseCol   = FINGER_COLORS_BASE[fingerIdx] ?? FINGER_COLORS_BASE[4];
            // Apply hue shift
            const hsl       = { h: 0, s: 0, l: 0 };
            baseCol.getHSL(hsl);
            const col = new THREE.Color().setHSL(
              (hsl.h + currentHue / 360) % 1,
              hsl.s,
              Math.min(1, hsl.l * bright)
            );
            // Fingertips are larger/brighter
            const isTip = FINGERTIP_INDICES.includes(li);
            const alpha  = isTip ? Math.min(1, baseAlpha * 1.4) : baseAlpha * 0.85;

            jointPositions.push(pt.x, pt.y, pt.z);
            jointColors.push(col.r * alpha, col.g * alpha, col.b * alpha);
          });

          // Draw bones
          HAND_BONES.forEach(([a, b]) => {
            const pa = h.worldPoints[a];
            const pb = h.worldPoints[b];
            if (!pa || !pb) return;

            // Bone colour = lerp between the two endpoint finger colours
            const colA = FINGER_COLORS_BASE[LANDMARK_FINGER[a] ?? 4];
            const colB = FINGER_COLORS_BASE[LANDMARK_FINGER[b] ?? 4];
            const hslA = { h: 0, s: 0, l: 0 }; colA.getHSL(hslA);
            const hslB = { h: 0, s: 0, l: 0 }; colB.getHSL(hslB);

            const cA = new THREE.Color().setHSL(
              (hslA.h + currentHue / 360) % 1, hslA.s, Math.min(1, hslA.l * bright)
            );
            const cB = new THREE.Color().setHSL(
              (hslB.h + currentHue / 360) % 1, hslB.s, Math.min(1, hslB.l * bright)
            );
            const boneAlpha = baseAlpha * 0.7;

            bonePositions.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
            boneColors.push(
              cA.r * boneAlpha, cA.g * boneAlpha, cA.b * boneAlpha,
              cB.r * boneAlpha, cB.g * boneAlpha, cB.b * boneAlpha
            );
          });
        });

        if (jointPositions.length > 0) {
          skelJointGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(jointPositions), 3));
          skelJointGeo.setAttribute("color",    new THREE.BufferAttribute(new Float32Array(jointColors),    3));
          skelJointGeo.setDrawRange(0, jointPositions.length / 3);
          skelJointPts.visible = true;

          skelBoneGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(bonePositions), 3));
          skelBoneGeo.setAttribute("color",    new THREE.BufferAttribute(new Float32Array(boneColors),    3));
          skelBoneGeo.setDrawRange(0, bonePositions.length / 3);
          skelBoneLines.visible = true;
        } else {
          skelJointPts.visible  = false;
          skelBoneLines.visible = false;
        }
      }

      // ══════════════════════════════════════════════════════════════════
      // MODE 0 — CONSTELLATION
      // ══════════════════════════════════════════════════════════════════
      if (currentMode === 0) {
        starPts.visible  = true;
        connLine.visible = true;

        const allPoints: THREE.Vector3[] = [];
        const starColors: number[]       = [];

        worldHands.forEach((h) => {
          FINGERTIP_INDICES.forEach((fi, idx) => {
            const pt  = h.worldPoints[fi];
            const col = hueColor(getAccentColor(idx / 5), currentHue);
            // Size pulse based on velocity
            allPoints.push(pt);
            starColors.push(col.r, col.g, col.b);
          });
          // Also add palm
          const palm = h.worldPoints[0];
          allPoints.push(palm);
          starColors.push(0.8, 0.5, 1.0);
        });

        if (allPoints.length > 0) {
          const posArr = new Float32Array(allPoints.length * 3);
          allPoints.forEach((p, i) => { posArr[i*3]=p.x; posArr[i*3+1]=p.y; posArr[i*3+2]=p.z; });
          starGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
          starGeo.setAttribute("color",    new THREE.BufferAttribute(new Float32Array(starColors), 3));

          // Connection lines: connect points within threshold distance
          const connPositions: number[] = [];
          const connColors   : number[] = [];
          const maxDist = 0.35 + (worldHands[0]?.velocity ?? 0) * 0.5;

          for (let i = 0; i < allPoints.length; i++) {
            for (let j = i + 1; j < allPoints.length; j++) {
              const d = allPoints[i].distanceTo(allPoints[j]);
              if (d < maxDist) {
                const alpha = 1 - d / maxDist;
                const c = hueColor(COLORS.purple, currentHue);
                connPositions.push(allPoints[i].x, allPoints[i].y, 0);
                connPositions.push(allPoints[j].x, allPoints[j].y, 0);
                connColors.push(c.r*alpha, c.g*alpha, c.b*alpha);
                connColors.push(c.r*alpha*0.5, c.g*alpha*0.5, c.b*alpha*0.5);
              }
            }
          }
          if (connPositions.length > 0) {
            connGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(connPositions), 3));
            connGeo.setAttribute("color",    new THREE.BufferAttribute(new Float32Array(connColors), 3));
          }
        }
      }

      // ══════════════════════════════════════════════════════════════════
      // MODE 1 — RIBBON TRAIL
      // ══════════════════════════════════════════════════════════════════
      if (currentMode === 1) {
        worldHands.forEach((h, hi) => {
          FINGERTIP_INDICES.forEach((fi, fj) => {
            const pt      = h.worldPoints[fi];
            const history = trails[hi]?.[fj];
            if (!history) return;

            // Shift history and push new point
            history.shift();
            history.push(pt.clone());

            const lineIdx = hi * FINGERTIP_INDICES.length + fj;
            const line    = ribbonLines[lineIdx];
            if (!line) return;
            line.visible  = true;

            const positions: number[] = [];
            const colors   : number[] = [];
            history.forEach((p, ti) => {
              const t   = ti / TRAIL_LENGTH;
              const vel = h.velocity;
              // Color gradient: purple → blue → pink → cyan as fn of position
              const col = hueColor(getAccentColor((fj / 4 + t) % 1), currentHue);
              const alpha = t * (0.5 + vel * 0.5);
              positions.push(p.x, p.y, p.z);
              colors.push(col.r*alpha, col.g*alpha, col.b*alpha);
            });

            const geo = line.geometry;
            geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
            geo.setAttribute("color",    new THREE.BufferAttribute(new Float32Array(colors), 3));
            geo.computeBoundingSphere();
          });
        });
      }

      // ══════════════════════════════════════════════════════════════════
      // MODE 2 — LIGHTNING (needs 2 hands)
      // ══════════════════════════════════════════════════════════════════
      if (currentMode === 2 && worldHands.length >= 2) {
        lightningLines.forEach((l) => (l.visible = true));
        sparkPts.visible = true;

        const h0 = worldHands[0];
        const h1 = worldHands[1];
        const avgVel = (h0.velocity + h1.velocity) / 2;

        sparks.length = 0;
        const sparkPositions: number[] = [];

        FINGERTIP_INDICES.forEach((fi, idx) => {
          const from      = h0.worldPoints[fi];
          const to        = h1.worldPoints[fi];
          const dist      = from.distanceTo(to);
          const intensity = Math.max(0.01, 0.06 - dist * 0.05 + avgVel * 0.03);

          // Build zig-zag lightning
          const pos = buildLightningPath(from, to, LIGHTNING_SEGMENTS, intensity);
          const geo  = lightningGeos[idx];
          geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));

          // Colour: close = intense cyan, far = purple
          const t   = Math.min(1, dist / 0.8);
          const col = COLORS.blue.clone().lerp(COLORS.purple, t);
          (lightningLines[idx].material as THREE.LineBasicMaterial).color = col;

          // Sparks near midpoint
          const mid = from.clone().add(to).multiplyScalar(0.5);
          if (Math.random() < 0.3 + avgVel) {
            sparkPositions.push(
              mid.x + (Math.random()-0.5)*0.1,
              mid.y + (Math.random()-0.5)*0.1,
              0
            );
          }
        });

        if (sparkPositions.length > 0) {
          sparkGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(sparkPositions), 3));
        }
      }

      // ══════════════════════════════════════════════════════════════════
      // MODE 3 — PARTICLE  (also shows in constellation as secondary)
      // ══════════════════════════════════════════════════════════════════
      if (currentMode === 3 || currentMode === 0) {
        partPts.visible = true;

        worldHands.forEach((h, hi) => {
          const vel = h.velocity;
          const count = currentMode === 3
            ? Math.round((1 + vel * 3) * particleMultiplier * 3)
            : Math.round(vel * particleMultiplier);

          FINGERTIP_INDICES.forEach((fi, fj) => {
            const pt  = h.worldPoints[fi];
            const col = hueColor(getAccentColor(fj / 4), currentHue);
            spawnParticles(pt, count, 0.002 + vel * 0.01, col, 0.7 + Math.random() * 0.8);
          });

          // Palm emission
          spawnParticles(
            h.worldPoints[0],
            Math.round(particleMultiplier * (1 + vel * 2)),
            0.001 + vel * 0.006,
            hueColor(COLORS.purple, currentHue),
            1.0
          );
        });
      }

      // ══════════════════════════════════════════════════════════════════
      // MODE 4 — PORTAL
      // ══════════════════════════════════════════════════════════════════
      if (currentMode === 4) {
        // Spawn portals based on circular gesture
        if (portalCooldown > 0) portalCooldown--;
        worldHands.forEach((h) => {
          const { detected, center, radius } = detectCircularGesture(h);
          if (detected && portalCooldown <= 0) {
            portalCooldown = 90; // ~1.5 s at 60fps
            portalCenter.set(center.x, center.y, 0);
            // Spawn layered rings
            for (let r = 0; r < 5; r++) {
              const ringGeo  = new THREE.RingGeometry(
                radius * (0.5 + r * 0.12),
                radius * (0.52 + r * 0.12),
                64
              );
              const ringMat  = new THREE.MeshBasicMaterial({
                color      : getAccentColor(r / 5).clone(),
                blending   : THREE.AdditiveBlending,
                transparent: true,
                depthWrite : false,
                side       : THREE.DoubleSide,
              });
              const ring = new THREE.Mesh(ringGeo, ringMat);
              ring.position.copy(portalCenter);
              ring.rotation.x = Math.PI * 0.02 * r;
              scene.add(ring);
              portalRings.push({ mesh: ring, age: 0, life: 120 + r * 20 });
            }
          }
        });

        // Animate existing rings
        for (let i = portalRings.length - 1; i >= 0; i--) {
          const pr = portalRings[i];
          pr.age++;
          const t    = pr.age / pr.life;
          const alpha = t < 0.1 ? t * 10 : 1 - (t - 0.1) / 0.9;
          (pr.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, alpha);
          pr.mesh.scale.setScalar(1 + t * 0.6);
          pr.mesh.rotation.z += 0.01 * (1 + (i % 2 === 0 ? 1 : -1));
          if (pr.age >= pr.life) {
            scene.remove(pr.mesh);
            pr.mesh.geometry.dispose();
            (pr.mesh.material as THREE.Material).dispose();
            portalRings.splice(i, 1);
          }
        }

        // Also show particles in portal mode
        partPts.visible = true;
        worldHands.forEach((h) => {
          const vel = h.velocity;
          FINGERTIP_INDICES.forEach((fi, fj) => {
            spawnParticles(
              h.worldPoints[fi],
              Math.round((1 + vel * 2) * particleMultiplier),
              0.002 + vel * 0.008,
              hueColor(getAccentColor(fj / 4), currentHue),
              1.0
            );
          });
        });
      }

      // ── Update particles (physics) ────────────────────────────────────
      const partPositions: number[] = [];
      const partColors   : number[] = [];
      const gravity = new THREE.Vector3(0, -0.00015, 0);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vel.add(gravity);
        p.vel.multiplyScalar(0.985);   // drag
        p.pos.add(p.vel);
        p.life -= 1 / (p.maxLife * 60);

        if (p.life <= 0) { particles.splice(i, 1); continue; }

        const alpha = Math.min(1, p.life * 3);
        partPositions.push(p.pos.x, p.pos.y, p.pos.z);
        partColors.push(p.color.r*alpha, p.color.g*alpha, p.color.b*alpha);
      }

      if (partPositions.length > 0) {
        partGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(partPositions), 3));
        partGeo.setAttribute("color",    new THREE.BufferAttribute(new Float32Array(partColors),    3));
        partGeo.setDrawRange(0, partPositions.length / 3);
        (partPts.material as THREE.PointsMaterial).vertexColors = true;
      }

      // ── Gesture detection: Pinch → burst ─────────────────────────────
      worldHands.forEach((h) => {
        const thumb = h.worldPoints[4];
        const index = h.worldPoints[8];
        const pinchDist = thumb.distanceTo(index);
        if (pinchDist < 0.06) {
          const mid = thumb.clone().add(index).multiplyScalar(0.5);
          spawnParticles(
            mid,
            Math.round(20 * particleMultiplier),
            0.015,
            hueColor(COLORS.pink, currentHue),
            0.5
          );
        }
      });

      composer.render();
    }

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      composer.dispose();
      // Dispose all geometries
      [starGeo, connGeo, partGeo, sparkGeo, skelJointGeo, skelBoneGeo, ...lightningGeos].forEach((g) => g.dispose());
      ribbonLines.forEach((l) => { l.geometry.dispose(); });
      portalRings.forEach((pr) => {
        pr.mesh.geometry.dispose();
        (pr.mesh.material as THREE.Material).dispose();
      });
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasRef]); // Only runs once on mount; live values come from refs
}
