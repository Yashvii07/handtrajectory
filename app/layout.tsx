import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Energy Hands Studio — Control Energy with Your Hands",
  description:
    "A hypnotic real-time hand-tracking experience. Control neon energy visuals with your webcam. Constellation, Ribbon, Lightning, Particle, and Portal modes.",
  keywords: ["hand tracking", "WebGL", "Three.js", "MediaPipe", "generative art"],
  openGraph: {
    title: "Energy Hands Studio",
    description: "Control neon energy visuals with your bare hands through the webcam.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        {/* Google Fonts: Orbitron (display) + JetBrains Mono */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=JetBrains+Mono:wght@300;400;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body style={{ background: "#050507", color: "#fff", overflow: "hidden" }}>{children}</body>
    </html>
  );
}
