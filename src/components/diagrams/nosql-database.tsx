import type { Provider } from "@/lib/labs/types";
import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas title="AWS architecture: the bakery app writes and queries orders in the Orders table in Amazon DynamoDB in us-east-1. The table uses customerId as the partition key and orderDate as the sort key, with point-in-time recovery turned on.">
      <ServiceShape href="/icons/aws/client.svg" cx={150} y={4} size={40} label="Bakery app" detail="Orders API" />
      <Connector d="M150 82 V196" />
      <ConnectorLabel x={158} y={108} text="PutItem and Query" />

      <GroupShape x={4} y={124} width={292} height={174} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape
        x={14}
        y={156}
        width={272}
        height={136}
        stroke="#00a4a6"
        dashed
        icon="/icons/aws/group-region.svg"
        iconStyle="corner"
        label="Region · us-east-1"
        labelColor="#007a7c"
      />

      <NoteShape x={20} y={200} width={92} height={50} tone="info" lines={["Primary key", "PK customerId", "SK orderDate"]} />
      <Connector d="M112 224 H124" dashed arrow={false} />

      <ServiceShape href="/icons/aws/dynamodb-table.svg" cx={150} y={200} size={48} label="Orders table" detail="On-demand" />
      <Connector d="M176 224 H214" />
      <ServiceShape href="/icons/aws/dynamodb-items.svg" cx={244} y={204} size={40} label="Items" detail="PITR on" />
    </Canvas>
  );
}

function AzureDiagram() {
  return (
    <Canvas title="Azure architecture: the bakery app writes and queries orders in the Orders container of the BakeryDB database, in a serverless Azure Cosmos DB account for NoSQL. The container is partitioned by /customerId, and the account uses continuous backup.">
      <ServiceShape href="/icons/azure/browser.svg" cx={150} y={4} size={40} label="Bakery app" detail="Orders API" />
      <Connector d="M150 82 V196" />
      <ConnectorLabel x={158} y={104} text="Create item and" />
      <ConnectorLabel x={158} y={117} text="SQL query" />

      <GroupShape x={4} y={124} width={292} height={174} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="Resource group" />
      <GroupShape
        x={14}
        y={156}
        width={272}
        height={136}
        stroke="#8a8886"
        dashed
        icon="/icons/azure/cosmos-db.svg"
        iconStyle="inset"
        label="Cosmos DB account · serverless"
      />

      <NoteShape x={20} y={200} width={92} height={50} tone="info" lines={["Partition key", "/customerId", ""]} />
      <Connector d="M112 224 H124" dashed arrow={false} />

      <ServiceShape href="/icons/azure/cosmos-db.svg" cx={150} y={200} size={48} label="Orders" detail="Container in BakeryDB" />
      <Connector d="M176 224 H188" dashed arrow={false} />
      <NoteShape x={188} y={200} width={92} height={50} tone="info" lines={["Backup", "Continuous", "7 days"]} />
    </Canvas>
  );
}

export const nosqlDatabaseDiagrams: Record<Provider, LabDiagram> = {
  aws: {
    label: "Architecture: the bakery app reads and writes orders in a DynamoDB table keyed by customer",
    Diagram: AwsDiagram,
    legend: [
      { tone: "ok", text: "A query reads one customer's orders using the partition key" },
      { tone: "blocked", text: "A scan reads every item, so it costs more as the table grows" },
      { tone: "setting", text: "Point-in-time recovery can restore the table to any second in the last 35 days" },
    ],
  },
  azure: {
    label: "Architecture: the bakery app reads and writes orders in a Cosmos DB container partitioned by customer",
    Diagram: AzureDiagram,
    legend: [
      { tone: "ok", text: "Queries that filter on /customerId stay in one partition and use fewer RUs" },
      { tone: "blocked", text: "Queries across every partition cost more request units" },
      { tone: "setting", text: "Continuous backup can restore the account to any point in the last 7 days" },
    ],
  },
};
