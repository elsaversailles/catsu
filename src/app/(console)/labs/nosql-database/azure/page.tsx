import type { Metadata } from "next";
import { CosmosConsole } from "@/components/console/cosmos-console";

export const metadata: Metadata = {
  title: "Lab 4 (Azure): Store data in a NoSQL database",
  description:
    "A simulated portal for practicing Azure Cosmos DB: a serverless API for NoSQL account, a partitioned container, JSON items, SQL queries with request charges and continuous backup.",
};

export default function AzureNosqlDatabaseLabPage() {
  return <CosmosConsole />;
}
