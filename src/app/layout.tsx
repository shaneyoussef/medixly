import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// The website's type: Fraunces for headlines, DM Sans for everything else,
// DM Mono for times and codes. Bundled with the app (SIL Open Font Licence,
// see src/app/fonts/*.txt), the same files the website uses.
const fraunces = localFont({
  src: [
    { path: "./fonts/Fraunces_400Regular.woff", weight: "400", style: "normal" },
    { path: "./fonts/Fraunces_400Regular_Italic.woff", weight: "400", style: "italic" },
    { path: "./fonts/Fraunces_700Bold.woff", weight: "700", style: "normal" },
  ],
  variable: "--font-fraunces",
  display: "swap",
});
const dmSans = localFont({
  src: [
    { path: "./fonts/DMSans_400Regular.woff", weight: "400", style: "normal" },
    { path: "./fonts/DMSans_700Bold.woff", weight: "700", style: "normal" },
  ],
  variable: "--font-dm-sans",
  display: "swap",
});
const dmMono = localFont({
  src: [{ path: "./fonts/DMMono_400Regular.woff", weight: "400", style: "normal" }],
  variable: "--font-dm-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Medixly",
  description: "Your pharmacy, in one conversation.",
  applicationName: "Medixly",
  appleWebApp: { capable: true, title: "Medixly", statusBarStyle: "default" },
  // Patient-facing clinical app: keep it out of search indexes.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Patients must still be able to zoom; never lock scaling.
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#101c35" },
  ],
  // Shrinks the layout instead of overlaying it, so Send stays reachable
  // while the on-screen keyboard is open.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${dmSans.variable} ${dmMono.variable}`}>
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
