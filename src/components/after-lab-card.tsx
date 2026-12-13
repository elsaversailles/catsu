import type { Provider } from "@/lib/labs/types";

const samplerLinks = {
  aws: {
    exam: "AWS Certified Cloud Practitioner (CLF-C02)",
    href: "https://portal.tutorialsdojo.com/product/free-aws-certified-cloud-practitioner-practice-exams-sampler/",
  },
  azure: {
    exam: "Microsoft Azure Fundamentals (AZ-900)",
    href: "https://portal.tutorialsdojo.com/product/free-az-900-microsoft-azure-fundamentals-practice-exams-sampler/",
  },
} as const;

export function AfterLabCard({ provider }: { provider: Provider }) {
  const sampler = samplerLinks[provider];

  return (
    <aside className="rounded-xl border border-teal-200 bg-teal-50 p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
        Optional next step from Tutorials Dojo
      </p>
      <h3 className="mt-2 text-base font-semibold text-slate-950">
        Thinking about the {sampler.exam} exam?
      </h3>
      <p className="mt-2 text-sm leading-6 text-slate-700">
        Try TD&apos;s free practice-exam sampler. It&apos;s optional, and your
        labs stay free either way.
      </p>
      <a
        href={sampler.href}
        target="_blank"
        rel="noreferrer"
        className="mt-4 inline-flex text-sm font-semibold text-teal-800 underline decoration-teal-400 underline-offset-4 hover:text-teal-950"
      >
        Open the free sampler
        <span aria-hidden="true">&nbsp;↗</span>
      </a>
    </aside>
  );
}
