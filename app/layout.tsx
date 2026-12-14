import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "Neon Harbor: Wanted", description: "A top-down city where people remember you, the police respond to what you do, and missions are written by AI and checked before you play them." };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
