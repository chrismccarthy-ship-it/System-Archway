import type { Metadata } from "next";
import "./globals.css";
// Loads Inter from src/app/fonts (no call to Google Fonts, so the build works offline) and
// holds the look and feel that the theme tokens in src/lib/theme.ts cannot express.
import "./theme.css";

export const metadata: Metadata = {
  title: "Archway Assistant",
  description: "Describe a system and see Archway's verdict as live cards.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
