import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Wave 1 labs",
  description:
    "Beginner AWS and Azure portfolio labs, starting with a static website.",
};

const labs = [
  {
    number: 1,
    title: "Host a static website",
    description:
      "Create object storage, upload a page, and choose the right access and storage option.",
    topics: "Object storage · Security · Storage tiers",
    duration: "30 min",
    href: "/labs/static-website",
  },
  {
    number: 2,
    title: "Lock down a new cloud account",
    description:
      "Protect the root user, add MFA, and give a user only the access they need.",
    topics: "Identity · MFA · Least privilege",
    duration: "40 min",
  },
  {
    number: 3,
    title: "Launch and right-size a virtual server",
    description:
      "Pick a server size for a small business and compare the ways to pay for it.",
    topics: "Compute · Networking · Pricing",
    duration: "45 min",
  },
  {
    number: 4,
    title: "Set a budget and stop surprise bills",
    description:
      "Build the cost controls a small team needs and explain what happens at the limit.",
    topics: "Budgets · Tags · Cost controls",
    duration: "35 min",
  },
  {
    number: 5,
    title: "Explain high availability",
    description:
      "Place a web app across failure zones and see what keeps running when one fails.",
    topics: "Regions · Availability zones · Scaling",
    duration: "45 min",
  },
  {
    number: 6,
    title: "Deploy your portfolio to your own Vercel account",
    description:
      "Export the portfolio you built here, put it on GitHub, and deploy it to a site you own. A custom domain is optional.",
    topics: "Git · Deployment · DNS",
    duration: "45 to 60 min",
    optional: true,
  },
];

export default function LabsPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="max-w-3xl">
        <p className="text-sm font-semibold text-teal-800">
          Wave 1 · Basic portfolio labs
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
          Build your way into cloud.
        </h1>
        <p className="mt-4 text-base leading-7 text-slate-600">
          Each simulated lab has an AWS version and a Microsoft Azure version.
          Finish one and its project page is added to your portfolio. Lab 1 is
          ready now.
        </p>
      </div>

      <div className="mt-10 space-y-4">
        {labs.map((lab) => {
          const available = Boolean(lab.href);
          return (
            <article
              key={lab.number}
              className={`rounded-2xl border p-5 sm:p-6 ${
                available
                  ? "border-teal-300 bg-white shadow-sm"
                  : "border-slate-200 bg-slate-50/70"
              }`}
            >
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <span
                  aria-hidden="true"
                  className={`grid size-12 shrink-0 place-items-center rounded-xl font-mono text-sm font-semibold ${
                    available
                      ? "bg-teal-700 text-white"
                      : "bg-slate-200 text-slate-500"
                  }`}
                >
                  {String(lab.number).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold tracking-tight text-slate-950">
                      {lab.title}
                    </h2>
                    {lab.optional && (
                      <span className="rounded-full bg-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600">
                        Optional · real deployment
                      </span>
                    )}
                    {!available && !lab.optional && (
                      <span className="rounded-full bg-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600">
                        Coming next
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {lab.description}
                  </p>
                  <p className="mt-3 text-xs font-medium text-slate-500">
                    {lab.topics} · {lab.duration}
                  </p>
                </div>
                <div className="shrink-0">
                  {lab.href ? (
                    <Link
                      href={lab.href}
                      className="inline-flex min-h-11 items-center justify-center rounded-full bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
                    >
                      Start lab
                    </Link>
                  ) : (
                    <span className="inline-flex min-h-11 items-center rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-400">
                      Not available yet
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <p className="mt-8 text-sm leading-6 text-slate-500">
        Labs 1 to 5 run entirely in the simulator. Lab 6 uses your own Vercel
        account, and a custom domain costs extra. That makes it optional, not a
        requirement for publishing.
      </p>
    </div>
  );
}
