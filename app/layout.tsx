import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AnalysisProvider } from "@/context/AnalysisContext";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "AI-Based Detection and Analysis of Deceptive Product Reviews",
  description:
    "Prototype system for analyzing e-commerce reviews, detecting suspicious patterns, and generating transparent Product Trust Scores.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-background text-foreground antialiased min-h-screen flex flex-col">
        <ThemeProvider>
          <AnalysisProvider>
            <Navbar />
            <main className="flex-1 w-full">{children}</main>
            <Footer />
          </AnalysisProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
