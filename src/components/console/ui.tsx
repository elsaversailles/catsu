import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
} from "react";
import { ErrorIcon, InfoCircleIcon, SuccessIcon, WarningIcon, CloseIcon } from "./icons";

type ButtonVariant = "primary" | "secondary" | "ghost" | "link" | "danger";

const variantClass: Record<ButtonVariant, string> = {
  primary:
    "bg-[#2453d4] text-white hover:bg-[#1d42b0] disabled:bg-[#e3eafb] disabled:text-[#8b98aa]",
  secondary:
    "border border-[#bfd0e7] bg-white text-[#142d4e] hover:border-[#2453d4] hover:text-[#1d42b0] disabled:border-[#e4ebf5] disabled:text-[#a7b2c2] disabled:hover:text-[#a7b2c2]",
  ghost:
    "text-[#4b607a] hover:bg-[#eef2f7] hover:text-[#142d4e] disabled:text-[#a7b2c2]",
  link: "px-0 text-[#2453d4] underline-offset-4 hover:underline disabled:text-[#a7b2c2]",
  danger:
    "bg-[#b52b3a] text-white hover:bg-[#9b2332] disabled:bg-[#f5dfe2] disabled:text-[#c99aa0]",
};

export function Button({
  variant = "secondary",
  className = "",
  children,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2453d4] disabled:cursor-not-allowed ${variantClass[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid size-8 shrink-0 place-items-center rounded-full border border-[#bfd0e7] bg-white text-[#142d4e] transition hover:border-[#2453d4] hover:text-[#1d42b0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2453d4] disabled:cursor-not-allowed disabled:border-[#e4ebf5] disabled:text-[#a7b2c2] ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function InfoTag({ children = "Info" }: { children?: ReactNode }) {
  return (
    <span className="ml-1.5 inline-flex rounded-full bg-[#edf3ff] px-1.5 py-0.5 align-middle text-[11px] font-semibold text-[#2453d4]">
      {children}
    </span>
  );
}

export function Card({
  title,
  count,
  description,
  actions,
  children,
  className = "",
  headingLevel = 2,
}: {
  title?: ReactNode;
  count?: number;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <section
      className={`rounded-xl border border-[#d7e2f2] bg-white ${className}`}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-4">
          <div className="min-w-0">
            {title && (
              <Heading className="font-[family-name:var(--font-inter)] text-[17px] font-bold leading-6 tracking-[-0.01em] text-[#142d4e]">
                {title}
                {count !== undefined && (
                  <span className="font-normal text-[#536780]"> ({count})</span>
                )}
              </Heading>
            )}
            {description && (
              <p className="mt-0.5 text-[13px] leading-5 text-[#4b607a]">
                {description}
              </p>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const alertStyles = {
  error: {
    box: "border-[#e9b9bf] bg-[#fff3f4] text-[#7a1d28]",
    icon: <ErrorIcon className="mt-0.5 text-[#b52b3a]" />,
    role: "alert" as const,
  },
  success: {
    box: "border-[#b7dcc5] bg-[#e8f5ed] text-[#0c4a2f]",
    icon: <SuccessIcon className="mt-0.5 text-[#007048]" />,
    role: "status" as const,
  },
  warning: {
    box: "border-[#f0d3a8] bg-[#fff2e4] text-[#80481b]",
    icon: <WarningIcon className="mt-0.5 text-[#b0661f]" />,
    role: "status" as const,
  },
  info: {
    box: "border-[#bfd0e7] bg-[#edf3ff] text-[#142d4e]",
    icon: <InfoCircleIcon className="mt-0.5 text-[#2453d4]" />,
    role: "status" as const,
  },
};

export function Alert({
  kind,
  title,
  children,
  action,
  onDismiss,
}: {
  kind: keyof typeof alertStyles;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
}) {
  const style = alertStyles[kind];
  return (
    <div
      role={style.role}
      className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-[13px] leading-5 ${style.box}`}
    >
      {style.icon}
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5" : ""}>{children}</div>}
      </div>
      {action}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="grid size-6 place-items-center rounded-full opacity-70 hover:bg-black/5 hover:opacity-100"
        >
          <CloseIcon width={14} height={14} />
        </button>
      )}
    </div>
  );
}

export function Field({
  id,
  label,
  description,
  error,
  children,
}: {
  id: string;
  label: ReactNode;
  description?: ReactNode;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-[#142d4e]">
        {label}
      </label>
      {description && (
        <p id={`${id}-description`} className="mt-0.5 text-[12.5px] leading-5 text-[#536780]">
          {description}
        </p>
      )}
      <div className="mt-1.5">{children}</div>
      {error && (
        <p
          id={`${id}-error`}
          className="mt-1.5 flex items-start gap-1.5 text-[12.5px] leading-5 text-[#b52b3a]"
        >
          <ErrorIcon width={14} height={14} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

export const inputClass =
  "block h-8 w-full rounded-md border border-[#8e8e97] bg-white px-2.5 text-[13.5px] text-[#142d4e] outline-none placeholder:text-[#8b98aa] focus:border-[#2453d4] focus:ring-2 focus:ring-[#2453d4]/20 aria-[invalid=true]:border-[#b52b3a]";

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={inputClass} {...props} />;
}

export function KeyValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12.5px] font-semibold text-[#536780]">{label}</dt>
      <dd className="mt-0.5 break-words text-[13.5px] text-[#142d4e]">{children}</dd>
    </div>
  );
}

export function StatusPill({
  tone,
  children,
}: {
  tone: "on" | "off" | "warn" | "neutral";
  children: ReactNode;
}) {
  const tones = {
    on: "bg-[#e8f5ed] text-[#007048]",
    off: "bg-[#eef2f7] text-[#4b607a]",
    warn: "bg-[#fff2e4] text-[#80481b]",
    neutral: "bg-[#edf3ff] text-[#1d42b0]",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
