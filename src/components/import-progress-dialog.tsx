"use client";
import { useEffect, useRef } from "react";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Asks whether work saved on this browser before sign-in should be added to the
 * account. Shown by `PortfolioProvider`, so it can appear on any page.
 */
export function ImportProgressDialog({
  projects,
  labs,
  busy,
  failed,
  onAdd,
  onSkip,
}: {
  projects: number;
  labs: number;
  busy: boolean;
  failed: boolean;
  onAdd: () => void;
  onSkip: () => void;
}) {
  const addRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    addRef.current?.focus();
  }, []);
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-[#142d4e]/40 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-progress-title"
        className="w-full max-w-md rounded-2xl border border-[#d7e2f2] bg-white p-6 shadow-[var(--td-shadow-float)]"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !busy) {
            onSkip();
          }
        }}
      >
        <h2 id="import-progress-title" className="font-display text-[20px] font-semibold text-[#111]">
          Add your saved work?
        </h2>
        <p className="mt-2 text-[15px] leading-6 text-[#4b607a]">
          We found work saved on this browser: {plural(projects, "finished project", "finished projects")} and{" "}
          {plural(labs, "lab", "labs")} in progress. Add it to your Google account?
        </p>
        {failed && (
          <p role="alert" className="mt-3 text-[14px] text-[#b3261e]">
            Couldn&apos;t add it to your account. Check your connection and try again.
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={onSkip}
            disabled={busy}
            className="inline-flex h-11 items-center rounded-full border border-[#d7e2f2] px-5 text-[15px] font-semibold text-[#142d4e] hover:border-[#2453d4] disabled:opacity-60"
          >
            Not now
          </button>
          <button
            ref={addRef}
            type="button"
            onClick={onAdd}
            disabled={busy}
            className="inline-flex h-11 items-center rounded-full bg-[#2453d4] px-5 text-[15px] font-semibold text-white hover:bg-[#1d42b0] disabled:opacity-60"
          >
            {busy ? "Adding…" : "Add to my account"}
          </button>
        </div>
      </div>
    </div>
  );
}