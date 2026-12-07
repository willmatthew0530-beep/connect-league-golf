import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Connect League Golf",
  description: "Private 2v2 scramble match-play league at Hidden Lake Golf Club.",
};

export const viewport: Viewport = {
  themeColor: "#0b2a1f",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="bg-forest-900 text-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
            <span className="font-display text-xl tracking-wide">Connect League Golf</span>
            <span className="h-px w-12 bg-gold-500" aria-hidden />
          </div>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
