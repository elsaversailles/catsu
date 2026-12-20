"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { AfterLabCard } from "@/components/after-lab-card";
import type { CompletedProject } from "@/lib/labs/types";
import { ChevronRightIcon } from "./icons";
import { Button, Card, KeyValue } from "./ui";

export function Breadcrumbs({ items }: { items: Array<{ label: string; onClick?: () => void }> }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-2">
      <ol className="flex flex-wrap items-center gap-1 text-[12.5px]">
        {items.map((item, index) => (
          <li key={`${item.label}-${index}`} className="flex items-center gap-1">
            {index > 0 && <ChevronRightIcon width={12} height={12} className="text-[#8b98aa]" />}
            {item.onClick ? (
              <button type="button" onClick={item.onClick} className="text-[#2453d4] hover:underline">
                {item.label}
              </button>
            ) : (
              <span aria-current="page" className="text-[#536780]">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">
      {children}
    </h1>
  );
}

export function FormSection({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card title={title} description={description} className="mt-4">
      <div className="space-y-5 border-t border-[#eef2f7] px-5 py-5">{children}</div>
    </Card>
  );
}

export function FormActions({ onCancel, submitLabel }: { onCancel: () => void; submitLabel: string }) {
  return (
    <div className="mt-5 flex justify-end gap-2">
      <Button onClick={onCancel}>Cancel</Button>
      <Button type="submit" variant="primary">
        {submitLabel}
      </Button>
    </div>
  );
}

export function CompletionView({ project }: { project: CompletedProject }) {
  const providerLabel = project.provider === "aws" ? "AWS" : "Microsoft Azure";
  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-[#b7dcc5] bg-[#e8f5ed] p-6">
        <p className="text-[12.5px] font-semibold text-[#007048]">Lab complete · {providerLabel}</p>
        <h1 className="mt-1 font-[family-name:var(--font-inter)] text-[24px] font-bold tracking-[-0.015em]">
          Your project page is ready.
        </h1>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-6 text-[#334a68]">
          We saved &ldquo;{project.projectTitle}&rdquo; to your portfolio in this
          browser. It&apos;s labeled as work done in a simulated environment.
        </p>
        {/*
          Background utilities use `!` on purpose. The AWS frame loads Cloudscape's
          normalize.css, which sets `a { background-color: transparent }` outside any
          CSS layer and so beats Tailwind's layered utilities.
        */}
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href="/portfolio"
            className="inline-flex h-12 items-center justify-center rounded-full bg-[#2453d4]! px-5 text-[15px] font-semibold text-white shadow-[0_10px_28px_-14px_rgba(36,83,212,0.8)] transition hover:bg-[#1d42b0]! focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2453d4]"
          >
            View my portfolio
          </Link>
          <Link
            href="/portfolio/preview"
            className="inline-flex h-12 items-center justify-center rounded-full border border-[#bfd0e7] bg-white! px-5 text-[15px] font-semibold text-[#142d4e] transition hover:border-[#2453d4] hover:text-[#1d42b0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2453d4]"
          >
            Preview project page
          </Link>
        </div>
      </section>
      <Card title="What you built">
        <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
          {project.resources.map((resource) => (
            <KeyValue key={resource.label} label={resource.label}>
              {resource.value}
            </KeyValue>
          ))}
        </dl>
      </Card>
      <div className="max-w-xl">
        <AfterLabCard provider={project.provider} />
      </div>
    </div>
  );
}
