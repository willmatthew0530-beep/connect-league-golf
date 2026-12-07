import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import { isSampleData } from "@/lib/data/league";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Connect League Golf", template: "%s · Connect League Golf" },
  description: "Private 2v2 scramble match-play league at Hidden Lake Golf Club.",
};

export const viewport: Viewport = {
  themeColor: "#0b2a1f",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {isSampleData() && (
          <div className="bg-gold-500 px-4 py-1.5 text-center text-xs font-semibold text-forest-950">
            Sample data for a local layout preview. These are not real league results.
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
