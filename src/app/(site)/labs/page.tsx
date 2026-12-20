import type { Metadata } from "next";
import { LabCard } from "@/components/lab-card";
import { labsInWave } from "@/lib/labs/catalog";

export const metadata: Metadata = {
  title: "Labs",
  description:
    "Beginner and intermediate AWS and Azure portfolio labs: websites, identity, budgets, databases, serverless APIs, event pipelines, networking, CI/CD and troubleshooting.",
};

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
