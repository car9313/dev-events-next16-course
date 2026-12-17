import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import LightRays from "@/components/LightRays";
import Navbar from "@/components/Navbar";

// Self-hosted via scripts/fetch-google-font.sh: next/font/google would fetch
// from fonts.googleapis.com at compile time and hang behind a corporate proxy.
const schibstedGrotesk = localFont({
  src: "./fonts/SchibstedGrotesk-latin-400-900.woff2",
  variable: "--font-schibsted-grotesk",
  weight: "400 900",
  display: "swap",
});

const martianMono = localFont({
  src: "./fonts/MartianMono-latin-100-800.woff2",
  variable: "--font-martian-mono",
  weight: "100 800",
  display: "swap",
});

export const metadata: Metadata = {
  title: "DevEvent",
  description: "The Hub for Every Dev Event You Mustn't Miss",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body
        // Extensiones como ColorZilla inyectan atributos (cz-shortcut-listen) en
        // <body> antes de hidratar; React avisaría de un mismatch que no es nuestro.
        suppressHydrationWarning
        className={`${schibstedGrotesk.variable} ${martianMono.variable} antialiased`}
      >
        <Navbar />
        <div className="absolute inset-0 z-[-1] min-h-screen">
          <LightRays
            raysOrigin="top-center"
            raysColor="#00ffff"
            raysSpeed={0.5}
            lightSpread={0.8}
            rayLength={1.2}
            followMouse={true}
            mouseInfluence={0.02}
            noiseAmount={0.1}
            distortion={0.01}
            className="custom-rays"
          />
        </div>
        <main>
          {children}
        </main>
      </body>
    </html>
  );
}
