"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { CloudService } from "@/lib/cloud/services";
import type { Provider } from "@/lib/labs/types";
import {
  ChevronLeftIcon,
  GridIcon,
  MenuIcon,
  SearchIcon,
  StorageGlyph,
} from "./icons";
import { ServiceSearch, ServicesMenu } from "./service-picker";

/** Header controls for the unified console: Home, the services menu and search. */
export interface ShellCloud {
  provider: Provider;
  services: CloudService[];
  allowed: string[];
  onOpen: (service: CloudService) => void;
  onHome: () => void;
  homeLabel: string;
}

const AZURE_TOOLS: Array<{ label: string; icon: ReactNode }> = [
  { label: "Cloud Shell", icon: <path d="M4.5 5.5h15v13h-15ZM8 10l2.5 2L8 14M12.5 15h3.5" /> },
  { label: "Notifications", icon: <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5ZM10 20.5h4" /> },
  {
    label: "Settings",
    icon: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6" />
      </>
    ),
  },
  {
    label: "Support + Troubleshooting",
    icon: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M9.8 9.6a2.3 2.3 0 1 1 3.2 2.1c-.6.3-1 .8-1 1.5v.4M12 16.5h.01" />
      </>
    ),
  },
  { label: "Feedback", icon: <path d="M4.5 5.5h15v10h-8l-4 3.5v-3.5h-3ZM9 10.5h.01M15 10.5h.01" /> },
];

/** The Azure portal's top-bar buttons, shown disabled, and a sandbox account. */
function AzureTopBarTools() {
  return (
    <>
      <ul className="hidden items-center lg:flex">
        {AZURE_TOOLS.map(({ label, icon }) => (
          <li key={label}>
            <span
              role="img"
              aria-label={`${label} (not part of this lab)`}
              title={`${label} isn't part of this lab`}
              className="grid size-8 cursor-not-allowed place-items-center text-[#a7b2c2]"
            >
              <svg viewBox="0 0 24 24" width={17} height={17} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {icon}
              </svg>
            </span>
          </li>
        ))}
      </ul>
      <span className="hidden items-center gap-2 pl-1 sm:flex">
        <span className="text-right leading-[15px]">
          <span className="block text-[12px] font-medium text-[#142d4e]">learner@sandbox.example</span>
          <span className="block text-[10.5px] uppercase tracking-wide text-[#8b98aa]">Tutorials Dojo sandbox</span>
        </span>
        <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-[#2453d4] text-[11px] font-semibold text-white">
          SL
        </span>
      </span>
    </>
  );
}

export interface NavItem {
  label: string;
  active?: boolean;
  onSelect?: () => void;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export function ConsoleShell({
  productLabel,
  navTitle,
  regionLabel,
  navGroups,
  navOpen,
  onToggleNav,
  guide,
  exitHref = "/labs/static-website",
  exitLabel = "Lab 1",
  onExit,
  productIcon,
  productImage,
  cloud,
  children,
}: {
  cloud?: ShellCloud;
  /** The service's official icon, used instead of productIcon in the unified console. */
  productImage?: string;
  /** Where "Exit lab" goes: the lab's launcher page. */
  exitHref?: string;
  exitLabel?: string;
  /** Leaves the lab in place of the console's history entry. Without it, "Exit lab" is an ordinary link. */
  onExit?: () => void;
  /** Neutral glyph shown next to the product name. Defaults to storage. */
  productIcon?: ReactNode;
  productLabel: string;
  navTitle: string;
  regionLabel: string;
  navGroups: NavGroup[];
  navOpen: boolean;
  onToggleNav: () => void;
  guide: ReactNode;
  children: ReactNode;
}) {
  const hasNav = navGroups.length > 0;
  return (
    <div className="flex min-h-screen flex-col bg-[#f5f5f5] text-[14px] text-[#142d4e]">
      <header className="sticky top-0 z-30">
        <div className="flex h-12 items-center gap-3 border-b border-[#d7e2f2] bg-white px-3 sm:px-4">
          {cloud ? (
            <button
              type="button"
              onClick={cloud.onHome}
              className="flex shrink-0 items-center gap-2 rounded-md pr-1"
              aria-label={`Go to ${cloud.homeLabel}`}
            >
              <Image src="/tutorials-dojo-mark.png" alt="" width={26} height={26} className="size-[26px]" />
              <span className="hidden text-[13px] font-bold tracking-[-0.02em] sm:inline">Cloud Sim</span>
            </button>
          ) : (
            <Link
              href={exitHref}
              className="flex shrink-0 items-center gap-2 rounded-md pr-1"
              aria-label={`Exit the lab and return to ${exitLabel}`}
            >
              <Image src="/tutorials-dojo-mark.png" alt="" width={26} height={26} className="size-[26px]" />
              <span className="hidden text-[13px] font-bold tracking-[-0.02em] sm:inline">Cloud Sim</span>
            </Link>
          )}
          {cloud ? (
            <ServicesMenu provider={cloud.provider} services={cloud.services} allowed={cloud.allowed} onOpen={cloud.onOpen} />
          ) : (
            <span
              className="hidden size-8 place-items-center rounded-full text-[#8b98aa] sm:grid"
              title="Other services aren't part of this lab"
              aria-hidden="true"
            >
              <GridIcon />
            </span>
          )}
          {cloud ? (
            <ServiceSearch provider={cloud.provider} allowed={cloud.allowed} onOpen={cloud.onOpen} />
          ) : (
            <div className="relative hidden max-w-md flex-1 md:block">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8b98aa]" />
              <input
                type="search"
                disabled
                aria-label="Search services (not available in this lab)"
                placeholder="Search services (not in this lab)"
                className="h-8 w-full cursor-not-allowed rounded-full border border-[#d7e2f2] bg-[#f5f7fb] pl-9 pr-3 text-[13px] placeholder:text-[#8b98aa]"
              />
            </div>
          )}
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <span className="rounded-full border border-[#f0d3a8] bg-[#fff2e4] px-2.5 py-1 text-[11.5px] font-semibold text-[#80481b]">
              Simulated
            </span>
            {cloud?.provider === "azure" ? (
              <AzureTopBarTools />
            ) : (
              <>
                <span className="hidden text-[12.5px] font-medium text-[#4b607a] sm:inline">
                  {regionLabel}
                </span>
                <span className="hidden rounded-full bg-[#eef2f7] px-2.5 py-1 text-[12px] font-medium text-[#4b607a] lg:inline">
                  Sandbox learner
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex h-10 items-center gap-2.5 border-b border-[#d7e2f2] bg-white px-3 sm:px-4">
          {hasNav && (
            <button
              type="button"
              onClick={onToggleNav}
              aria-label={navOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={navOpen}
              className="grid size-7 place-items-center rounded-md text-[#4b607a] hover:bg-[#eef2f7] lg:hidden"
            >
              <MenuIcon />
            </button>
          )}
          {productImage ? (
            <Image src={productImage} alt="" width={24} height={24} unoptimized className="size-6 shrink-0" />
          ) : (
            <span className="grid size-6 place-items-center rounded-md bg-[#2453d4] text-white">
              {productIcon ?? <StorageGlyph width={14} height={14} />}
            </span>
          )}
          <span className="text-[13px] font-semibold">{productLabel}</span>
          <span className="text-[12px] text-[#8b98aa]">simulated</span>
          <Link
            href={exitHref}
            onClick={(event) => {
              // A plain click replaces the console in the history. Modified clicks keep their normal behavior.
              const plain = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
              if (onExit && plain) {
                event.preventDefault();
                onExit();
              }
            }}
            className="ml-auto text-[12.5px] font-semibold text-[#2453d4] hover:underline"
          >
            Exit lab
          </Link>
        </div>
      </header>

      <div className="flex flex-1">
        {hasNav && (
        <nav
          aria-label={`${navTitle} navigation`}
          className={`${
            navOpen ? "block" : "hidden"
          } fixed inset-y-0 left-0 top-[88px] z-20 w-64 overflow-y-auto border-r border-[#d7e2f2] bg-white px-4 py-5 shadow-lg lg:static lg:block lg:w-60 lg:shrink-0 lg:shadow-none`}
        >
          <div className="flex items-center justify-between">
            <p className="font-[family-name:var(--font-inter)] text-[17px] font-bold">
              {navTitle}
            </p>
            <button
              type="button"
              onClick={onToggleNav}
              aria-label="Close navigation"
              className="grid size-7 place-items-center rounded-md text-[#4b607a] hover:bg-[#eef2f7] lg:hidden"
            >
              <ChevronLeftIcon />
            </button>
          </div>
          {navGroups.map((group) => (
            <div key={group.label} className="mt-5">
              <p className="text-[13.5px] font-bold">{group.label}</p>
              <ul className="mt-1.5 space-y-0.5">
                {group.items.map((item) => (
                  <li key={item.label}>
                    {item.onSelect ? (
                      <button
                        type="button"
                        onClick={item.onSelect}
                        aria-current={item.active ? "page" : undefined}
                        className={`w-full rounded-md px-2 py-1.5 text-left text-[13px] ${
                          item.active
                            ? "bg-[#edf3ff] font-semibold text-[#1d42b0]"
                            : "text-[#334a68] hover:bg-[#f1f5fc]"
                        }`}
                      >
                        {item.label}
                      </button>
                    ) : (
                      <span
                        aria-disabled="true"
                        title="Not part of this lab"
                        className="block cursor-not-allowed px-2 py-1.5 text-[13px] text-[#a7b2c2]"
                      >
                        {item.label}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="mt-8 border-t border-[#d7e2f2] pt-4 text-[11.5px] leading-5 text-[#8b98aa]">
            Greyed-out pages aren&apos;t part of this lab.
          </p>
        </nav>
        )}

        <div className="grid min-w-0 flex-1 xl:grid-cols-[minmax(0,1fr)_340px]">
          <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8">
            {/* Sized to its content so automatic screenshots don't include empty space. */}
            <div data-capture="main" className="bg-[#f5f5f5]">
              {children}
            </div>
          </main>
          <aside
            aria-label="Lab guide"
            data-tour="lab-guide"
            className="border-t border-[#d7e2f2] bg-white xl:border-l xl:border-t-0"
          >
            <div className="xl:sticky xl:top-[88px] xl:max-h-[calc(100vh-88px)] xl:overflow-y-auto">
              {guide}
            </div>
          </aside>
        </div>
      </div>

    </div>
  );
}
