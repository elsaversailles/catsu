import Image from "next/image";
import type { LabId, Provider } from "@/lib/labs/types";
import { budgetAlertsDiagrams } from "./diagrams/budget-alerts";
import { highAvailabilityDiagrams } from "./diagrams/high-availability";
import { Legend, type LabDiagram } from "./diagrams/kit";
import { nosqlDatabaseDiagrams } from "./diagrams/nosql-database";
import { secureAccountDiagrams } from "./diagrams/secure-account";
import { staticWebsiteDiagrams } from "./diagrams/static-website";
import { virtualServerDiagrams } from "./diagrams/virtual-server";
import { diagram as serverlessApiAws } from "./diagrams/serverless-api-aws";
import { diagram as serverlessApiAzure } from "./diagrams/serverless-api-azure";
import { diagram as filePipelineAws } from "./diagrams/file-pipeline-aws";
import { diagram as filePipelineAzure } from "./diagrams/file-pipeline-azure";
import { diagram as threeTierAppAws } from "./diagrams/three-tier-app-aws";
import { diagram as threeTierAppAzure } from "./diagrams/three-tier-app-azure";
import { diagram as containerCicdAws } from "./diagrams/container-cicd-aws";
import { diagram as containerCicdAzure } from "./diagrams/container-cicd-azure";
import { diagram as incidentResponseAws } from "./diagrams/incident-response-aws";
import { diagram as incidentResponseAzure } from "./diagrams/incident-response-azure";

const DIAGRAMS: Record<LabId, Record<Provider, LabDiagram>> = {
  "static-website": staticWebsiteDiagrams,
  "secure-account": secureAccountDiagrams,
  "budget-alerts": budgetAlertsDiagrams,
  "nosql-database": nosqlDatabaseDiagrams,
  "virtual-server": virtualServerDiagrams,
  "high-availability": highAvailabilityDiagrams,
  "serverless-api": { aws: serverlessApiAws, azure: serverlessApiAzure },
  "file-pipeline": { aws: filePipelineAws, azure: filePipelineAzure },
  "three-tier-app": { aws: threeTierAppAws, azure: threeTierAppAzure },
  "container-cicd": { aws: containerCicdAws, azure: containerCicdAzure },
  "incident-response": { aws: incidentResponseAws, azure: incidentResponseAzure },
};

function isLabId(value: string): value is LabId {
  return value in DIAGRAMS;
}

export function LabArchitecture({ labId = "static-website", provider }: { labId?: LabId | string; provider: Provider }) {
  const diagram = isLabId(labId) ? DIAGRAMS[labId][provider] : null;
  if (!diagram) {
    return null;
  }
  const { Diagram } = diagram;
  return (
    <figure aria-label={diagram.label}>
      <Diagram />
      <Legend items={diagram.legend} />
    </figure>
  );
}

/** The main service icon on each lab version card, from the official icon packages. */
export const SERVICE_ICONS: Record<LabId, Record<Provider, { src: string; label: string }>> = {
  "static-website": {
    aws: { src: "/icons/aws/amazon-s3.svg", label: "Amazon Simple Storage Service (Amazon S3)" },
    azure: { src: "/icons/azure/storage-accounts.svg", label: "Storage Accounts" },
  },
  "secure-account": {
    aws: { src: "/icons/aws/iam.svg", label: "AWS Identity and Access Management (IAM)" },
    azure: { src: "/icons/azure/users.svg", label: "Microsoft Entra ID Users" },
  },
  "budget-alerts": {
    aws: { src: "/icons/aws/budgets.svg", label: "AWS Budgets" },
    azure: { src: "/icons/azure/cost-management.svg", label: "Cost Management" },
  },
  "nosql-database": {
    aws: { src: "/icons/aws/dynamodb.svg", label: "Amazon DynamoDB" },
    azure: { src: "/icons/azure/cosmos-db.svg", label: "Azure Cosmos DB" },
  },
  "virtual-server": {
    aws: { src: "/icons/aws/ec2.svg", label: "Amazon EC2" },
    azure: { src: "/icons/azure/virtual-machine.svg", label: "Virtual Machine" },
  },
  "high-availability": {
    aws: { src: "/icons/aws/ec2-auto-scaling.svg", label: "Amazon EC2 Auto Scaling" },
    azure: { src: "/icons/azure/vm-scale-sets.svg", label: "Virtual Machine Scale Sets" },
  },
  "serverless-api": {
    aws: { src: "/icons/aws/api-gateway.svg", label: "Amazon API Gateway" },
    azure: { src: "/icons/azure/api-management.svg", label: "API Management Services" },
  },
  "file-pipeline": {
    aws: { src: "/icons/aws/eventbridge.svg", label: "Amazon EventBridge" },
    azure: { src: "/icons/azure/event-grid-topics.svg", label: "Event Grid Topics" },
  },
  "three-tier-app": {
    aws: { src: "/icons/aws/vpc.svg", label: "Amazon Virtual Private Cloud (Amazon VPC)" },
    azure: { src: "/icons/azure/virtual-networks.svg", label: "Virtual Networks" },
  },
  "container-cicd": {
    aws: { src: "/icons/aws/codepipeline.svg", label: "AWS CodePipeline" },
    azure: { src: "/icons/azure/container-apps.svg", label: "Container Apps Environments" },
  },
  "incident-response": {
    aws: { src: "/icons/aws/cloudwatch.svg", label: "Amazon CloudWatch" },
    azure: { src: "/icons/azure/application-insights.svg", label: "Application Insights" },
  },
};

export function ProviderServiceIcon({
  provider,
  labId = "static-website",
  size = 32,
}: {
  provider: Provider;
  labId?: LabId;
  size?: number;
}) {
  const icon = SERVICE_ICONS[labId][provider];
  return <Image src={icon.src} alt={icon.label} width={size} height={size} unoptimized className="shrink-0" />;
}
