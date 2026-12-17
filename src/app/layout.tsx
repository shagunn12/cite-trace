import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CiteTrace — Evidence-based research assistant",
  description: "Ask questions across your documents and inspect the evidence behind each answer.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
