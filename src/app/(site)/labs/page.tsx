import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { SERVICE_ICONS } from "@/components/lab-architecture";
import { labsInWave, type LabDefinition } from "@/lib/labs/catalog";
import type { LabId } from "@/lib/labs/types";

export const metadata: Metadata = {
  title: "Labs",
  description:
    "Beginner and intermediate AWS and Azure portfolio labs: websites, identity, budgets, databases, serverless APIs, event pipelines, networking, CI/CD and troubleshooting.",
};

const cardClass =
  "group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-teal-400 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700";

function NumberBadge({ number }: { number: number }) {
  return (
    <span
      className="absolute left-4 top-4 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200"
    >
      {String(number).padStart(2, "0")}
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
            <span aria-hidden="true" className="rounded-full bg-slate-200/80 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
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

const WAVES: Array<{ wave: 1 | 2 | 3; label: string; title: string; body: string }> = [
  {
    wave: 1,
    label: "Wave 1 · Beginner",
    title: "Learn the core services",
    body: "One service at a time: storage, identity, budgets, databases, servers and high availability.",
  },
  {
    wave: 2,
    label: "Wave 2 · Intermediate",
    title: "Connect services into real systems",
    body: "Each lab links several services together, the way teams build production workloads.",
  },
  {
    wave: 3,
    label: "Wave 3 · Advanced",
    title: "Design for failure, scale and governance",
    body: "Multi-region resilience, streaming data, Kubernetes, landing zones and distributed transactions, with the trade-offs production teams make.",
  },
];

function LabCard({ lab }: { lab: LabDefinition }) {
  return (
    <li>
      <Link href={`/labs/${lab.id}`} className={cardClass}>
        <ProviderArt labId={lab.id} number={lab.number} />
        <div className="flex flex-1 flex-col p-5">
          <h3 className="text-lg font-semibold leading-6 tracking-tight text-slate-950">{lab.title}</h3>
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
  );
}

export default function LabsPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="max-w-3xl">
        <p className="text-sm font-semibold text-teal-800">Portfolio labs</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
          Build your way into cloud.
        </h1>
        <p className="mt-4 text-base leading-7 text-slate-600">
          Each simulated lab has an AWS version and a Microsoft Azure version. Finish one and its project page is
          added to your portfolio.
        </p>
      </div>

      {WAVES.map((group) => (
        <section key={group.wave} aria-labelledby={`wave-${group.wave}`} className="mt-12">
          <p className="text-sm font-semibold text-teal-800">{group.label}</p>
          <h2 id={`wave-${group.wave}`} className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
            {group.title}
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{group.body}</p>
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {labsInWave(group.wave).map((lab) => (
              <LabCard key={lab.id} lab={lab} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
