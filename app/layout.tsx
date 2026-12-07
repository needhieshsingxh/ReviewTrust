import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AnalysisProvider } from "@/context/AnalysisContext";
import { AccountGate, AccountProvider } from "@/context/AccountContext";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "ReviewTrust · Product Review Screening & Credibility Analysis",
  description:
    "Analyze product reviews, inspect evidence behind screening flags, and compare saved results with ReviewTrust.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased flex flex-col">
        <ThemeProvider>
          <AccountProvider>
            <AnalysisProvider>
              <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:border focus:border-border focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-text"
              >
                Skip to content
              </a>
              <AppShell>
                <AccountGate>{children}</AccountGate>
              </AppShell>
            </AnalysisProvider>
          </AccountProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
