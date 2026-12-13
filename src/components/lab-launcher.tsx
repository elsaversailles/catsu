"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { STATIC_WEBSITE_LAB } from "@/lib/labs/static-website";
import type { Provider } from "@/lib/labs/types";

const primaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:ring-offset-2";

const options: Array<{
  id: Provider;
  name: string;
  service: string;
  detail: string;
  resource: string;
  href: string;
  practice: string[];
}> = [
  {
    id: "aws",
    name: "AWS",
    service: "Amazon S3",
    detail: "Console-style simulator: buckets, uploads, website hosting and bucket policies",
    resource: "S3 bucket",
    href: "/labs/static-website/aws",
    practice: [
      "Creating a bucket with a globally unique name",
      "Turning off Block Public Access on purpose, for one bucket only",
      "Writing a least-privilege bucket policy for public reads",
    ],
  },
  {
    id: "azure",
    name: "Microsoft Azure",
    service: "Azure Blob Storage",
    detail: "Portal-style simulator: resource groups, storage accounts, the $web container and access tiers",
    resource: "storage account",
    href: "/labs/static-website/azure",
    practice: [
      "Creating a resource group and a storage account",
      "Choosing redundancy and an access tier for a real use case",
      "Serving a public site while blob access stays private",
    ],
  },
];

export function LabLauncher() {
  const [selected, setSelected] = useState<Provider>("aws");
  const router = useRouter();
  const option = options.find((item) => item.id === selected)!;

  return (
    <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold text-teal-800">
          Lab {STATIC_WEBSITE_LAB.number} · {STATIC_WEBSITE_LAB.duration}
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
          {STATIC_WEBSITE_LAB.title}
        </h1>
        <p className="mt-4 max-w-xl text-base leading-7 text-slate-600">
          Build a one-page site in a simulated cloud console. Choose the AWS or
          Azure version, then keep the finished project for your portfolio.
        </p>

        <fieldset className="mt-8">
          <legend className="text-sm font-semibold text-slate-950">Choose your lab version</legend>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {options.map((item) => {
              const checked = selected === item.id;
              return (
                <label
                  key={item.id}
                  className={`cursor-pointer rounded-xl border p-4 transition ${
                    checked
                      ? "border-teal-600 bg-teal-50 ring-2 ring-teal-600/20"
                      : "border-slate-200 bg-white hover:border-slate-400"
                  }`}
                >
                  <input
                    type="radio"
                    name="provider"
                    value={item.id}
                    checked={checked}
                    onChange={() => setSelected(item.id)}
                    className="sr-only"
                  />
                  <span className="block text-sm font-semibold text-slate-950">{item.name}</span>
                  <span className="mt-1 block text-sm text-teal-800">{item.service}</span>
                  <span className="mt-2 block text-xs leading-5 text-slate-500">{item.detail}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <button type="button" onClick={() => router.push(option.href)} className={`${primaryButtonClass} mt-8`}>
          Start the {option.name} lab
        </button>
        <p className="mt-4 text-sm text-slate-500">No cloud account. No credit card. No real resources.</p>
      </section>

      <aside className="space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-slate-950 p-6 text-white shadow-sm">
          <h2 className="text-lg font-semibold">What you will build</h2>
          <div className="mt-5 space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-md bg-white/10 px-2.5 py-1.5 text-slate-200">Visitor</span>
              <span aria-hidden="true" className="text-slate-500">→</span>
              <span className="rounded-md bg-teal-400/20 px-2.5 py-1.5 text-teal-200">{option.resource}</span>
              <span aria-hidden="true" className="text-slate-500">→</span>
              <span className="rounded-md bg-white/10 px-2.5 py-1.5 text-slate-200">index.html</span>
            </div>
            <p className="leading-6 text-slate-300">
              A lab guide checks each task as you work. At the end, your choices become a project page you can add
              to a portfolio.
            </p>
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-950">You will practice</h2>
          <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-600">
            {option.practice.map((item) => (
              <li key={item} className="flex gap-3">
                <span aria-hidden="true" className="text-teal-700">✓</span>
                {item}
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}
