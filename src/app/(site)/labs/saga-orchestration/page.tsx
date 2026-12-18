import type { Metadata } from "next";
import { LabLauncher } from "@/components/lab-launcher";

export const metadata: Metadata = {
  title: "Lab 16: Orchestrate a distributed transaction with sagas",
};

export default function SagaOrchestrationLabPage() {
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-8 sm:px-6 sm:py-10">
      <LabLauncher labId="saga-orchestration" />
    </div>
  );
}
