import { useHydrated } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CircleDashed,
  Clock,
  Info,
  XCircle,
} from "lucide-react";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  Ref,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { useId } from "react";
import { cn, humanize } from "@/lib/format";
import type { Tone } from "@/lib/status";
import { STATUS_TONE } from "@/lib/status";

/* ------------------------------------------------------------------ */
/* Buttons                                                             */
/* ------------------------------------------------------------------ */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const buttonStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-accent-ink hover:bg-accent-hover disabled:opacity-50",
  secondary:
    "border border-line bg-surface text-ink hover:border-ink-soft disabled:opacity-50",
  ghost: "text-ink-soft hover:bg-surface-2 hover:text-ink disabled:opacity-50",
  danger:
    "border border-danger/40 bg-surface text-danger hover:bg-danger-soft disabled:opacity-50",
};

export const buttonClass = (
  variant: ButtonVariant = "primary",
  size: "sm" | "md" = "md"
) =>
  cn(
    "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed",
    size === "sm" ? "h-8 px-3 text-sm" : "h-10 px-4 text-[15px]",
    buttonStyles[variant]
  );

export const Button = ({
  className,
  variant = "primary",
  size = "md",
  pending,
  children,
  type,
  ref,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "sm" | "md";
  pending?: boolean;
} & { ref?: Ref<HTMLButtonElement> }) => {
  // Buttons stay disabled until React hydrates, so an early click can never
  // fall through to a native form submission.
  const hydrated = useHydrated();
  return (
    <button
      {...props}
      className={cn(buttonClass(variant, size), className)}
      data-hydrated={hydrated ? "" : undefined}
      disabled={!hydrated || pending || props.disabled}
      ref={ref}
      type={type ?? "button"}
    >
      {pending ? (
        <span
          aria-hidden
          className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      ) : null}
      {children}
    </button>
  );
};
Button.displayName = "Button";

/* ------------------------------------------------------------------ */
/* Form controls                                                       */
/* ------------------------------------------------------------------ */

const controlClass =
  "w-full rounded-lg border border-line bg-surface px-3 text-ink placeholder:text-ink-soft/70 focus:border-accent focus:outline-none aria-invalid:border-danger";

export const Input = ({
  className,
  ref,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  ref?: Ref<HTMLInputElement>;
}) => (
  <input className={cn(controlClass, "h-10", className)} ref={ref} {...props} />
);
Input.displayName = "Input";

export const Select = ({
  className,
  children,
  ref,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  ref?: Ref<HTMLSelectElement>;
}) => (
  <select
    className={cn(controlClass, "h-10 pr-8", className)}
    ref={ref}
    {...props}
  >
    {children}
  </select>
);
Select.displayName = "Select";

export const Textarea = ({
  className,
  ref,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  ref?: Ref<HTMLTextAreaElement>;
}) => (
  <textarea
    className={cn(controlClass, "min-h-24 py-2", className)}
    ref={ref}
    {...props}
  />
);
Textarea.displayName = "Textarea";

/** Label + control + hint/error. The control receives id and aria props. */
export const Field = ({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: (props: {
    id: string;
    "aria-invalid"?: boolean;
    "aria-describedby"?: string;
  }) => ReactNode;
  className?: string;
}) => {
  const id = useId();
  const describedBy = error || hint ? `${id}-desc` : undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label className="text-ink text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
      })}
      {error ? (
        <p
          className="text-danger flex items-center gap-1.5 text-sm"
          id={describedBy}
        >
          <XCircle aria-hidden className="size-3.5 shrink-0" />
          {error}
        </p>
      ) : null}
      {!error && hint ? (
        <p className="text-ink-soft text-sm" id={describedBy}>
          {hint}
        </p>
      ) : null}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Status                                                              */
/* ------------------------------------------------------------------ */

const toneStyles: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink-soft",
  info: "bg-accent-soft text-accent",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

const toneIcons: Record<Tone, LucideIcon> = {
  neutral: CircleDashed,
  info: Info,
  success: CheckCircle2,
  warning: Clock,
  danger: XCircle,
};

/** Colour is never the only signal: every badge carries an icon and text. */
export const StatusBadge = ({
  code,
  label,
  tone,
}: {
  code: string;
  label?: string;
  tone?: Tone;
}) => {
  const t = tone ?? STATUS_TONE[code] ?? "neutral";
  const Icon = code === "CANCELLED" ? Ban : toneIcons[t];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        toneStyles[t]
      )}
      data-status={code}
    >
      <Icon aria-hidden className="size-3.5" />
      {label ?? humanize(code)}
    </span>
  );
};

const noticeIcons: Record<Tone, LucideIcon> = {
  neutral: Info,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: AlertTriangle,
};

export const Notice = ({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  className?: string;
}) => {
  const Icon = noticeIcons[tone];
  return (
    <div
      className={cn(
        "flex gap-3 rounded-xl px-4 py-3 text-sm",
        toneStyles[tone],
        className
      )}
      role={tone === "danger" ? "alert" : "status"}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="flex flex-col gap-0.5">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className="text-ink">{children}</div> : null}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

export const Panel = ({
  children,
  className,
  title,
  description,
  actions,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
  description?: string;
  actions?: ReactNode;
}) => (
  <section
    className={cn("border-line bg-surface rounded-xl border", className)}
  >
    {title ? (
      <header className="border-line flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {description ? (
            <p className="text-ink-soft text-sm">{description}</p>
          ) : null}
        </div>
        {actions}
      </header>
    ) : null}
    <div className="p-5">{children}</div>
  </section>
);

export const PageHeader = ({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold sm:text-[28px]">{title}</h1>
      {description ? <p className="text-ink-soft mt-1">{description}</p> : null}
    </div>
    {actions ? <div className="flex gap-2">{actions}</div> : null}
  </div>
);

export const EmptyState = ({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) => (
  <div className="border-line flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center">
    <p className="font-semibold">{title}</p>
    {children ? (
      <div className="text-ink-soft max-w-md text-sm">{children}</div>
    ) : null}
  </div>
);

export const Table = ({
  head,
  children,
  className,
}: {
  head: ReactNode[];
  children: ReactNode;
  className?: string;
}) => (
  <div className={cn("overflow-x-auto", className)}>
    <table className="w-full border-collapse text-left text-sm">
      <thead>
        <tr className="border-line text-ink-soft border-b">
          {head.map((h, i) => (
            <th
              className="px-3 py-2 font-medium whitespace-nowrap"
              // biome-ignore lint/suspicious/noArrayIndexKey: header cells are static and never reorder
              key={i}
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="[&>tr]:border-line [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-top [&>tr]:border-b [&>tr:last-child]:border-0">
        {children}
      </tbody>
    </table>
  </div>
);

export const Stat = ({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}) => (
  <div className="border-line bg-surface flex flex-col gap-1 rounded-xl border p-4">
    <p className="text-ink-soft text-sm">{label}</p>
    <p className="tabular text-2xl font-bold">{value}</p>
    {note ? <p className="text-ink-soft text-xs">{note}</p> : null}
  </div>
);

/** Horizontal bar used by reports and the data quality dashboard. */
export const Bar = ({
  value,
  max,
  tone = "info",
}: {
  value: number;
  max: number;
  tone?: Tone;
}) => {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  const fill: Record<Tone, string> = {
    neutral: "bg-ink-soft",
    info: "bg-accent",
    success: "bg-success",
    warning: "bg-warning",
    danger: "bg-danger",
  };
  return (
    <div className="bg-surface-2 h-2 w-full overflow-hidden rounded-full">
      <div
        className={cn("h-full rounded-full", fill[tone])}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
};
