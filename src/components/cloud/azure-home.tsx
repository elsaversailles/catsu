"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import type { CloudService } from "@/lib/cloud/services";
import { OPEN_SERVICES_EVENT, ServiceBadge } from "@/components/console/service-picker";
import { ExternalIcon, PlusIcon } from "@/components/console/icons";
import type { HomeProps } from "./aws-home";

/** Services shown in the "Azure services" row, after the lab's own. */
const COMMON = ["cost", "subscriptions", "vm", "storage", "cosmos", "entra", "resource-groups", "lb"];

/** Which service opens a resource from the Recent list. */
const TYPE_TO_SERVICE: Record<string, string> = {
  "Resource group": "resource-groups",
  "Storage account": "storage",
  "Microsoft Entra ID": "entra",
  "Virtual machine": "vm",
  "Azure Cosmos DB account": "cosmos",
  "Virtual network": "vnet",
};

const NAVIGATE = ["subscriptions", "resource-groups", "all-resources", "dashboard"];

const TOOLS = ["monitor", "defender", "cost"];

/** Public Microsoft pages open for real; portal-only pages are disabled. */
const USEFUL_LINKS: Array<{ label: string; href?: string }> = [
  { label: "Technical Documentation", href: "https://learn.microsoft.com/en-us/azure/" },
  { label: "Azure Services", href: "https://azure.microsoft.com/en-us/products/" },
  { label: "Recent Azure Updates", href: "https://azure.microsoft.com/en-us/updates/" },
  { label: "Azure Migration Tools" },
  { label: "Find an Azure expert" },
  { label: "Quickstart Center" },
];

const NOT_IN_LAB = "Not part of this lab";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="mb-4 font-[family-name:var(--font-inter)] text-[18px] font-semibold leading-6">{title}</h2>
      {children}
    </section>
  );
}

const tileBox =
  "relative flex size-[100px] flex-col items-center rounded-md border border-transparent px-1 pt-[14px] text-center";
const tileHover = "hover:border-[#d7e2f2] hover:bg-white hover:shadow-[0_2px_6px_rgba(20,45,78,0.12)]";

function TileName({ children, muted }: { children: string; muted?: boolean }) {
  return (
    <span
      className={`mt-[9px] line-clamp-2 text-[13px] leading-[17px] ${muted ? "text-[#8b98aa]" : "text-[#142d4e]"}`}
    >
      {children}
    </span>
  );
}

/**
 * The Azure portal Home for the Azure version of every lab. Its layout,
 * sizes and labels follow the real portal Home; colours and fonts follow
 * the Tutorials Dojo theme.
 */
export function AzureHome({
  services,
  allowed,
  recent,
  onOpen,
  seedResources = [],
}: HomeProps & { seedResources?: Array<{ name: string; type: string }> }) {
  const [tab, setTab] = useState<"recent" | "favorite">("recent");
  const byId = (id: string) => services.find((service) => service.id === id);
  const row = [...new Set([...allowed, ...COMMON])].map(byId).filter(Boolean).slice(0, 7) as CloudService[];
  const visited = recent
    .map(byId)
    .filter(Boolean)
    .map((service) => ({ name: service!.name, type: "Service", service: service!, viewed: "Just now" }));
  const seeded = seedResources.map((resource) => ({
    ...resource,
    service: byId(TYPE_TO_SERVICE[resource.type] ?? "") ?? null,
    viewed: "Today",
  }));
  const resources = [...visited, ...seeded];

  return (
    <div className="mx-auto max-w-[1063px] text-[13px]">
      <Section title="Azure services">
        <ul className="flex flex-wrap gap-[7px]">
          <li>
            <span title={NOT_IN_LAB} aria-disabled="true" className={`${tileBox} cursor-not-allowed`}>
              <span aria-hidden="true" className="grid size-8 place-items-center text-[#8b98aa]">
                <PlusIcon width={28} height={28} strokeWidth={1.5} />
              </span>
              <TileName muted>Create a resource</TileName>
            </span>
          </li>
          {row.map((service) => {
            const ok = allowed.includes(service.id);
            return (
              <li key={service.id}>
                <button
                  type="button"
                  data-service-tile={service.id}
                  onClick={() => onOpen(service)}
                  title={ok ? service.name : NOT_IN_LAB}
                  className={`${tileBox} ${tileHover}`}
                >
                  <ServiceBadge service={service} allowed={ok} size={32} />
                  <TileName muted={!ok}>{service.name}</TileName>
                </button>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event(OPEN_SERVICES_EVENT))}
              className={`${tileBox} ${tileHover}`}
            >
              <span aria-hidden="true" className="grid size-8 place-items-center text-[#2453d4]">
                <svg viewBox="0 0 24 24" width={28} height={28} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 12h15M13 6l6 6-6 6" />
                </svg>
              </span>
              <TileName>More services</TileName>
            </button>
          </li>
        </ul>
      </Section>

      <Section title="Resources">
        <div role="tablist" aria-label="Resources" className="flex">
          {(["recent", "favorite"] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`relative h-9 px-2 text-[13px] after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] ${
                tab === id ? "font-semibold text-[#142d4e] after:bg-[#2453d4]" : "text-[#4b607a] hover:text-[#142d4e]"
              }`}
            >
              {id === "recent" ? "Recent" : "Favorite"}
            </button>
          ))}
        </div>

        {tab === "favorite" ? (
          <div className="py-10 text-center">
            <p className="text-[15px] font-semibold">No resources have been favorited</p>
            <p className="mt-1 text-[#536780]">Favorite resources to quickly navigate to them from the home page.</p>
            <button
              type="button"
              disabled
              title={NOT_IN_LAB}
              className="mt-4 h-8 cursor-not-allowed rounded-md border border-[#d7e2f2] bg-white px-4 text-[#8b98aa]"
            >
              Select resources to favorite
            </button>
          </div>
        ) : resources.length === 0 ? (
          <p className="border-y border-[#d7e2f2] py-8 text-center text-[#536780]">
            No recent resources. Resources you open appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table aria-label="Recent resources" className="w-full min-w-[520px] table-fixed text-left">
              <colgroup>
                <col style={{ width: "45.45%" }} />
                <col style={{ width: "36.36%" }} />
                <col style={{ width: "18.18%" }} />
              </colgroup>
              <thead>
                <tr className="h-8 font-semibold text-[#334a68]">
                  <th scope="col" className="px-2">Name</th>
                  <th scope="col" className="px-2">Type</th>
                  <th scope="col" className="px-2">Last Viewed</th>
                </tr>
              </thead>
              <tbody>
                {resources.map((resource) => (
                  <tr key={`${resource.type}-${resource.name}`} className="h-8 border-t border-[#d7e2f2] last:border-b">
                    <td className="truncate px-2">
                      {resource.service ? (
                        <button
                          type="button"
                          onClick={() => onOpen(resource.service!)}
                          className="inline-flex max-w-full items-center text-[#2453d4] hover:underline"
                        >
                          <span className="mr-[7px] shrink-0">
                            <ServiceBadge service={resource.service} allowed size="sm" />
                          </span>
                          <span className="truncate">{resource.name}</span>
                        </button>
                      ) : (
                        <span>{resource.name}</span>
                      )}
                    </td>
                    <td className="truncate px-2 text-[#334a68]">{resource.type}</td>
                    <td className="truncate px-2 text-[#334a68]">{resource.viewed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === "recent" && (
          <button
            type="button"
            onClick={() => onOpen(byId("all-resources")!)}
            className="mt-3 text-[#2453d4] hover:underline"
          >
            See all
          </button>
        )}
      </Section>

      <Section title="Navigate">
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,230px),253px))] gap-[7px]">
          {NAVIGATE.map((id) => {
            const service = byId(id)!;
            const ok = allowed.includes(id);
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onOpen(service)}
                  title={ok ? undefined : NOT_IN_LAB}
                  className={`flex h-[60px] w-full items-center rounded-md border border-transparent px-3 py-4 text-left ${tileHover}`}
                >
                  <span className="mr-[18px]">
                    <ServiceBadge service={service} allowed={ok} size={28} />
                  </span>
                  <span className={ok ? "text-[#2453d4]" : "text-[#8b98aa]"}>{service.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Tools">
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,230px),253px))] gap-[7px]">
          <li>
            <a
              href="https://tutorialsdojo.com/"
              target="_blank"
              rel="noreferrer"
              className={`flex h-[110px] w-full items-start gap-3 rounded-md border border-transparent px-3 py-4 ${tileHover}`}
            >
              <Image src="/tutorials-dojo-mark.png" alt="" width={36} height={36} className="size-9 shrink-0" />
              <span className="min-w-0">
                <span className="flex items-center gap-1 font-semibold text-[#2453d4]">
                  Tutorials Dojo
                  <ExternalIcon width={12} height={12} />
                  <span className="sr-only">(opens in a new tab)</span>
                </span>
                <span className="mt-1 line-clamp-3 leading-[17px] text-[#536780]">
                  Study for Azure exams with practice tests and cheat sheets
                </span>
              </span>
            </a>
          </li>
          {TOOLS.map((id) => {
            const service = byId(id)!;
            const ok = allowed.includes(id);
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onOpen(service)}
                  title={ok ? undefined : NOT_IN_LAB}
                  className={`flex h-[110px] w-full items-start gap-3 rounded-md border border-transparent px-3 py-4 text-left ${tileHover}`}
                >
                  <ServiceBadge service={service} allowed={ok} size={36} />
                  <span className="min-w-0">
                    <span className={`block font-semibold ${ok ? "text-[#2453d4]" : "text-[#8b98aa]"}`}>
                      {id === "monitor" ? "Azure Monitor" : service.name}
                    </span>
                    <span className="mt-1 line-clamp-3 leading-[17px] text-[#536780]">
                      {id === "cost" ? "Analyze and optimize your cloud spend for free" : service.description}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Useful links">
        <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
          {USEFUL_LINKS.map(({ label, href }) => (
            <li key={label}>
              {href ? (
                <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2453d4] hover:underline">
                  {label}
                  <ExternalIcon width={12} height={12} />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : (
                <span title={NOT_IN_LAB} aria-disabled="true" className="cursor-not-allowed text-[#8b98aa]">
                  {label}
                </span>
              )}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
