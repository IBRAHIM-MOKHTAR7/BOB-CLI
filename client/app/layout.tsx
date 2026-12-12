import type { Metadata } from "next";

import { Poppins } from "next/font/google";

import "./globals.css";

import { ThemeProvider } from "@/components/theme-provider";

import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: {
    default: "BOB CLI — AI pair programmer in your terminal",
    template: "%s · BOB CLI",
  },
  description:
    "Chat with top AI models, plan and execute multi-step tasks, and build complete apps from your terminal. Open source, multi-provider, and local-first.",
  keywords: [
    "AI CLI",
    "terminal assistant",
    "coding assistant",
    "AI pair programmer",
    "OpenAI",
    "Anthropic",
    "Google Gemini",
    "Ollama",
    "developer tools",
  ],
  authors: [{ name: "BOB CLI" }],
  openGraph: {
    type: "website",
    siteName: "BOB CLI",
    title: "BOB CLI — AI pair programmer in your terminal",
    description:
      "Plan, build, and ship from your shell with the AI models you already trust. Open source and local-first.",
  },
  twitter: {
    card: "summary_large_image",
    title: "BOB CLI — AI pair programmer in your terminal",
    description:
      "Plan, build, and ship from your shell with the AI models you already trust. Open source and local-first.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["100", "200", "300", "400", "500", "600", "700", "800", "900"],
  variable: "--font-poppins",

})

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (

    <html lang="en" suppressHydrationWarning>
      <body
        className={`${poppins.variable} ${poppins.className} antialiased`}
      >

        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >

          <Toaster />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
