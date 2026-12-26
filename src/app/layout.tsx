import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Redis Desktop Client",
  description: "A cross-platform Redis desktop management tool",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en-US"
      suppressHydrationWarning
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
    >
      <body
        className="font-sans antialiased"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
