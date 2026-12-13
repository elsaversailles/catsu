import type { Provider } from "@/lib/labs/types";

interface SitePreviewProps {
  title: string;
  tagline: string;
  siteUrl: string;
  provider: Provider;
  compact?: boolean;
}

export function SitePreview({
  title,
  tagline,
  siteUrl,
  provider,
  compact = false,
}: SitePreviewProps) {
  const accent = provider === "aws" ? "bg-amber-400" : "bg-sky-500";

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="size-2.5 rounded-full bg-slate-300" />
          <span className="size-2.5 rounded-full bg-slate-300" />
          <span className="size-2.5 rounded-full bg-slate-300" />
        </span>
        <span className="truncate rounded-md bg-white px-2 py-1 font-mono text-[11px] text-slate-500 ring-1 ring-slate-200">
          {siteUrl}
        </span>
      </div>
      <div className={compact ? "p-5" : "p-8 sm:p-10"}>
        <span className={`mb-4 block h-1.5 w-12 rounded-full ${accent}`} />
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
          My first cloud project
        </p>
        <h3
          className={`mt-2 font-semibold tracking-tight text-slate-950 ${
            compact ? "text-xl" : "text-3xl sm:text-4xl"
          }`}
        >
          {title || "Your page title"}
        </h3>
        <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">
          {tagline || "Your page description will appear here."}
        </p>
        {!compact && (
          <div className="mt-7 inline-flex rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white">
            Thanks for visiting
          </div>
        )}
      </div>
    </div>
  );
}
