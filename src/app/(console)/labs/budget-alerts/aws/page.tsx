import type { Metadata } from "next";
import { BillingConsole } from "@/components/console/billing-console";

export const metadata: Metadata = {
  title: "Lab 3 (AWS): Set a budget and stop surprise bills",
  description:
    "A simulated billing console for practicing AWS Budgets, Tag Editor, cost allocation tags and Cost Explorer with simulated costs.",
};

export default function AwsBudgetAlertsLabPage() {
  return <BillingConsole />;
}
