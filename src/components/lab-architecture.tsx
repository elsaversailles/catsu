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
import { diagram as multiRegionAppAws } from "./diagrams/multi-region-app-aws";
import { diagram as multiRegionAppAzure } from "./diagrams/multi-region-app-azure";
import { diagram as streamingAnalyticsAws } from "./diagrams/streaming-analytics-aws";
import { diagram as streamingAnalyticsAzure } from "./diagrams/streaming-analytics-azure";
import { diagram as kubernetesMicroservicesAws } from "./diagrams/kubernetes-microservices-aws";
import { diagram as kubernetesMicroservicesAzure } from "./diagrams/kubernetes-microservices-azure";
import { diagram as landingZoneAws } from "./diagrams/landing-zone-aws";
import { diagram as landingZoneAzure } from "./diagrams/landing-zone-azure";
import { diagram as sagaOrchestrationAws } from "./diagrams/saga-orchestration-aws";
import { diagram as sagaOrchestrationAzure } from "./diagrams/saga-orchestration-azure";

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
  "multi-region-app": { aws: multiRegionAppAws, azure: multiRegionAppAzure },
  "streaming-analytics": { aws: streamingAnalyticsAws, azure: streamingAnalyticsAzure },
  "kubernetes-microservices": { aws: kubernetesMicroservicesAws, azure: kubernetesMicroservicesAzure },
  "landing-zone": { aws: landingZoneAws, azure: landingZoneAzure },
  "saga-orchestration": { aws: sagaOrchestrationAws, azure: sagaOrchestrationAzure },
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
  "multi-region-app": {
    aws: { src: "/icons/aws/route-53.svg", label: "Amazon Route 53" },
    azure: { src: "/icons/azure/front-door.svg", label: "Azure Front Door and CDN Profiles" },
  },
  "streaming-analytics": {
    aws: { src: "/icons/aws/kinesis.svg", label: "Amazon Kinesis Data Streams" },
    azure: { src: "/icons/azure/event-hubs.svg", label: "Azure Event Hubs" },
  },
  "kubernetes-microservices": {
    aws: { src: "/icons/aws/eks.svg", label: "Amazon Elastic Kubernetes Service" },
    azure: { src: "/icons/azure/aks.svg", label: "Azure Kubernetes Service" },
  },
  "landing-zone": {
    aws: { src: "/icons/aws/organizations.svg", label: "AWS Organizations" },
    azure: { src: "/icons/azure/management-groups.svg", label: "Management Groups" },
  },
  "saga-orchestration": {
    aws: { src: "/icons/aws/step-functions.svg", label: "AWS Step Functions" },
    azure: { src: "/icons/azure/logic-apps.svg", label: "Azure Logic Apps" },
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
