"use client";

import type { ReactNode } from "react";
import { findService, type CloudService } from "@/lib/cloud/services";
import { ServiceBadge } from "@/components/console/service-picker";
import { Button } from "@/components/console/ui";

export interface HomeProps {
  services: CloudService[];
  allowed: string[];
  /** Service ids the learner opened, most recent first. */
  recent: string[];
  onOpen: (service: CloudService) => void;
}

function Widget({
  title,
  action,
  footer,
  children,
  className = "",
}: {
  title: string;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`flex flex-col rounded-xl border border-[#d7e2f2] bg-white ${className}`}>
      <div className="flex items-start justify-between gap-3 px-4 pb-2 pt-3.5">
        <h2 className="font-[family-name:var(--font-inter)] text-[15.5px] font-bold leading-6">
          {title}
          <span className="ml-1.5 inline-flex rounded-full bg-[#edf3ff] px-1.5 py-0.5 align-middle text-[10.5px] font-semibold text-[#2453d4]">
            Info
          </span>
        </h2>
        <div className="flex items-center gap-1.5">
          {action}
          <span
            aria-hidden="true"
            title="Widget actions aren't part of this lab"
            className="grid size-7 place-items-center rounded-full text-[18px] leading-none text-[#a7b2c2]"
          >
            ⋮
          </span>
        </div>
      </div>
      <div className="flex-1 px-4 pb-4">{children}</div>
      {footer && <div className="border-t border-[#eef2f7] px-4 py-2.5 text-center text-[12.5px]">{footer}</div>}
    </section>
  );
}

function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid h-full min-h-28 place-items-center text-center">
      <div>
        <p className="text-[13px] font-semibold">{title}</p>
        <p className="mx-auto mt-1 max-w-xs text-[12.5px] leading-5 text-[#536780]">{children}</p>
      </div>
    </div>
  );
}

const Muted = ({ children }: { children: ReactNode }) => <span className="text-[#8b98aa]">{children}</span>;

/** Console Home for the AWS version of every lab. */
export function AwsHome({ services, allowed, recent, onOpen }: HomeProps) {
  const labServices = allowed.map((id) => services.find((service) => service.id === id)).filter(Boolean) as CloudService[];
  const recentServices = recent.map((id) => services.find((service) => service.id === id)).filter(Boolean) as CloudService[];
  const billing = findService("aws", "billing")!;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">
          Console Home
          <span className="ml-2 inline-flex rounded-full bg-[#edf3ff] px-1.5 py-0.5 align-middle text-[11px] font-semibold text-[#2453d4]">
            Info
          </span>
        </h1>
        <div className="flex gap-2">
          <Button disabled title="Not part of this lab">
            Reset to default layout
          </Button>
          <Button variant="primary" disabled title="Not part of this lab">
            + Add widgets
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Widget title="Recently visited" className="lg:col-span-1">
          {recentServices.length === 0 ? (
            <Empty title="No recently visited services">Services you open appear here, so you can get back to them.</Empty>
          ) : (
            <ul className="space-y-1">
              {recentServices.map((service) => (
                <li key={service.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(service)}
                    className="flex w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left text-[13.5px] font-medium text-[#2453d4] hover:bg-[#f1f5fc]"
                  >
                    <ServiceBadge service={service} allowed />
                    {service.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Widget>

        <Widget title="Get started" className="lg:col-span-1">
          <p className="text-[12.5px] leading-5 text-[#536780]">The services this lab uses. Open one to begin.</p>
          <ul className="mt-3 space-y-2">
            {labServices.map((service) => (
              <li key={service.id}>
                <button
                  type="button"
                  data-service-tile={service.id}
                  onClick={() => onOpen(service)}
                  className="relative flex w-full items-center gap-3 rounded-lg border border-[#d7e2f2] bg-white px-3 py-2.5 text-left hover:border-[#2453d4] hover:bg-[#f8fafd]"
                >
                  <ServiceBadge service={service} allowed />
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-semibold text-[#142d4e]">{service.name}</span>
                    <span className="block text-[12px] leading-5 text-[#536780]">{service.description}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Widget>

        <Widget title="Health" footer={<Muted>Go to AWS Health</Muted>}>
          <Empty title="No open issues">This simulated sandbox has no service events.</Empty>
        </Widget>

        <Widget
          title="Cost and usage"
          className="lg:col-span-2"
          action={
            <Button onClick={() => onOpen(billing)}>Cost Management</Button>
          }
        >
          <dl className="grid gap-4 sm:grid-cols-4">
            {[
              ["Current month", "$0.00"],
              ["Forecasted month end", "$0.00"],
              ["Last month", "$0.00"],
              ["Savings opportunities", "None"],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-[12.5px] font-semibold text-[#536780]">{label}</dt>
                <dd className="mt-1 text-[20px] font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[12px] text-[#8b98aa]">Simulated. A new sandbox account starts with no charges.</p>
        </Widget>

        <Widget title="Security" footer={<Muted>Go to Security Hub</Muted>}>
          <Empty title="No findings">Security checks haven&apos;t found anything in this sandbox.</Empty>
        </Widget>

        <Widget title="Trusted Advisor" footer={<Muted>Go to Trusted Advisor</Muted>}>
          <Empty title="No recommendations">Recommendations appear once the account has resources to review.</Empty>
        </Widget>

        <Widget
          title="Learn with Tutorials Dojo"
          className="lg:col-span-2"
          footer={
            <a href="https://tutorialsdojo.com/" target="_blank" rel="noreferrer" className="font-semibold text-[#2453d4] hover:underline">
              Browse certification practice tests ↗
            </a>
          }
        >
          <ul className="grid gap-3 sm:grid-cols-2">
            {[
              ["AWS Certified Cloud Practitioner", "Practice exams and cheat sheets for CLF-C02."],
              ["Hands-on labs", "Each lab here becomes a project page in your portfolio."],
            ].map(([title, body]) => (
              <li key={title}>
                <p className="text-[13.5px] font-semibold">{title}</p>
                <p className="mt-0.5 text-[12.5px] leading-5 text-[#536780]">{body}</p>
              </li>
            ))}
          </ul>
        </Widget>
      </div>
    </div>
  );
}
