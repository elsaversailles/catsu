import type { Metadata } from "next";
import { LabLauncher } from "@/components/lab-launcher";

export const metadata: Metadata = {
  title: "Lab 10: Set up CI/CD for a containerized application",
};

export default function ContainerCicdLabPage() {
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-8 sm:px-6 sm:py-10">
      <LabLauncher labId="container-cicd" />
    </div>
  );
}
