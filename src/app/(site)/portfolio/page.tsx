import type { Metadata } from "next";
import { PortfolioDashboard } from "@/components/portfolio-dashboard";

export const metadata: Metadata = {
  title: "My portfolio",
  description: "Manage your Portfolio Labs projects and portfolio profile.",
};

export default function PortfolioPage() {
  return (
    <div className="mx-auto w-full max-w-[73.75rem] px-5 py-12 sm:px-6 sm:py-16 min-[1200px]:px-10">
      <PortfolioDashboard />
    </div>
  );
}
