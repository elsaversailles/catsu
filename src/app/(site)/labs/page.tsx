import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { SERVICE_ICONS } from "@/components/lab-architecture";
import { LABS } from "@/lib/labs/catalog";
import type { LabId } from "@/lib/labs/types";

export const metadata: Metadata = {
  title: "Wave 1 labs",
  description:
    "Six beginner AWS and Azure portfolio labs: websites, identity, budgets, databases, servers and high availability.",
};

const cardClass =
  "group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-teal-400 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700";

function NumberBadge({ number }: { number: number }) {
  return (
    <span
      className="absolute left-4 top-4 rounded-full bg-white px-2.5 py-1 font-mono text-xs font-semibold text-slate-700 ring-1 ring-slate-200"
    >
      Lab {String(number).padStart(2, "0")}
    </span>
  );
}

/** The lab's two versions: the official AWS and Azure service icons side by side. */
function ProviderArt({ labId, number }: { labId: LabId; number: number }) {
  const icons = SERVICE_ICONS[labId];
  return (
    <div className="relative flex h-44 items-center justify-center gap-5 border-b pt-8 border-slate-200 bg-slate-50 bg-[radial-gradient(#d5deea_1px,transparent_1px)] bg-[length:12px_12px]">
      <NumberBadge number={number} />
      {(["aws", "azure"] as const).map((provider, index) => (
        <div key={provider} className="flex items-center gap-5">
          {index === 1 && (
            <span aria-hidden="true" className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              or
            </span>
          )}
          <figure className="flex w-24 flex-col items-center gap-2">
            <span className="grid size-16 place-items-center rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 transition group-hover:scale-105">
              <Image src={icons[provider].src} alt={icons[provider].label} width={44} height={44} unoptimized />
            </span>
            <figcaption className="text-center text-[11px] font-medium leading-4 text-slate-500">
              {provider === "aws" ? "AWS" : "Azure"}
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

export default function LabsPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="max-w-3xl">
        <p className="text-sm font-semibold text-teal-800">Wave 1 · Basic portfolio labs</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
          Build your way into cloud.
        </h1>
        <p className="mt-4 text-base leading-7 text-slate-600">
          Each simulated lab has an AWS version and a Microsoft Azure version. Finish one and its project page is
          added to your portfolio.
        </p>
      </div>

      <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {LABS.map((lab) => (
          <li key={lab.id}>
            <Link href={`/labs/${lab.id}`} className={cardClass}>
              <ProviderArt labId={lab.id} number={lab.number} />
              <div className="flex flex-1 flex-col p-5">
                <h2 className="text-lg font-semibold leading-6 tracking-tight text-slate-950">{lab.title}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">{lab.summary}</p>
                <Topics topics={lab.topics} />
                <div className="mt-auto flex items-center justify-between pt-5 text-sm">
                  <span className="text-slate-500">{shortDuration(lab.duration)}</span>
                  <span className="font-semibold text-teal-800">
                    Start lab <span aria-hidden="true">→</span>
                  </span>
                </div>
              </div>
            </Link>
          </li>
        ))}

      </ul>

    </div>
  );
}
