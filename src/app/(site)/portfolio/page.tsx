import type { Metadata } from "next";
import { PortfolioDashboard } from "@/components/portfolio-dashboard";

export const metadata: Metadata = {
  title: "My portfolio",
  description: "Manage your Portfolio Labs projects and portfolio profile.",
};

export default function PortfolioPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PortfolioDashboard />
    </div>
  );
}
