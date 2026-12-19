import { Link, useRouter } from "@tanstack/react-router";
import { Moon, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import { cn, formatDate, formatMoney, formatTime } from "@/lib/format";

export const THEME_KEY = "tiketku-theme";

/** Runs before paint so dark mode never flashes. */
export const themeScript = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.classList.add("dark")}}catch(e){}`;

export const ThemeToggle = ({ className }: { className?: string }) => {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);
  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      // Storage can be unavailable (private mode); the toggle still works.
    }
    setDark(next);
  };
  return (
    <button
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      className={cn(
        "text-ink-soft hover:bg-surface-2 hover:text-ink inline-flex size-9 items-center justify-center rounded-lg",
        className
      )}
      onClick={toggle}
      type="button"
    >
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
};

export const Logo = ({ className }: { className?: string }) => (
  <Link
    className={cn(
      "inline-flex items-center gap-2 text-lg font-bold",
      className
    )}
    to="/"
  >
    <svg aria-hidden className="text-accent h-6 w-8" viewBox="0 0 32 24">
      <path
        d="M3 2h26a1 1 0 0 1 1 1v5a4 4 0 0 0 0 8v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-5a4 4 0 0 0 0-8V3a1 1 0 0 1 1-1Z"
        fill="currentColor"
      />
      <path
        d="M21 5v14"
        stroke="var(--surface)"
        strokeDasharray="2 2"
        strokeWidth="1.5"
      />
    </svg>
    <span>
      Tiket<span className="text-accent">Ku</span>
    </span>
  </Link>
);

/**
 * Calls a server function with pending + error state and refreshes the
 * router afterwards so loaders re-run with the new data.
 */
export const useAction = <TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  options?: { invalidate?: boolean }
) => {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async (...args: TArgs): Promise<TResult | undefined> => {
      setPending(true);
      setError(null);
      try {
        const result = await fn(...args);
        if (options?.invalidate !== false) {
          await router.invalidate();
        }
        return result;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong.");
        return undefined;
      } finally {
        setPending(false);
      }
    },
    [fn, router, options?.invalidate]
  );
  return { run, pending, error, setError };
};

/** Date block used on the left of ticket stubs. */
export const DateBlock = ({ date }: { date: Date }) => {
  const d = new Date(date);
  const day = d.toLocaleDateString("en-GB", {
    day: "numeric",
    timeZone: "Asia/Jakarta",
  });
  const month = d.toLocaleDateString("en-GB", {
    month: "short",
    timeZone: "Asia/Jakarta",
  });
  return (
    <div className="bg-accent-soft text-accent flex w-14 shrink-0 flex-col items-center rounded-lg py-2">
      <span className="tabular text-2xl leading-none font-bold">{day}</span>
      <span className="text-xs font-medium">{month}</span>
    </div>
  );
};

/** The signature ticket stub: a main body, a tear line, and a stub. */
export const TicketStub = ({
  main,
  stub,
  className,
  cutAt = "72%",
}: {
  main: ReactNode;
  stub: ReactNode;
  className?: string;
  cutAt?: string;
}) => (
  <div
    className={cn("ticket flex", className)}
    style={{ "--cut-at": cutAt } as React.CSSProperties}
  >
    <div className="min-w-0 p-5" style={{ width: cutAt }}>
      {main}
    </div>
    <div className="ticket-tear flex flex-1 flex-col justify-center p-5">
      {stub}
    </div>
  </div>
);

export const EventWhen = ({ startsAt }: { startsAt: Date }) => (
  <span className="tabular">
    {formatDate(startsAt)}, {formatTime(startsAt)} WIB
  </span>
);

export const Price = ({
  amount,
  currency = "IDR",
  className,
}: {
  amount: number;
  currency?: string;
  className?: string;
}) => (
  <span className={cn("tabular font-semibold", className)}>
    {amount === 0 ? "Free" : formatMoney(amount, currency)}
  </span>
);
