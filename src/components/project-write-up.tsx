"use client";

import { useEffect, useMemo, useState } from "react";
import { imageStore } from "@/lib/image-store";
import type { CompletedProject, PortfolioProfile } from "@/lib/labs/types";
import { pdfFileName, renderProjectPdf } from "@/lib/pdf/render";

function imageKeys(project: CompletedProject): string[] {
  return (project.writeUp?.sections ?? [])
    .map((section) => section.imageKey)
    .filter((key): key is string => Boolean(key));
}

async function loadImages(keys: string[]): Promise<Record<string, string>> {
  const entries = await Promise.all(keys.map(async (key) => [key, await imageStore.get(key)] as const));
  return Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => Boolean(entry[1])));
}

export function useProjectImages(project: CompletedProject): Record<string, string> {
  const keys = useMemo(() => imageKeys(project), [project]);
  const [images, setImages] = useState<Record<string, string>>({});
  const signature = keys.join("|");

  useEffect(() => {
    let cancelled = false;
    void loadImages(signature ? signature.split("|") : []).then((loaded) => {
      if (!cancelled) {
        setImages(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [signature]);

  return images;
}

export function DownloadPdfButton({
  project,
  profile,
  className = "",
  variant = "secondary",
}: {
  project: CompletedProject;
  profile: PortfolioProfile;
  className?: string;
  /** primary is the filled blue pill used for a card's main action. */
  variant?: "primary" | "secondary";
}) {
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");

  // Projects saved before write-ups existed have no answers to put in a PDF.
  if (!project.writeUp) {
    return (
      <span className="max-w-60 text-[12.5px] leading-5 text-[#536780]">
        No PDF for this project. It was saved before write-ups existed. Redo the lab to get one.
      </span>
    );
  }

  async function download() {
    setStatus("working");
    try {
      const images = await loadImages(imageKeys(project));
      const blob = await renderProjectPdf(project, profile, images);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = pdfFileName(project, profile);
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        onClick={() => void download()}
        disabled={status === "working"}
        className={`inline-flex min-h-10 items-center justify-center rounded-full px-4 text-sm font-semibold transition disabled:cursor-wait disabled:opacity-70 ${
          variant === "primary"
            ? "bg-[#2453d4] text-white hover:bg-[#1d42b0]"
            : "border border-[#bfd0e7] bg-white text-[#142d4e] hover:border-[#2453d4] hover:text-[#1d42b0]"
        } ${className}`}
      >
        {status === "working" ? "Preparing PDF..." : "Download PDF"}
      </button>
      {status === "error" && (
        <span role="alert" className="text-xs text-[#b52b3a]">
          The PDF couldn&apos;t be created. Try again.
        </span>
      )}
    </span>
  );
}

/** The write-up as it appears on the portfolio project page. */
export function ProjectWriteUpView({ project }: { project: CompletedProject }) {
  const images = useProjectImages(project);
  const writeUp = project.writeUp;
  if (!writeUp) {
    return null;
  }

  return (
    <div className="mt-8 space-y-8">
      <section>
        <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Introducing the project</h4>
        <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-700">{writeUp.intro}</p>
      </section>

      <section>
        <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Tools and concepts</h4>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Services I used: {writeUp.services.join(", ")}. Key concepts I practiced:{" "}
          {writeUp.concepts.join(", ")}.
        </p>
      </section>

      <section>
        <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Project reflection</h4>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          This project took me about {writeUp.minutes} {writeUp.minutes === 1 ? "minute" : "minutes"}.
        </p>
        <p className="mt-3 text-sm font-semibold text-slate-800">The most challenging part</p>
        <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700">{writeUp.hardest}</p>
        <p className="mt-3 text-sm font-semibold text-slate-800">The most rewarding part</p>
        <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700">{writeUp.rewarding}</p>
      </section>

      <ol className="space-y-8">
        {writeUp.sections.map((section, index) => {
          const image = section.imageKey ? images[section.imageKey] : undefined;
          return (
            <li key={section.taskId} className="border-t border-slate-200 pt-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">Step {index + 1}</p>
              <h4 className="mt-1 text-lg font-semibold tracking-tight text-slate-950">{section.heading}</h4>
              {image && (
                // Screenshots are data URLs from the browser's own storage, so next/image doesn't apply.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={image}
                  alt={`Screenshot: ${section.heading}`}
                  className="mt-4 w-full rounded-xl border border-slate-200"
                />
              )}
              <p className="mt-4 text-sm italic text-slate-500">{section.question}</p>
              <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-slate-700">{section.answer}</p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
