"use client";

import Link from "next/link";
import { DownloadPdfButton } from "@/components/project-write-up";
import { SitePreview } from "@/components/site-preview";
import { usePortfolio } from "@/lib/portfolio-store";

const inputClass =
  "mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-950 shadow-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20";

export function PortfolioDashboard() {
  const {
    portfolio,
    hydrated,
    updateProfile,
    clearPortfolio,
  } = usePortfolio();

  if (!hydrated) {
    return (
      <div aria-busy="true" className="space-y-4">
        <div className="h-8 w-52 animate-pulse rounded bg-slate-200" />
        <div className="h-40 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  const count = portfolio.projects.length;
  const publishProgress = Math.min(100, Math.round((count / 3) * 100));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-teal-800">My portfolio</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">
            Turn completed labs into proof.
          </h1>
        </div>
        {count > 0 && (
          <Link
            href="/portfolio/preview"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-800"
          >
            Preview portfolio
          </Link>
        )}
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
        This is a local prototype. Your profile and projects are saved only in
        this browser. Public publishing and accounts come in the next slice.
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-950">
            Portfolio details
          </h2>
          <div className="mt-5 space-y-5">
            <div>
              <label
                htmlFor="display-name"
                className="text-sm font-semibold text-slate-800"
              >
                Display name
              </label>
              <input
                id="display-name"
                value={portfolio.profile.displayName}
                onChange={(event) =>
                  updateProfile({ displayName: event.target.value })
                }
                maxLength={60}
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="headline"
                className="text-sm font-semibold text-slate-800"
              >
                Headline
              </label>
              <input
                id="headline"
                value={portfolio.profile.headline}
                onChange={(event) =>
                  updateProfile({ headline: event.target.value })
                }
                maxLength={100}
                className={inputClass}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (
                window.confirm(
                  "Clear your local profile and all completed projects from this browser?",
                )
              ) {
                clearPortfolio();
              }
            }}
            className="mt-6 text-sm font-medium text-slate-500 underline decoration-slate-300 underline-offset-4 hover:text-rose-700"
          >
            Clear prototype data
          </button>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-950">
                Publishing progress
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                A published portfolio needs 3 completed projects. Keep this
                lab, then add Labs 2 and 3 when they arrive.
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-700">
              {count} / 3
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Projects completed toward publishing"
            aria-valuemin={0}
            aria-valuemax={3}
            aria-valuenow={Math.min(count, 3)}
            className="mt-5 h-2 overflow-hidden rounded-full bg-slate-200"
          >
            <div
              className="h-full rounded-full bg-teal-600"
              style={{ width: `${publishProgress}%` }}
            />
          </div>
          <div className="mt-6 rounded-xl bg-slate-50 p-4">
            <p className="text-sm font-semibold text-slate-800">
              {count === 0
                ? "Your first project is one lab away."
                : count < 3
                  ? "Good start. Your project page is already taking shape."
                  : "You have enough projects for a first published portfolio."}
            </p>
            <Link
              href="/labs/static-website"
              className="mt-3 inline-flex text-sm font-semibold text-teal-800 underline decoration-teal-400 underline-offset-4"
            >
              {count === 0 ? "Start Lab 1" : "Run the AWS or Azure version"}
              <span aria-hidden="true">&nbsp;→</span>
            </Link>
          </div>
        </section>
      </div>

      <section aria-labelledby="projects-heading">
        <h2
          id="projects-heading"
          className="text-xl font-semibold tracking-tight text-slate-950"
        >
          Completed projects
        </h2>
        {count === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="font-medium text-slate-800">No projects yet.</p>
            <p className="mt-2 text-sm text-slate-500">
              Complete Lab 1 and your project page will appear here
              automatically.
            </p>
            <Link
              href="/labs/static-website"
              className="mt-5 inline-flex rounded-full bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Build my first project
            </Link>
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            {portfolio.projects.map((project) => (
              <article
                key={project.id}
                className="grid gap-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-[minmax(0,1fr)_280px] md:p-6"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-teal-100 px-2.5 py-1 text-xs font-semibold text-teal-900">
                      {project.providerName}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                      Completed in a simulated environment
                    </span>
                  </div>
                  <h3 className="mt-4 text-xl font-semibold tracking-tight text-slate-950">
                    {project.projectTitle}
                  </h3>
                  <p className="mt-2 text-sm text-slate-500">
                    Lab {project.labNumber}: {project.labTitle} · Completed{" "}
                    {new Date(project.completedAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                  <dl className="mt-5 space-y-2 text-sm">
                    {project.resources.slice(0, 3).map((resource) => (
                      <div key={resource.label} className="flex gap-3">
                        <dt className="w-36 shrink-0 text-slate-500">
                          {resource.label}
                        </dt>
                        <dd className="break-all font-medium text-slate-800">
                          {resource.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-5 flex flex-wrap items-center gap-4">
                    <Link
                      href="/portfolio/preview"
                      className="inline-flex text-sm font-semibold text-teal-800 underline decoration-teal-400 underline-offset-4"
                    >
                      View project page <span aria-hidden="true">&nbsp;→</span>
                    </Link>
                    <DownloadPdfButton project={project} profile={portfolio.profile} />
                  </div>
                </div>
                <SitePreview
                  title={project.siteTitle}
                  tagline={project.tagline}
                  siteUrl={project.siteUrl}
                  provider={project.provider}
                  compact
                />
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
