"use client";

import Link from "next/link";
import { DownloadPdfButton, ProjectWriteUpView } from "@/components/project-write-up";
import { SitePreview } from "@/components/site-preview";
import { usePortfolio } from "@/lib/portfolio-store";

export function PortfolioPreview() {
  const { portfolio, hydrated } = usePortfolio();

  if (!hydrated) {
    return (
      <div aria-busy="true" className="space-y-4">
        <div className="h-12 w-64 animate-pulse rounded bg-slate-200" />
        <div className="h-80 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  const { profile, projects } = portfolio;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/portfolio"
          className="text-sm font-medium text-slate-500 hover:text-slate-950"
        >
          ← Back to editor
        </Link>
        <span className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
          Local preview · not public yet
        </span>
      </div>

      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-200 bg-slate-950 px-6 py-10 text-white sm:px-10 sm:py-12">
          <div className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className="grid size-14 place-items-center rounded-2xl bg-teal-500 text-xl font-bold text-slate-950"
            >
              {profile.displayName.trim().charAt(0).toUpperCase() || "Y"}
            </span>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {profile.displayName || "Your name"}
              </h1>
              <p className="mt-1 text-sm text-slate-300 sm:text-base">
                {profile.headline || "Aspiring cloud professional"}
              </p>
            </div>
          </div>
          <p className="mt-6 max-w-2xl text-sm leading-6 text-slate-300">
            I&apos;m learning cloud fundamentals by building projects. Each
            page shows what I built, the choices I made, and what I would change
            in a production environment.
          </p>
        </header>

        <main className="px-6 py-8 sm:px-10 sm:py-10">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-xl font-semibold tracking-tight text-slate-950">
              Projects
            </h2>
            <span className="text-sm text-slate-500">
              {projects.length}{" "}
              {projects.length === 1 ? "project" : "projects"}
            </span>
          </div>

          {projects.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-slate-300 p-8 text-center">
              <p className="font-medium text-slate-800">
                Complete a lab to add your first project.
              </p>
              <Link
                href="/labs/static-website"
                className="mt-4 inline-flex rounded-full bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
              >
                Start Lab 1
              </Link>
            </div>
          ) : (
            <div className="mt-6 space-y-10">
              {projects.map((project) => (
                <article
                  key={project.id}
                  className="border-t border-slate-200 pt-8 first:border-t-0 first:pt-0"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                      {project.providerName}
                    </span>
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900">
                      Completed in a simulated environment
                    </span>
                  </div>
                  <h3 className="mt-4 text-2xl font-semibold tracking-tight text-slate-950">
                    {project.projectTitle}
                  </h3>
                  <p className="mt-2 text-sm text-slate-500">
                    Lab {project.labNumber}: {project.labTitle} · Completed{" "}
                    {new Date(project.completedAt).toLocaleDateString("en-US", {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>

                  <div className="mt-6">
                    <SitePreview
                      title={project.siteTitle}
                      tagline={project.tagline}
                      siteUrl={project.siteUrl}
                      provider={project.provider}
                    />
                  </div>

                  {project.writeUp ? (
                    <>
                      <div className="mt-6">
                        <DownloadPdfButton project={project} profile={profile} />
                      </div>
                      <div className="mt-7">
                        <section>
                          <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                            What I built
                          </h4>
                          <dl className="mt-3 space-y-3 text-sm">
                            {project.resources.map((resource) => (
                              <div
                                key={resource.label}
                                className="border-b border-slate-100 pb-3"
                              >
                                <dt className="text-slate-500">
                                  {resource.label}
                                </dt>
                                <dd className="mt-1 break-all font-medium text-slate-800">
                                  {resource.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </section>
                      </div>
                      <ProjectWriteUpView project={project} />
                    </>
                  ) : (
                  <div className="mt-7 grid gap-7 md:grid-cols-2">
                    <section>
                      <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                        What I built
                      </h4>
                      <dl className="mt-3 space-y-3 text-sm">
                        {project.resources.map((resource) => (
                          <div
                            key={resource.label}
                            className="border-b border-slate-100 pb-3"
                          >
                            <dt className="text-slate-500">
                              {resource.label}
                            </dt>
                            <dd className="mt-1 break-all font-medium text-slate-800">
                              {resource.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                    <div className="space-y-7">
                      <section>
                        <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                          A decision I made
                        </h4>
                        <p className="mt-3 text-sm leading-6 text-slate-700">
                          {project.rationale}
                        </p>
                      </section>
                      <section>
                        <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                          What I would change in production
                        </h4>
                        <p className="mt-3 text-sm leading-6 text-slate-700">
                          Put a CDN in front of the site for caching and
                          HTTPS, connect a custom domain, and turn on access
                          logging. I would also set a budget alert before using
                          a real account.
                        </p>
                      </section>
                      <section>
                        <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                          Exam topics covered
                        </h4>
                        <ul className="mt-3 space-y-2 text-sm text-slate-700">
                          {project.examTopics.map((topic) => (
                            <li key={topic} className="flex gap-2">
                              <span aria-hidden="true" className="text-teal-700">
                                ✓
                              </span>
                              {topic}
                            </li>
                          ))}
                        </ul>
                      </section>
                    </div>
                  </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </main>
        <footer className="border-t border-slate-200 bg-slate-50 px-6 py-5 text-center text-xs text-slate-500 sm:px-10">
          Built with Portfolio Labs. Project completion is recorded in this
          browser prototype, not verified on a public server yet.
        </footer>
      </div>
    </div>
  );
}
