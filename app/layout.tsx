import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AnalysisProvider } from "@/context/AnalysisContext";
import { AccountGate, AccountProvider } from "@/context/AccountContext";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "ReviewTrust · Product Review Screening",
  description:
    "Research application for explainable analysis of suspicious patterns in e-commerce reviews.",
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
          <AccountProvider>
            <AnalysisProvider>
              <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-primary">Skip to content</a>
              <Navbar />
              <main id="main-content" className="flex-1 w-full min-w-0"><AccountGate>{children}</AccountGate></main>
              <Footer />
            </AnalysisProvider>
          </AccountProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
