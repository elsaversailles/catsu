"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo } from "react";
import { SERVICE_ICONS } from "@/components/lab-architecture";
import type { LabDefinition } from "@/lib/labs/catalog";
import type { LabId, Provider } from "@/lib/labs/types";
import { usePortfolio } from "@/lib/portfolio-store";

const PROVIDER_LABELS: Record<Provider, string> = { aws: "AWS", azure: "Azure" };

const baseCardClass =
  "group flex h-full flex-col overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700";
const openCardClass = `${baseCardClass} border-slate-200 hover:border-teal-400`;
const doneCardClass = `${baseCardClass} border-[#9fd5b6] hover:border-[#007048]`;

function CheckIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="m3 8.5 3.2 3.2L13 4.8" />
    </svg>
  );
}

function NumberBadge({ number }: { number: number }) {
  return (
    <span className="absolute left-4 top-4 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200">
      {String(number).padStart(2, "0")}
    </span>
  );
}

/** Which versions of the lab the learner has finished. Reads "Completed" when both are. */
function CompletedPill({ done }: { done: ReadonlySet<Provider> }) {
  const label = done.size === 2 ? "Completed" : `Completed on ${PROVIDER_LABELS[[...done][0]]}`;
  return (
    <span className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-full bg-[#e9f7ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#007048] ring-1 ring-[#9fd5b6]">
      <CheckIcon size={11} />
      {label}
    </span>
  );
}

/** The lab's two versions: the official AWS and Azure service icons side by side. A finished version gets a check. */
function ProviderArt({ labId, number, done }: { labId: LabId; number: number; done: ReadonlySet<Provider> }) {
  const icons = SERVICE_ICONS[labId];
  return (
    <div className="relative flex h-44 items-center justify-center gap-5 border-b pt-8 border-slate-200 bg-slate-50 bg-[radial-gradient(#d5deea_1px,transparent_1px)] bg-[length:12px_12px]">
      <NumberBadge number={number} />
      {done.size > 0 && <CompletedPill done={done} />}
      {(["aws", "azure"] as const).map((provider, index) => (
        <div key={provider} className="flex items-center gap-5">
          {index === 1 && (
            <span aria-hidden="true" className="rounded-full bg-slate-200/80 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
              or
            </span>
          )}
          <figure className="flex w-24 flex-col items-center gap-2">
            <span className="relative grid size-16 place-items-center rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 transition group-hover:scale-105">
              <Image src={icons[provider].src} alt={icons[provider].label} width={44} height={44} unoptimized />
              {done.has(provider) && (
                <span aria-hidden="true" className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-[#007048] text-white ring-2 ring-white">
                  <CheckIcon size={13} />
                </span>
              )}
            </span>
            <figcaption className="text-center text-[11px] font-medium leading-4 text-slate-500">
              {PROVIDER_LABELS[provider]}
              {done.has(provider) && <span className="sr-only"> (completed)</span>}
            </figcaption>
          </figure>
        </div>
      ))}
    </div>
  );
}

function Topics({ topics }: { topics: string }) {
  return (
    <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Topics">
      {topics.split(" · ").map((topic) => (
        <li key={topic} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
          {topic}
        </li>
      ))}
    </ul>
  );
}

const shortDuration = (duration: string) => duration.replace("About ", "").replace(" minutes", " min");

export function LabCard({ lab }: { lab: LabDefinition }) {
  const { portfolio, hydrated } = usePortfolio();
  // Until the saved portfolio is read, every lab shows as not done, so the first render matches the server's.
  const done = useMemo(
    () =>
      new Set<Provider>(
        hydrated ? portfolio.projects.filter((project) => project.labId === lab.id).map((project) => project.provider) : [],
      ),
    [hydrated, lab.id, portfolio.projects],
  );
  const finished = done.size > 0;

  return (
    <li>
      <Link href={`/labs/${lab.id}`} className={finished ? doneCardClass : openCardClass}>
        <ProviderArt labId={lab.id} number={lab.number} done={done} />
        <div className="flex flex-1 flex-col p-5">
          <h3 className="text-lg font-semibold leading-6 tracking-tight text-slate-950">{lab.title}</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">{lab.summary}</p>
          <Topics topics={lab.topics} />
          <div className="mt-auto flex items-center justify-between pt-5 text-sm">
            <span className="text-slate-500">{shortDuration(lab.duration)}</span>
            <span className="font-semibold text-teal-800">
              {finished ? "Redo lab" : "Start lab"} <span aria-hidden="true">→</span>
            </span>
          </div>
        </div>
      </Link>
    </li>
  );
}
