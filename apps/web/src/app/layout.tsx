import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";
import { PreviewSessionProvider } from "./preview-session";

export const metadata: Metadata = {
  title: {
    default: "AspirIQ | Student workspace",
    template: "%s | AspirIQ",
  },
  description:
    "AspirIQ student workspace preview for focused NEET preparation.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html data-scroll-behavior="smooth" lang="en">
      <body>
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        <header className="site-header">
          <div className="site-header-inner">
            <Link className="brand" href="/">
              AspirIQ
              <span className="brand-caption">STUDENT WORKSPACE</span>
            </Link>
            <nav aria-label="Main navigation" className="site-nav">
              <Link href="/">Overview</Link>
              <Link href="/practice">Sample practice</Link>
              <Link href="/preview">Preview status</Link>
            </nav>
          </div>
        </header>
        <main className="main-content" id="main-content">
          <PreviewSessionProvider>{children}</PreviewSessionProvider>
        </main>
        <footer className="site-footer">
          <p>
            Preview only. Accounts, official exams, and saved results are not
            connected.
          </p>
        </footer>
      </body>
    </html>
  );
}
