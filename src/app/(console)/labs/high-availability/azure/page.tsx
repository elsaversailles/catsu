import type { Metadata } from "next";
import { ScaleSetConsole } from "@/components/console/vmss-console";

export const metadata: Metadata = {
  title: "Lab 6 (Azure): Explain high availability",
  description:
    "A simulated Azure portal for practicing high availability: zone-redundant virtual machine scale sets, Azure Load Balancer health probes, autoscale, a zone outage and alert rules.",
};

export default function AzureHighAvailabilityLabPage() {
  return <ScaleSetConsole />;
}
