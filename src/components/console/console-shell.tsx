"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  ChevronLeftIcon,
  GridIcon,
  MenuIcon,
  SearchIcon,
  StorageGlyph,
  TerminalIcon,
} from "./icons";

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
  providerName,
  cloudName,
  regionLabel,
  navGroups,
  navOpen,
  onToggleNav,
  guide,
  children,
}: {
  productLabel: string;
  navTitle: string;
  providerName: string;
  cloudName: string;
  regionLabel: string;
  navGroups: NavGroup[];
  navOpen: boolean;
  onToggleNav: () => void;
  guide: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[#f5f5f5] text-[14px] text-[#142d4e]">
      <header className="sticky top-0 z-30">
        <div className="flex h-12 items-center gap-3 border-b border-[#d7e2f2] bg-white px-3 sm:px-4">
          <Link
            href="/labs/static-website"
            className="flex shrink-0 items-center gap-2 rounded-md pr-1"
            aria-label="Exit the lab and return to Lab 1"
          >
            <Image
              src="/tutorials-dojo-mark.png"
              alt=""
              width={26}
              height={26}
              className="size-[26px]"
            />
            <span className="hidden text-[13px] font-bold tracking-[-0.02em] sm:inline">
              Cloud Sim
            </span>
          </Link>
          <span
            className="hidden size-8 place-items-center rounded-full text-[#8b98aa] sm:grid"
            title="Other services aren't part of this lab"
            aria-hidden="true"
          >
            <GridIcon />
          </span>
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
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <span className="rounded-full border border-[#f0d3a8] bg-[#fff2e4] px-2.5 py-1 text-[11.5px] font-semibold text-[#80481b]">
              Simulated
            </span>
            <span className="hidden text-[12.5px] font-medium text-[#4b607a] sm:inline">
              {regionLabel}
            </span>
            <span className="hidden rounded-full bg-[#eef2f7] px-2.5 py-1 text-[12px] font-medium text-[#4b607a] lg:inline">
              Sandbox learner
            </span>
          </div>
        </div>
        <div className="flex h-10 items-center gap-2.5 border-b border-[#d7e2f2] bg-white px-3 sm:px-4">
          <button
            type="button"
            onClick={onToggleNav}
            aria-label={navOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={navOpen}
            className="grid size-7 place-items-center rounded-md text-[#4b607a] hover:bg-[#eef2f7] lg:hidden"
          >
            <MenuIcon />
          </button>
          <span className="grid size-6 place-items-center rounded-md bg-[#2453d4] text-white">
            <StorageGlyph width={14} height={14} />
          </span>
          <span className="text-[13px] font-semibold">{productLabel}</span>
          <span className="text-[12px] text-[#8b98aa]">simulated</span>
          <Link
            href="/labs/static-website"
            className="ml-auto text-[12.5px] font-semibold text-[#2453d4] hover:underline"
          >
            Exit lab
          </Link>
        </div>
      </header>

      <div className="flex flex-1">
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

        <div className="grid min-w-0 flex-1 xl:grid-cols-[minmax(0,1fr)_340px]">
          <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
          <aside
            aria-label="Lab guide"
            className="border-t border-[#d7e2f2] bg-white xl:border-l xl:border-t-0"
          >
            <div className="xl:sticky xl:top-[88px] xl:max-h-[calc(100vh-88px-32px)] xl:overflow-y-auto">
              {guide}
            </div>
          </aside>
        </div>
      </div>

      <footer className="flex min-h-8 flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-[#d7e2f2] bg-white px-4 py-1.5 text-[11.5px] text-[#536780]">
        <span className="inline-flex items-center gap-1.5">
          <TerminalIcon width={13} height={13} />
          Simulated environment. No real {cloudName} resources are created or billed.
        </span>
        <span>
          Tutorials Dojo training simulator. Not affiliated with or endorsed by{" "}
          {providerName}.
        </span>
      </footer>
    </div>
  );
}
