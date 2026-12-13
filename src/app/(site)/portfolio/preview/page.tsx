import type { Metadata } from "next";
import { PortfolioPreview } from "@/components/portfolio-preview";

export const metadata: Metadata = {
  title: "Portfolio preview",
  description: "Preview the project pages in your Portfolio Labs portfolio.",
};

export default function PortfolioPreviewPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <PortfolioPreview />
    </div>
  );
}
