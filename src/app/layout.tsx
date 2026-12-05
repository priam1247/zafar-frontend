import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ToastProvider } from "@/components/ToastProvider";

const inter = localFont({
  src: "./fonts/inter-latin-wght-normal.woff2",
  variable: "--font-inter",
  weight: "100 900",
  style: "normal",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://studymw.netlibrary.dpdns.org"),
  title: {
    default: "STUDYMW — Free MSCE & JCE Past Papers, Books & Notes",
    template: "%s — STUDYMW",
  },
  description:
    "STUDYMW — Real past papers, marking keys, books and notes for Malawian learners. Free, every day.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/assets/img/icon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/assets/img/icon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/assets/img/icon-96.png", sizes: "96x96", type: "image/png" },
      { url: "/assets/img/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/assets/img/icon.svg", type: "image/svg+xml" },
    ],
    apple: [
      { url: "/assets/img/apple-touch-icon.png", sizes: "180x180" },
    ],
  },
  openGraph: {
    type: "website",
    siteName: "STUDYMW",
    title: "STUDYMW — Free MSCE & JCE Past Papers, Books & Notes",
    description:
      "Real past papers, marking keys, books and notes. Free, every day.",
    images: [
      {
        url: "/assets/img/og-1200x630.png",
        width: 1200,
        height: 630,
        alt: "STUDYMW — MSCE and JCE past papers, marking keys, books and notes",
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
    <html lang="en" className={inter.variable}>
      <body className="min-h-dvh font-sans antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
