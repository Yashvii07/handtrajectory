# ⚡ Energy Hands Studio

A visually stunning, hypnotic real-time web experience where you control **magical neon energy visuals** with your bare hands through the webcam.

![Energy Hands Studio](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js) ![Three.js](https://img.shields.io/badge/Three.js-r183-blue?style=flat-square) ![MediaPipe](https://img.shields.io/badge/MediaPipe-Tasks_Vision-orange?style=flat-square) ![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?style=flat-square&logo=typescript)

## ✨ Features

- 🤲 **Real-time hand tracking** — MediaPipe Tasks-Vision, up to 2 hands, 21 landmarks each
- 💀 **Glowing hand skeleton** — Always-visible neon energy skeleton with velocity-reactive glow
- 🌟 **5 Visual Modes** — switchable at any time:
  - **Constellation** — fingertips as glowing stars with auto-connecting neon lines
  - **Ribbon Trail** — smooth colour-gradient trails (cyan → purple → gold)
  - **Lightning** — electric arcs between both hands (2 hands required)
  - **Particles** — velocity-driven magical particle bursts with physics
  - **Portal** — draw a circle to spawn a glowing rotating portal
- 🎛️ **Calm / Chaos presets** — adjusts bloom, particle count, glow intensity
- 🎨 **Hue colour picker** — shift the entire energy palette
- ⏺️ **10-second recording** — saves a WebM clip via MediaRecorder API
- 🪄 **Gesture detection** — Pinch = energy burst, Circular motion = portal
- 💎 **Glassmorphism UI** — floating bottom control panel
- 📱 **Responsive** — works on desktop + mobile (front camera)

## 🚀 Getting Started

```bash
# 1. Clone the repo
git clone https://github.com/Yashvii07/handtrajectory.git
cd handtrajectory

# 2. Install dependencies
npm install

# 3. Run the dev server
npm run dev

# 4. Open http://localhost:3000
#    Allow webcam access when prompted
```

> **Note:** Requires a browser that supports WebGL and the MediaDevices API (Chrome / Edge recommended).

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| Next.js 16 (App Router) | Framework |
| TypeScript | Type safety |
| Three.js r183 | WebGL rendering, bloom post-processing |
| @mediapipe/tasks-vision | Real-time hand landmark detection |
| Tailwind CSS v4 | Minimal UI styling |
| MediaRecorder API | In-browser video recording |

## ⌨️ Keyboard Shortcuts

| Key | Action |
|---|---|
| `1` – `5` | Switch visual mode |
| `C` | Toggle Calm mode |
| `X` | Toggle Chaos mode |
| `S` | Toggle 2D skeleton overlay |
| `F` | Toggle fullscreen |

## 📂 Project Structure

```
├── app/
│   ├── layout.tsx        # Root layout + Google Fonts
│   ├── page.tsx          # Main app page
│   └── globals.css       # Cyber-neon design system
├── components/
│   ├── LoadingScreen.tsx  # Animated loading with energy rings
│   ├── ModeSelector.tsx   # Glassmorphic bottom control panel
│   ├── Instructions.tsx   # Fade-out gesture tips overlay
│   └── HandOverlay.tsx    # Optional 2D hand skeleton
└── hooks/
    ├── useHandTracking.ts # MediaPipe detection + LERP smoothing
    └── useThreeScene.ts   # Three.js scene engine (all 5 modes)
```

## 🌐 Browser Support

- ✅ Chrome 90+
- ✅ Edge 90+
- ⚠️ Firefox (limited — some WebGL features differ)
- ❌ Safari (WebGL limitations)

## 📄 License

MIT — free to use, modify, and share.
