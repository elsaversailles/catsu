import Image from "next/image";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <footer className="border-t border-[#d7e2f2] bg-white">
        <div className="mx-auto flex w-full max-w-[73.75rem] flex-col gap-5 px-5 py-8 sm:px-6 min-[1200px]:px-10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <Image
                src="/tutorials-dojo-mark.png"
                alt=""
                width={30}
                height={30}
                className="size-[30px]"
              />
              <span className="text-sm font-semibold tracking-[-0.03em] text-[#142d4e]">
                Tutorials Dojo
              </span>
              <span className="text-sm text-[#4b607a]">Portfolio Labs</span>
            </div>
            <nav aria-label="Footer" className="flex gap-5 text-sm text-[#4b607a]">
              <Link href="/labs" className="hover:text-[#2453d4]">
                Labs
              </Link>
              <Link href="/portfolio" className="hover:text-[#2453d4]">
                My portfolio
              </Link>
              <a
                href="https://tutorialsdojo.com/"
                target="_blank"
                rel="noreferrer"
                className="hover:text-[#2453d4]"
              >
                Certification prep ↗
              </a>
            </nav>
          </div>
          <p className="text-xs leading-5 text-[#536780]">
            Simulated labs. No real cloud resources. Progress stays in this
            browser.
          </p>
        </div>
      </footer>
    </>
  );
}
