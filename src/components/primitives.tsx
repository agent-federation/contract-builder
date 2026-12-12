import { useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, Copy } from "lucide-react";

export const cn = (...parts: Array<string | false | null | undefined>): string =>
  parts.filter(Boolean).join(" ");

/** Typed cubic-bezier so Motion's `ease` prop type-checks. */
export const EASE_OUT: [number, number, number, number] = [0, 0, 0.2, 1];

/** Entrance motion that degrades to a plain fade under prefers-reduced-motion.
 *  Animates the full transform string (hardware-accelerated) rather than x/y. */
export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={
        reduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(14px)" }
      }
      whileInView={
        reduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }
      }
      viewport={{ once: true, margin: "-70px" }}
      transition={{ duration: reduce ? 0.2 : 0.45, ease: EASE_OUT, delay }}
    >
      {children}
    </motion.div>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">
      {children}
    </span>
  );
}

export function Section({
  id,
  eyebrow,
  title,
  lead,
  className,
  children,
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  lead?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section
      id={id}
      className={cn("scroll-mt-24 border-t border-hairline/60 py-16 md:py-24", className)}
    >
      <div className="mx-auto w-full max-w-6xl px-5 md:px-8">
        <Reveal>
          {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
          <h2 className="mt-3 font-heading text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
            {title}
          </h2>
          {lead ? (
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
              {lead}
            </p>
          ) : null}
        </Reveal>
        {children ? <div className="mt-10 md:mt-14">{children}</div> : null}
      </div>
    </section>
  );
}

export function Panel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-hairline/70 bg-surface/70 backdrop-blur-[2px]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("font-mono text-[12.5px] text-muted-foreground", className)}>
      {children}
    </span>
  );
}

export function CodeBlock({
  code,
  label,
  className,
}: {
  code: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={cn("overflow-hidden rounded-xl border border-hairline/70 bg-surface", className)}>
      <div className="flex items-center justify-between gap-3 border-b border-hairline/60 px-4 py-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
          {label ?? "shell"}
        </span>
        <button
          type="button"
          onClick={copy}
          className="btn flex cursor-pointer items-center gap-1.5 rounded-md border border-hairline/70 px-2.5 py-1 font-mono text-[11px] text-muted-foreground hover:border-accent hover:text-accent"
          aria-label="Copy code to clipboard"
        >
          {copied ? (
            <Check className="size-3.5" aria-hidden="true" />
          ) : (
            <Copy className="size-3.5" aria-hidden="true" />
          )}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-3.5">
        <code className="font-mono text-[12.5px] leading-relaxed text-foreground/90">{code}</code>
      </pre>
      <span role="status" className="sr-only">
        {copied ? "Code copied to clipboard" : ""}
      </span>
    </div>
  );
}
