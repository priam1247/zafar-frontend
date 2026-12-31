import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ToastProvider } from "@/components/ToastProvider";
import { MaintenanceGate } from "@/components/MaintenanceGate";

const bricolage = localFont({
  src: "./fonts/bricolage-grotesque-latin-wght-normal.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
  style: "normal",
  display: "swap",
  fallback: ["Avenir Next", "Segoe UI", "system-ui", "sans-serif"],
});

const publicSans = localFont({
  src: [
    {
      path: "./fonts/public-sans-latin-wght-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
    {
      path: "./fonts/public-sans-latin-wght-italic.woff2",
      weight: "100 900",
      style: "italic",
    },
  ],
  variable: "--font-public-sans",
  display: "swap",
  fallback: ["-apple-system", "Segoe UI", "system-ui", "sans-serif"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://studymw.netlibrary.dpdns.org"),
  title: {
    default: "Study Malawi — Books, notes & past papers, free",
    template: "%s — Study Malawi",
  },
  description:
    "Study Malawi brings Primary and Secondary school students in Malawi textbooks, revision notes, marking keys and past papers together in one place — free for everyone.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/assets/img/icon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/assets/img/icon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/assets/img/icon-96.png", sizes: "96x96", type: "image/png" },
      { url: "/assets/img/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/assets/img/apple-touch-icon.png", sizes: "180x180" }],
  },
  openGraph: {
    type: "website",
    siteName: "Study Malawi",
    title: "Study Malawi — Books, notes & past papers, free",
    description:
      "Free books, notes, marking keys and past papers for Malawian learners.",
    images: [
      {
        url: "/assets/img/og-1200x630.png",
        width: 1200,
        height: 630,
        alt: "Study Malawi — free books, notes, marking keys and past papers for Malawian learners",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
  },
};

export const viewport: Viewport = {
  themeColor: "#135166",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${bricolage.variable} ${publicSans.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        <ToastProvider>
          <MaintenanceGate>{children}</MaintenanceGate>
        </ToastProvider>
      </body>
    </html>
  );
}
