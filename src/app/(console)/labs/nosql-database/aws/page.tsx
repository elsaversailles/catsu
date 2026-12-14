import type { Metadata } from "next";
import { DynamoDbConsole } from "@/components/console/dynamodb-console";

export const metadata: Metadata = {
  title: "Lab 4 (AWS): Store data in a NoSQL database",
  description: "A simulated DynamoDB console for practicing table design, partition and sort keys, query versus scan, and point-in-time recovery.",
};

export default function AwsNosqlDatabaseLabPage() {
  return <DynamoDbConsole />;
}
