import type { Metadata } from "next";
import { EntraConsole } from "@/components/console/entra-console";

export const metadata: Metadata = {
  title: "Lab 2 (Azure): Lock down a new cloud account",
  description:
    "A simulated Azure portal for practicing Microsoft Entra ID and Azure RBAC: security defaults, users, security groups, role assignments and Check access.",
};

export default function AzureSecureAccountLabPage() {
  return <EntraConsole />;
}
