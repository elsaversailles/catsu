import type { Metadata } from "next";
import { CostConsole } from "@/components/console/cost-console";

export const metadata: Metadata = {
  title: "Lab 3 (Azure): Set a budget and stop surprise bills",
  description:
    "A simulated Cost Management portal for practicing Azure budgets, actual and forecasted alerts, tags, resource locks and Cost analysis.",
};

export default function AzureBudgetAlertsLabPage() {
  return <CostConsole />;
}
