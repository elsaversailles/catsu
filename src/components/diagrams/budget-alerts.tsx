import type { Provider } from "@/lib/labs/types";
import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas
      width={300}
      height={340}
      title="AWS architecture: every resource in the AWS account carries the tag Project. AWS Budgets tracks actual and forecasted cost against a $50 monthly budget and emails the team. Cost Explorer groups costs by the activated Project tag."
    >
      <GroupShape x={4} y={4} width={292} height={332} stroke="#e7157b" icon="/icons/aws/group-aws-account.svg" iconStyle="corner" label="AWS account" labelColor="#b0105f" />

      <ServiceShape href="/icons/aws/amazon-s3.svg" cx={60} y={38} size={36} label="Amazon S3" detail="Website files" />
      <ServiceShape href="/icons/aws/ec2-instance.svg" cx={150} y={38} size={36} label="EC2 instance" detail="Web server" />
      <ServiceShape href="/icons/aws/dynamodb-table.svg" cx={240} y={38} size={36} label="DynamoDB" detail="Orders table" />

      <NoteShape x={70} y={112} width={160} height={36} tone="info" lines={["Tag on every resource", "Project = portfolio"]} />

      <Connector d="M120 148 V160 H80 V174" />
      <Connector d="M180 148 V160 H220 V174" />
      <ConnectorLabel x={86} y={172} text="cost to date" />
      <ConnectorLabel x={226} y={168} text="group by tag" />

      <ServiceShape href="/icons/aws/budgets.svg" cx={80} y={176} size={40} label="AWS Budgets" detail="$50 per month" />
      <ServiceShape href="/icons/aws/cost-explorer.svg" cx={220} y={176} size={40} label="Cost Explorer" detail="Grouped by Project" />

      <Connector d="M80 252 V262" />
      <ServiceShape href="/icons/aws/email-notification.svg" cx={80} y={264} size={30} label="Email alert" detail="Actual and forecasted" />
    </Canvas>
  );
}

function AzureDiagram() {
  return (
    <Canvas
      width={300}
      height={380}
      title="Azure architecture: in the subscription, each resource in the rg-portfolio resource group carries the tag Project, and the storage account has a Delete lock. A Cost Management budget of $50 a month emails the team on actual and forecasted cost, and Cost analysis groups costs by the Project tag."
    >
      <GroupShape x={4} y={4} width={292} height={372} stroke="#8a8886" icon="/icons/azure/subscriptions.svg" iconStyle="inset" label="Subscription" />
      <GroupShape x={14} y={32} width={272} height={124} stroke="#8a8886" dashed icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="Resource group · rg-portfolio" />

      <ServiceShape href="/icons/azure/storage-accounts.svg" cx={64} y={62} size={34} label="Storage" detail="Delete lock" />
      <ServiceShape href="/icons/azure/virtual-machine.svg" cx={150} y={62} size={34} label="Virtual machine" detail="Web server" />
      <ServiceShape href="/icons/azure/cosmos-db.svg" cx={236} y={62} size={34} label="Cosmos DB" detail="Orders" />

      <NoteShape x={70} y={166} width={160} height={36} tone="info" lines={["Tag on each resource", "Project = portfolio"]} />

      <Connector d="M120 202 V212 H80 V222" />
      <Connector d="M180 202 V212 H220 V222" />

      <ServiceShape href="/icons/azure/cost-budgets.svg" cx={80} y={224} size={36} label="Budget" detail="$50 per month" />
      <ServiceShape href="/icons/azure/cost-analysis.svg" cx={220} y={224} size={36} label="Cost analysis" detail="Grouped by Project" />

      <Connector d="M80 294 V302" />
      <ServiceShape href="/icons/azure/cost-alerts.svg" cx={80} y={304} size={26} label="Email alert" detail="Actual and forecasted" />
    </Canvas>
  );
}

export const budgetAlertsDiagrams: Record<Provider, LabDiagram> = {
  aws: {
    label: "Architecture: AWS Budgets and Cost Explorer track tagged resources against a $50 monthly budget",
    Diagram: AwsDiagram,
    legend: [
      { tone: "setting", text: "The Project tag is on every resource and activated for cost allocation" },
      { tone: "ok", text: "Email alerts on actual and forecasted spend, before the bill arrives" },
      { tone: "blocked", text: "A budget warns. It doesn't stop spending" },
    ],
  },
  azure: {
    label: "Architecture: a Cost Management budget and Cost analysis track tagged resources against a $50 monthly budget",
    Diagram: AzureDiagram,
    legend: [
      { tone: "setting", text: "Each resource is tagged. Resource group tags aren't inherited" },
      { tone: "ok", text: "Email alerts on actual and forecasted cost" },
      { tone: "blocked", text: "The Delete lock stops the storage account from being deleted" },
    ],
  },
};
