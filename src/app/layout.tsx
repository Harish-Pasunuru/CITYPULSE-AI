import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter/index.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "CITYPULSE AI · Predict Risks. Simulate Impacts. Protect Cities.",
  description:
    "Urban waterlogging simulation, live weather intelligence, recorded earthquake monitoring and infrastructure what-if analysis for Indian cities. Simulated results, clearly labelled.",
};

export const viewport: Viewport = {
  themeColor: "#040b16",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="app-body">{children}</body>
    </html>
  );
}
