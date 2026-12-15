import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PatchFork — Speculative Dependency & CVE Remediation Studio",
  description:
    "Fork a hydrated Archil disk into 3 parallel Copy-on-Write branches, race competing dependency/CVE fixes in isolated sandboxes, inspect dual POSIX vs Git diffs, and export verified patches.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-[#09090B] text-[#FAFAFA] font-sans antialiased selection:bg-[#38BDF8]/25 selection:text-[#FAFAFA]">
        {children}
      </body>
    </html>
  );
}
