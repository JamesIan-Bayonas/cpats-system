import type { Metadata } from "next";
import { Geist, Geist_Mono, Source_Sans_3, Spectral } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const sourceSans = Source_Sans_3({ subsets: ["latin"], variable: "--font-source-sans" });
const spectral = Spectral({ subsets: ["latin"], weight: "600", variable: "--font-spectral" });

export const metadata: Metadata = {
  title: "CPATS | DMC College Foundation, Inc.",
  description: "Campus Procurement Automation and Tracking System for DMC College Foundation, Inc.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${sourceSans.variable} ${spectral.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
