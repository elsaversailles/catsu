import type { Metadata } from "next";
import { IamConsole } from "@/components/console/iam-console";

export const metadata: Metadata = {
  title: "Lab 2 (AWS): Lock down a new cloud account",
  description: "A simulated identity console for practicing AWS IAM: root MFA, password policies, user groups and least privilege.",
};

export default function AwsSecureAccountLabPage() {
  return <IamConsole />;
}
