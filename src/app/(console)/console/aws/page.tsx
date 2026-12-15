import type { Metadata } from "next";
import { Suspense } from "react";
import { CloudConsole } from "@/components/cloud/cloud-console";

export const metadata: Metadata = {
  title: "AWS console (simulated)",
  description: "A simulated AWS console for Portfolio Labs. Every lab starts on Home.",
};

export default function AwsConsolePage() {
  // The lab comes from ?lab=, which is only known in the browser.
  return (
    <Suspense fallback={<div aria-busy="true" className="min-h-screen bg-[#f5f5f5]" />}>
      <CloudConsole provider="aws" />
    </Suspense>
  );
}
