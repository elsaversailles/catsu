import type { Metadata } from "next";
import { VmConsole } from "@/components/console/vm-console";

export const metadata: Metadata = {
  title: "Lab 5 (Azure): Launch and right-size a virtual server",
  description:
    "A simulated Azure portal for practicing Azure Virtual Machines and Azure Monitor: create a VM, tighten its network security group, read CPU metrics, resize it and add a CPU alert rule.",
};

export default function AzureVirtualServerLabPage() {
  return <VmConsole />;
}
