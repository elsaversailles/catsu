"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { DownloadPdfButton } from "@/components/project-write-up";
import { ProjectVisual } from "@/components/project-visual";
import type { CompletedProject } from "@/lib/labs/types";
import { usePortfolio, usePortfolioSync } from "@/lib/portfolio-store";

/** Projects needed before a portfolio can be published. */
const GOAL = 3;

const card = "rounded-2xl border border-[#d7e2f2] bg-white shadow-[var(--td-shadow-lift)]";

const inputClass =
  "mt-2 block h-12 w-full rounded-xl border border-[#d7e2f2] bg-[#f8fafd] px-4 text-[15px] text-[#142d4e] outline-none transition placeholder:text-[#8b98aa] hover:border-[#bfd0e7] focus:border-[#2453d4] focus:bg-white focus:ring-4 focus:ring-[#2453d4]/20";

const pillPrimary =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#2453d4] px-5 text-[15px] font-semibold text-white shadow-[0_10px_28px_-14px_rgba(36,83,212,0.8)] transition hover:bg-[#1d42b0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2453d4]";

const pillSecondary =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full border border-[#d7e2f2] bg-white px-5 text-[15px] font-semibold text-[#142d4e] transition hover:border-[#2453d4] hover:text-[#1d42b0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2453d4]";

function Arrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  );
}

function SectionTitle({ id, children, aside }: { id?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <h2 id={id} className="font-display text-[26px] font-semibold leading-tight tracking-[-0.03em] text-[#111]">
        {children}
      </h2>
      {aside}
    </div>
  );
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** A completed project, styled like the practice-exam cards on tutorialsdojo.ai. */
function ProjectCard({ project, profile }: { project: CompletedProject; profile: Parameters<typeof DownloadPdfButton>[0]["profile"] }) {
  const aws = project.provider === "aws";
  return (
    <article className={`${card} flex flex-col overflow-hidden`}>
      <div
        className={`relative flex flex-1 items-center border-b border-[#d7e2f2] px-6 pb-6 pt-12 ${
          aws ? "bg-[linear-gradient(180deg,#fff3e2_0%,#fffaf3_100%)]" : "bg-[linear-gradient(180deg,#e6efff_0%,#f5f8ff_100%)]"
        }`}
      >
        <span className="absolute left-4 top-4 inline-flex items-center rounded-md bg-[#142d4e] px-2 py-1 text-[12px] font-semibold text-white">
          {project.providerName}
        </span>
        <div className="mx-auto w-full max-w-[420px]">
          <ProjectVisual project={project} compact />
        </div>
      </div>

      <div className="flex flex-col p-6">
        <h3 className="font-display text-[19px] font-semibold leading-snug tracking-[-0.02em] text-[#111]">
          {project.projectTitle}
        </h3>
        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13.5px] text-[#4b607a]">
          <span className="rounded-md border border-[#d7e2f2] bg-white px-1.5 py-0.5 font-mono text-[12px] text-[#142d4e]">
            LAB-{String(project.labNumber).padStart(2, "0")}
          </span>
          <span>{project.labTitle}</span>
          <span aria-hidden="true">·</span>
          <span>{formatDate(project.completedAt)}</span>
        </div>

        <dl className="mt-5 space-y-2 border-t border-[#eef2f7] pt-4 text-[13.5px]">
          {project.resources.slice(0, 3).map((resource) => (
            <div key={resource.label} className="flex gap-3">
              <dt className="w-32 shrink-0 text-[#536780]">{resource.label}</dt>
              <dd className="min-w-0 break-words font-medium text-[#142d4e]">{resource.value}</dd>
            </div>
          ))}
        </dl>

        <p className="mt-4 inline-flex items-center gap-1.5 text-[12.5px] text-[#536780]">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-[#e0892d]" />
          Completed in a simulated environment
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-6">
          <Link
            href="/portfolio/preview"
            className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#2453d4] hover:text-[#1d42b0]"
          >
            View project page <Arrow />
          </Link>
          <DownloadPdfButton project={project} profile={profile} variant="primary" />
        </div>
      </div>
    </article>
  );
}

export function PortfolioDashboard() {
  const { portfolio, hydrated, updateProfile, clearPortfolio } = usePortfolio();
  const { unclaimed, syncError, openImport, retry } = usePortfolioSync();
  const [undoState, setUndoState] = useState<{
    undo: () => boolean;
    timeoutId: ReturnType<typeof setTimeout>;
  } | null>(null);

  const handleClearData = useCallback(() => {
    if (window.confirm("Clear your local profile and all completed projects from this browser?")) {
      const result = clearPortfolio();
      if (result.cleared) {
        const timeoutId = setTimeout(() => {
          setUndoState(null);
        }, 8000);
        setUndoState({ undo: result.undo, timeoutId });
      }
    }
  }, [clearPortfolio]);

  const handleUndo = useCallback(() => {
    if (undoState) {
      clearTimeout(undoState.timeoutId);
      undoState.undo();
      setUndoState(null);
    }
  }, [undoState]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (undoState) {
        clearTimeout(undoState.timeoutId);
      }
    };
  }, [undoState]);

  if (!hydrated) {
    return (
      <div aria-busy="true" className="space-y-6">
        <div className="h-14 w-80 max-w-full animate-pulse rounded-xl bg-[#e3eafb]" />
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-2xl bg-[#eef2f7]" />
          <div className="h-64 animate-pulse rounded-2xl bg-[#e3eafb]" />
        </div>
      </div>
    );
  }

  const count = portfolio.projects.length;
  const done = Math.min(count, GOAL);
  const nextHref = count === 0 ? "/labs/static-website" : "/labs";

  return (
    <div className="space-y-14">
      {/* Undo toast notification */}
      {undoState && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[#d7e2f2] bg-white px-4 py-3 text-[15px] font-medium text-[#142d4e] shadow-[var(--td-shadow-float)]"
        >
          <span>Portfolio cleared.</span>
          <button
            type="button"
            onClick={handleUndo}
            className="rounded-full bg-[#2453d4] px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-[#1d42b0]"
          >
            Undo
          </button>
        </div>
      )}
      {(syncError || unclaimed) && (
        <div role="status" className="space-y-2 rounded-xl border border-[#bfd0e7] bg-[#edf3ff] px-4 py-3 text-[14px] text-[#142d4e]">
          {syncError && (
            <p>
              Not saved to your account yet.{" "}
              <button type="button" onClick={retry} className="font-semibold text-[#2453d4] hover:underline">
                Retry
              </button>
            </p>
          )}
          {unclaimed && (
            <p>
              You have work from before you signed in.{" "}
              <button type="button" onClick={openImport} className="font-semibold text-[#2453d4] hover:underline">
                Add it to your account
              </button>
            </p>
          )}
        </div>
      )}
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-3xl">
          <p className="text-[14px] font-semibold text-[#2453d4]">My portfolio</p>
          <h1 className="mt-3 font-display text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] text-[#111] sm:text-[52px]">
            Turn completed labs into proof.
          </h1>
          <p className="mt-4 text-[17px] leading-7 text-[#4b607a]">
            Every lab you finish becomes a project page and a PDF write-up you can share with employers.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/labs" className={pillSecondary}>
            Browse labs
          </Link>
          {count > 0 && (
            <Link href="/portfolio/preview" className={pillPrimary}>
              Preview portfolio <Arrow />
            </Link>
          )}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.25fr]">
        <section aria-labelledby="details-heading" className={`${card} p-7`}>
          <h2 id="details-heading" className="font-display text-[21px] font-semibold tracking-[-0.02em] text-[#111]">
            Portfolio details
          </h2>
          <p className="mt-1.5 text-[14px] text-[#536780]">Shown at the top of your portfolio and on every PDF.</p>
          <div className="mt-6 space-y-5">
            <div>
              <label htmlFor="display-name" className="text-[14px] font-semibold text-[#142d4e]">
                Display name
              </label>
              <input
                id="display-name"
                value={portfolio.profile.displayName}
                onChange={(event) => updateProfile({ displayName: event.target.value })}
                maxLength={60}
                placeholder="e.g. Ana Cruz"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="headline" className="text-[14px] font-semibold text-[#142d4e]">
                Headline
              </label>
              <input
                id="headline"
                value={portfolio.profile.headline}
                onChange={(event) => updateProfile({ headline: event.target.value })}
                maxLength={100}
                placeholder="e.g. Aspiring cloud engineer"
                className={inputClass}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleClearData}
            className="mt-6 text-[13.5px] font-medium text-[#536780] underline decoration-[#bfd0e7] underline-offset-4 hover:text-[#b52b3a]"
          >
            Clear prototype data
          </button>
        </section>

        {/* The dark card, like the featured exam card on tutorialsdojo.ai. */}
        <section
          aria-labelledby="progress-heading"
          className="relative overflow-hidden rounded-2xl bg-[linear-gradient(155deg,#2453d4_0%,#1c3f9e_32%,#142d4e_70%,#0b1b32_100%)] p-7 text-white shadow-[0_24px_48px_-24px_rgba(11,27,50,0.7)]"
        >
          <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-[#6c93df]/25 blur-3xl" />
          <div className="relative">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="progress-heading" className="font-display text-[21px] font-semibold tracking-[-0.02em]">
                  Publishing progress
                </h2>
                <p className="mt-1.5 max-w-md text-[14px] leading-6 text-white/75">
                  A published portfolio needs {GOAL} completed projects. Each lab you finish, on AWS or Azure, adds one.
                </p>
              </div>
              <p className="shrink-0 text-right font-display leading-none">
                <span className="text-[44px] font-semibold tracking-[-0.04em]">{done}</span>
                <span className="text-[20px] font-medium text-white/60"> / {GOAL}</span>
              </p>
            </div>

            <ol
              role="progressbar"
              aria-label="Projects completed toward publishing"
              aria-valuemin={0}
              aria-valuemax={GOAL}
              aria-valuenow={done}
              className="mt-7 grid grid-cols-3 gap-2"
            >
              {Array.from({ length: GOAL }, (_, index) => (
                <li key={index}>
                  <span className={`block h-2 rounded-full ${index < done ? "bg-white" : "bg-white/20"}`} />
                  <span className={`mt-2 block text-[12px] font-medium ${index < done ? "text-white" : "text-white/55"}`}>
                    Project {index + 1}
                  </span>
                </li>
              ))}
            </ol>

            <div className="mt-7 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/15 bg-white/[0.07] p-4">
              <p className="text-[14.5px] font-semibold">
                {count === 0
                  ? "Your first project is one lab away."
                  : count < GOAL
                    ? "Good start. Your project page is already taking shape."
                    : "You have enough projects for a first published portfolio."}
              </p>
              <Link
                href={nextHref}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-[14px] font-semibold text-[#142d4e] shadow-[0_10px_28px_-12px_rgba(4,12,32,0.55)] transition hover:bg-[#edf3ff]"
              >
                {count === 0 ? "Start Lab 1" : "Pick your next lab"} <Arrow />
              </Link>
            </div>
          </div>
        </section>
      </div>

      <section aria-labelledby="projects-heading">
        <SectionTitle
          id="projects-heading"
          aside={
            count > 0 && (
              <span className="rounded-full bg-[#142d4e] px-2.5 py-0.5 text-[13px] font-semibold text-white">{count}</span>
            )
          }
        >
          Completed projects
        </SectionTitle>
        {count === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-[#bfd0e7] bg-[linear-gradient(180deg,#f5f8ff_0%,#ffffff_100%)] px-6 py-12 text-center">
            <p className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[#111]">No projects yet</p>
            <p className="mx-auto mt-2 max-w-md text-[15px] leading-6 text-[#4b607a]">
              Complete Lab 1 and your project page will appear here automatically.
            </p>
            <Link href="/labs/static-website" className={`${pillPrimary} mt-6`}>
              Build my first project <Arrow />
            </Link>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            {portfolio.projects.map((project) => (
              <ProjectCard key={project.id} project={project} profile={portfolio.profile} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
