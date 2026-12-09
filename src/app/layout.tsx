import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@xyflow/react/dist/base.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "NexusGraph — Multi-Modal Knowledge & Video-Link Synthesis",
  description: "Ingest videos, PDFs and articles; extract timestamped claims and on-screen links; verify them; detect cross-source contradictions.",
};

export const viewport: Viewport = { themeColor: "#F6F6F4" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
