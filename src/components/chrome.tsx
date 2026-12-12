import { Link, NavLink } from "react-router";
import { SiGithub } from "react-icons/si";
import { ArrowRight, ExternalLink, GitBranch, ShieldCheck } from "lucide-react";
import { cn } from "./primitives";

export const REPO_URL = "https://github.com/agent-federation/trust-aware-agent-gateway";
export const LIVE_URL = "https://gateway.zae.life";

export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden="true">
      <path
        d="M16 2.5 L27.5 9.2 V22.8 L16 29.5 L4.5 22.8 V9.2 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M16 10.5 V16 M16 16 L21 19"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="2.6" fill="currentColor" />
      <circle cx="21" cy="19" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "cursor-pointer rounded-md px-3 py-1.5 text-sm transition-colors duration-150",
    isActive
      ? "bg-surface-2/70 text-foreground"
      : "text-muted-foreground hover:text-foreground",
  );

export function Nav() {
  return (
    <header className="sticky top-0 z-50 border-b border-hairline/60 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-5 md:px-8">
        <Link
          to="/"
          className="flex cursor-pointer items-center gap-2.5 text-accent"
          aria-label="Trust-aware Agent Gateway — home"
        >
          <Mark />
          <span className="font-heading text-[15px] font-semibold tracking-tight text-foreground">
            Trust-aware Agent Gateway
          </span>
        </Link>

        <nav className="ml-auto hidden items-center gap-1 md:flex" aria-label="Main">
          <NavLink to="/" end className={navLinkClass}>
            Overview
          </NavLink>
          <NavLink to="/demo" className={navLinkClass}>
            Walkthrough
          </NavLink>
        </nav>

        <div className="ml-auto flex items-center gap-2 md:ml-3">
          <a
            href={LIVE_URL}
            target="_blank"
            rel="noreferrer noopener"
            className="btn hidden cursor-pointer items-center gap-1.5 rounded-md border border-hairline/70 px-3 py-1.5 text-sm text-muted-foreground hover:border-accent hover:text-accent lg:flex"
          >
            Live gateway
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer noopener"
            className="btn cursor-pointer rounded-md border border-hairline/70 p-2 text-muted-foreground hover:border-accent hover:text-accent"
            aria-label="Repository on GitHub"
          >
            <SiGithub className="size-4" aria-hidden="true" />
          </a>
          <Link
            to="/demo"
            className="btn flex cursor-pointer items-center gap-1.5 rounded-md bg-foreground px-3.5 py-1.5 text-sm font-medium text-background hover:bg-foreground/90"
          >
            Run walkthrough
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-hairline/60 bg-surface/40">
      <div className="mx-auto w-full max-w-6xl px-5 py-14 md:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5 text-accent">
              <Mark />
              <span className="font-heading text-base font-semibold tracking-tight text-foreground">
                Trust-aware Agent Gateway
              </span>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
              An MCP tool that evaluates a proposed delegation between agents and returns
              accepted, rejected or needs_review with source-labelled evidence.
            </p>
            <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground/80">
              Never invokes the target · never issues authority
            </p>
          </div>

          <div>
            <h3 className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              Project
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link
                  to="/demo"
                  className="cursor-pointer text-foreground/90 transition-colors duration-150 hover:text-accent"
                >
                  Interactive walkthrough
                </Link>
              </li>
              <li>
                <a
                  href={LIVE_URL}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="cursor-pointer text-foreground/90 transition-colors duration-150 hover:text-accent"
                >
                  Live hosted demo
                </a>
              </li>
              <li>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="cursor-pointer text-foreground/90 transition-colors duration-150 hover:text-accent"
                >
                  Repository
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              Track
            </h3>
            <div className="mt-4 space-y-3 text-sm text-muted-foreground">
              <p className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-accepted" aria-hidden="true" />
                Agent Stack 48 · Track 02
              </p>
              <p className="flex items-center gap-2">
                <GitBranch className="size-4 text-accent" aria-hidden="true" />
                MCP server · HTTP API · library
              </p>
              <p className="font-mono text-[11px] text-muted-foreground/80">
                Bun 1.4.2 · Apache-2.0
              </p>
            </div>
          </div>
        </div>

        <p className="mt-12 border-t border-hairline/50 pt-6 text-[12.5px] leading-relaxed text-muted-foreground/80">
          This site is a static walkthrough. The verdicts, checks, sources, diagnostics and
          policy shown were produced by <span className="font-mono">evaluateDelegation</span>;
          the decision id and the audit chain are recomputed in your browser from the recorded
          payload. Real Contract Builder and UIA processes run on the live gateway.
        </p>
      </div>
    </footer>
  );
}
