"use client";

import Image from "next/image";
import Link from "next/link";
import { usePortfolio } from "@/lib/portfolio-store";

export function SiteHeader() {
  const { portfolio, hydrated } = usePortfolio();
  const projectCount = hydrated ? portfolio.projects.length : 0;

  return (
    <div>
      <div className="border-b border-[#d7e2f2] bg-[#edf4ff] text-[#274880]">
        <div className="mx-auto flex min-h-10 w-full max-w-[73.75rem] items-center justify-center gap-2 px-5 py-2 text-center text-xs sm:px-6 sm:text-sm min-[1200px]:px-10">
          <span className="rounded-full bg-[#2453d4]/10 px-2.5 py-0.5 text-xs font-semibold text-[#1d42b0]">
            New
          </span>
          <span>Wave 2: five intermediate labs for AWS and Azure.</span>
          <Link
            href="/labs"
            className="hidden font-semibold underline decoration-[#2453d4]/40 underline-offset-4 hover:text-[#1d42b0] sm:inline"
          >
            See the labs <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
      <header className="sticky top-0 z-40 h-16 border-b border-[#d7e2f2] bg-[#f5f5f5]/90 backdrop-blur-lg">
        <div className="mx-auto flex h-full w-full max-w-[73.75rem] items-center justify-between gap-4 px-5 sm:px-6 min-[1200px]:px-10">
          <Link
            href="/"
            aria-label="Portfolio Labs home"
            className="inline-flex min-h-11 items-center gap-2.5 rounded-lg"
          >
            <Image
              src="/tutorials-dojo-mark.png"
              alt=""
              width={34}
              height={34}
              className="size-8 sm:size-[34px]"
              priority
            />
            <span className="text-base font-semibold tracking-[-0.03em] text-[#142d4e] sm:text-lg">
              Tutorials Dojo
            </span>
            <span className="hidden rounded-full border border-[#d7e2f2] bg-white px-2.5 py-1 text-[11px] font-medium text-[#4b607a] md:inline">
              Portfolio Labs
            </span>
          </Link>

          <nav
            aria-label="Main navigation"
            className="flex items-center gap-1 sm:gap-1.5"
          >
            <Link
              href="/labs"
              className="rounded-full px-3 py-2.5 text-sm font-medium text-[#4b607a] hover:bg-[#e8eef8] hover:text-[#142d4e]"
            >
              Labs
            </Link>
            <Link
              href="/portfolio"
              className="flex items-center gap-2 rounded-full px-3 py-2.5 text-sm font-medium text-[#4b607a] hover:bg-[#e8eef8] hover:text-[#142d4e]"
            >
              My portfolio
              {projectCount > 0 && (
                <span className="grid min-w-5 place-items-center rounded-full bg-[#2453d4]/10 px-1.5 py-0.5 text-xs font-semibold text-[#1d42b0]">
                  {projectCount}
                </span>
              )}
            </Link>
            <Link
              href="/labs/static-website"
              className="ml-1 hidden min-h-11 items-center justify-center rounded-full bg-[#2453d4] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#1d42b0] sm:inline-flex"
            >
              Start Lab 1
            </Link>
          </nav>
        </div>
      </header>
    </div>
  );
}
