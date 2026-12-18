import type { Provider } from "@/lib/labs/types";

/**
 * The services a learner can find from Console Home, the services menu and
 * the search bar. Only some have a simulator; each lab's script says which
 * ones the learner may open.
 */
export interface CloudService {
  id: string;
  name: string;
  /** Shorter name some menus use, like "S3". */
  short?: string;
  description: string;
  category: string;
  /** Extra words that should find the service in search. */
  keywords?: string[];
  glyph: ServiceGlyph;
  /**
   * The provider's official icon for the service, an unmodified copy from
   * its architecture icon package (see public/icons/README.md).
   */
  icon: string;
}

export type ServiceGlyph = "storage" | "shield" | "wallet" | "table" | "server" | "network" | "bell" | "grid" | "tag";

export const AWS_SERVICES: CloudService[] = [
  {
    id: "s3", icon: "/icons/aws/amazon-s3.svg",
    name: "Amazon S3",
    short: "S3",
    description: "Scalable storage in the cloud",
    category: "Storage",
    keywords: ["bucket", "object storage", "static website", "simple storage service"],
    glyph: "storage",
  },
  {
    id: "iam", icon: "/icons/aws/iam.svg",
    name: "IAM",
    description: "Manage access to AWS resources",
    category: "Security, identity, and compliance",
    keywords: ["identity and access management", "users", "groups", "mfa", "policy", "policies"],
    glyph: "shield",
  },
  {
    id: "billing", icon: "/icons/aws/billing-and-cost-management.svg",
    name: "Billing and Cost Management",
    description: "View and pay bills, analyze and govern your spending",
    category: "Cloud financial management",
    keywords: ["budgets", "cost explorer", "cost allocation tags", "tag editor", "billing", "cost"],
    glyph: "wallet",
  },
  {
    id: "dynamodb", icon: "/icons/aws/dynamodb.svg",
    name: "DynamoDB",
    description: "Managed NoSQL database",
    category: "Database",
    keywords: ["nosql", "table", "items", "database"],
    glyph: "table",
  },
  {
    id: "ec2", icon: "/icons/aws/ec2.svg",
    name: "EC2",
    description: "Virtual servers in the cloud",
    category: "Compute",
    keywords: ["instance", "instances", "virtual server", "security group", "auto scaling", "load balancer", "elastic load balancing"],
    glyph: "server",
  },
  { id: "lambda", icon: "/icons/aws/lambda.svg", name: "Lambda", description: "Run code without thinking about servers", category: "Compute", glyph: "server" },
  { id: "rds", icon: "/icons/aws/rds.svg", name: "Aurora and RDS", short: "RDS", description: "Managed relational database service", category: "Database", keywords: ["mysql", "postgres", "relational"], glyph: "table" },
  { id: "vpc", icon: "/icons/aws/vpc.svg", name: "VPC", description: "Isolated cloud resources", category: "Networking and content delivery", glyph: "network" },
  { id: "cloudfront", icon: "/icons/aws/cloudfront.svg", name: "CloudFront", description: "Global content delivery network", category: "Networking and content delivery", glyph: "network" },
  { id: "route53", icon: "/icons/aws/route-53.svg", name: "Route 53", description: "Scalable DNS and domain name registration", category: "Networking and content delivery", glyph: "network" },
  { id: "cloudwatch", icon: "/icons/aws/cloudwatch.svg", name: "CloudWatch", description: "Monitor resources and applications", category: "Management and governance", keywords: ["alarm", "metrics"], glyph: "bell" },
  { id: "cloudformation", icon: "/icons/aws/cloudformation.svg", name: "CloudFormation", description: "Create and manage resources with templates", category: "Management and governance", glyph: "grid" },
  { id: "organizations", icon: "/icons/aws/organizations.svg", name: "AWS Organizations", description: "Central governance and management across AWS accounts", category: "Management and governance", glyph: "grid" },
  { id: "api-gateway", icon: "/icons/aws/api-gateway.svg", name: "API Gateway", description: "Build, deploy and manage APIs", category: "Networking and content delivery", keywords: ["rest", "api", "http"], glyph: "network" },
  { id: "sqs", icon: "/icons/aws/sqs.svg", name: "Simple Queue Service", short: "SQS", description: "Managed message queues", category: "Application integration", keywords: ["queue", "messages", "dead-letter"], glyph: "bell" },
  { id: "eventbridge", icon: "/icons/aws/eventbridge.svg", name: "Amazon EventBridge", short: "EventBridge", description: "Serverless event bus that routes events between applications", category: "Application integration", keywords: ["events", "rules", "event bus"], glyph: "bell" },
  { id: "ecr", icon: "/icons/aws/ecr.svg", name: "Elastic Container Registry", short: "ECR", description: "Store and share container images", category: "Containers", keywords: ["docker", "images", "registry"], glyph: "storage" },
  { id: "ecs", icon: "/icons/aws/ecs.svg", name: "Elastic Container Service", short: "ECS", description: "Run containers with Fargate or EC2", category: "Containers", keywords: ["containers", "fargate", "tasks"], glyph: "server" },
  { id: "codebuild", icon: "/icons/aws/codebuild.svg", name: "CodeBuild", description: "Build and test code", category: "Developer tools", keywords: ["build", "buildspec", "ci"], glyph: "grid" },
  { id: "codepipeline", icon: "/icons/aws/codepipeline.svg", name: "CodePipeline", description: "Release software with continuous delivery", category: "Developer tools", keywords: ["pipeline", "ci/cd", "deploy"], glyph: "grid" },
  { id: "xray", icon: "/icons/aws/x-ray.svg", name: "X-Ray", description: "Trace requests across your application", category: "Developer tools", keywords: ["traces", "trace map", "tracing"], glyph: "grid" },
  { id: "sns", icon: "/icons/aws/sns.svg", name: "Simple Notification Service", short: "SNS", description: "Managed message topics for pub/sub", category: "Application integration", glyph: "bell" },
{ id: "kinesis", icon: "/icons/aws/kinesis.svg", name: "Amazon Kinesis Data Streams", short: "Kinesis", description: "Collect and process real-time streaming data", category: "Analytics", keywords: ["streaming", "real-time", "data streams", "shards"], glyph: "bell" },
{ id: "firehose", icon: "/icons/aws/firehose.svg", name: "Amazon Data Firehose", short: "Firehose", description: "Load streaming data into data stores and analytics tools", category: "Analytics", keywords: ["streaming", "delivery stream", "kinesis firehose", "etl"], glyph: "bell" },
{ id: "glue", icon: "/icons/aws/glue.svg", name: "AWS Glue", description: "Discover, prepare and integrate data for analytics", category: "Analytics", keywords: ["etl", "data catalog", "crawler", "spark", "data integration"], glyph: "grid" },
{ id: "athena", icon: "/icons/aws/athena.svg", name: "Amazon Athena", description: "Query data in S3 using standard SQL", category: "Analytics", keywords: ["sql", "query", "serverless", "presto", "s3"], glyph: "table" },
{ id: "managed-flink", icon: "/icons/aws/managed-flink.svg", name: "Amazon Managed Service for Apache Flink", short: "Managed Flink", description: "Process streaming data with Apache Flink", category: "Analytics", keywords: ["flink", "streaming", "real-time", "kinesis analytics"], glyph: "grid" },
{ id: "eks", icon: "/icons/aws/eks.svg", name: "Amazon Elastic Kubernetes Service", short: "EKS", description: "Run Kubernetes clusters without managing the control plane", category: "Containers", keywords: ["kubernetes", "k8s", "cluster", "containers"], glyph: "server" },
{ id: "app-mesh", icon: "/icons/aws/app-mesh.svg", name: "AWS App Mesh", description: "Monitor and control microservices with a service mesh", category: "Networking and content delivery", keywords: ["service mesh", "microservices", "envoy", "traffic"], glyph: "network" },
{ id: "identity-center", icon: "/icons/aws/identity-center.svg", name: "AWS IAM Identity Center", short: "IAM Identity Center", description: "Single sign-on access to AWS accounts and applications", category: "Security, identity, and compliance", keywords: ["sso", "single sign-on", "permission sets", "workforce identity"], glyph: "shield" },
{ id: "config", icon: "/icons/aws/config.svg", name: "AWS Config", description: "Track resource configurations and changes", category: "Management and governance", keywords: ["compliance", "rules", "configuration recorder", "change history"], glyph: "grid" },
{ id: "guardduty", icon: "/icons/aws/guardduty.svg", name: "Amazon GuardDuty", description: "Detect threats across AWS accounts and workloads", category: "Security, identity, and compliance", keywords: ["threat detection", "security", "findings", "malware"], glyph: "shield" },
{ id: "cloudtrail", icon: "/icons/aws/cloudtrail.svg", name: "AWS CloudTrail", description: "Track user activity and API calls across AWS", category: "Management and governance", keywords: ["audit", "api calls", "logs", "events", "governance"], glyph: "grid" },
{ id: "step-functions", icon: "/icons/aws/step-functions.svg", name: "AWS Step Functions", short: "Step Functions", description: "Coordinate distributed applications with visual workflows", category: "Application integration", keywords: ["workflow", "state machine", "orchestration", "serverless"], glyph: "grid" },
];

export const AZURE_SERVICES: CloudService[] = [
  {
    id: "storage", icon: "/icons/azure/storage-accounts.svg",
    name: "Storage accounts",
    description: "Durable, highly available storage for blobs, files, queues and tables",
    category: "Storage",
    keywords: ["blob", "static website", "container", "azure storage"],
    glyph: "storage",
  },
  {
    id: "entra", icon: "/icons/azure/entra-id.svg",
    name: "Microsoft Entra ID",
    description: "Identity and access management for users and groups",
    category: "Identity",
    keywords: ["azure active directory", "aad", "users", "groups", "security defaults", "mfa"],
    glyph: "shield",
  },
  {
    id: "resource-groups", icon: "/icons/azure/resource-groups.svg",
    name: "Resource groups",
    description: "Containers that hold related resources",
    category: "General",
    keywords: ["rg", "access control", "iam", "role assignment", "tags", "locks"],
    glyph: "grid",
  },
  {
    id: "cost", icon: "/icons/azure/cost-management.svg",
    name: "Cost Management",
    description: "Analyze and optimize your cloud spend",
    category: "Management and governance",
    keywords: ["budgets", "cost analysis", "cost alerts", "billing"],
    glyph: "wallet",
  },
  {
    id: "cosmos", icon: "/icons/azure/cosmos-db.svg",
    name: "Azure Cosmos DB",
    description: "Fully managed NoSQL and relational database",
    category: "Databases",
    keywords: ["nosql", "database", "data explorer", "cosmos"],
    glyph: "table",
  },
  {
    id: "vm", icon: "/icons/azure/virtual-machine.svg",
    name: "Virtual machines",
    description: "Linux and Windows virtual machines",
    category: "Compute",
    keywords: ["vm", "virtual machine", "server", "network security group", "nsg"],
    glyph: "server",
  },
  {
    id: "vmss", icon: "/icons/azure/vm-scale-sets.svg",
    name: "Virtual machine scale sets",
    description: "Groups of load balanced virtual machines",
    category: "Compute",
    keywords: ["vmss", "scale set", "autoscale"],
    glyph: "server",
  },
  {
    id: "lb", icon: "/icons/azure/load-balancers.svg",
    name: "Load balancers",
    description: "Distribute traffic across virtual machines",
    category: "Networking",
    keywords: ["load balancer", "health probe", "backend pool"],
    glyph: "network",
  },
  {
    id: "chaos", icon: "/icons/azure/chaos-studio.svg",
    name: "Chaos Studio",
    description: "Run controlled fault experiments (simulated)",
    category: "Management and governance",
    keywords: ["outage", "zone down", "experiment", "fault"],
    glyph: "bell",
  },
  { id: "subscriptions", icon: "/icons/azure/subscriptions.svg", name: "Subscriptions", description: "Billing and access boundaries for resources", category: "General", glyph: "tag" },
  { id: "all-resources", icon: "/icons/azure/all-resources.svg", name: "All resources", description: "Every resource you can access", category: "General", glyph: "grid" },
  { id: "dashboard", icon: "/icons/azure/dashboard.svg", name: "Dashboard", description: "Pin views of your resources to one page", category: "General", glyph: "grid" },
  { id: "vnet", icon: "/icons/azure/virtual-networks.svg", name: "Virtual networks", description: "Private networks for your resources", category: "Networking", glyph: "network" },
  { id: "monitor", icon: "/icons/azure/monitor.svg", name: "Monitor", description: "Monitor your apps and infrastructure", category: "Management and governance", keywords: ["alerts", "metrics"], glyph: "bell" },
  { id: "defender", icon: "/icons/azure/defender-for-cloud.svg", name: "Microsoft Defender for Cloud", description: "Secure your apps and infrastructure", category: "Security", glyph: "shield" },
  { id: "app-services", icon: "/icons/azure/app-services.svg", name: "App Services", description: "Host web apps and APIs", category: "Web", glyph: "server" },
  { id: "sql", icon: "/icons/azure/sql-database.svg", name: "SQL databases", description: "Managed relational databases", category: "Databases", glyph: "table" },
  { id: "function-apps", icon: "/icons/azure/function-apps.svg", name: "Function App", description: "Run event-driven code without managing servers", category: "Compute", keywords: ["functions", "serverless", "http trigger"], glyph: "server" },
  { id: "api-management", icon: "/icons/azure/api-management.svg", name: "API Management services", description: "Publish, secure and analyze APIs", category: "Integration", keywords: ["api", "apim", "gateway"], glyph: "network" },
  { id: "event-grid", icon: "/icons/azure/event-grid-topics.svg", name: "Event Grid", description: "Route events from Azure services to handlers", category: "Integration", keywords: ["events", "system topics", "event subscriptions"], glyph: "bell" },
  { id: "service-bus", icon: "/icons/azure/service-bus.svg", name: "Service Bus", description: "Reliable cloud messaging with queues and topics", category: "Integration", keywords: ["queue", "messages", "dead-letter"], glyph: "bell" },
  { id: "container-registry", icon: "/icons/azure/container-registries.svg", name: "Container registries", description: "Store and manage container images", category: "Containers", keywords: ["acr", "docker", "images"], glyph: "storage" },
  { id: "container-apps", icon: "/icons/azure/container-apps.svg", name: "Container Apps", description: "Run containerized apps without managing servers", category: "Containers", keywords: ["containers", "revisions", "aca"], glyph: "server" },
  { id: "app-gateway", icon: "/icons/azure/application-gateways.svg", name: "Application gateways", description: "Layer 7 load balancing for web traffic", category: "Networking", keywords: ["load balancer", "waf", "layer 7"], glyph: "network" },
  { id: "network-watcher", icon: "/icons/azure/network-watcher.svg", name: "Network Watcher", description: "Monitor and diagnose network conditions", category: "Networking", keywords: ["connection troubleshoot", "ip flow verify"], glyph: "network" },
  { id: "app-insights", icon: "/icons/azure/application-insights.svg", name: "Application Insights", description: "Monitor the performance and failures of your apps", category: "Management and governance", keywords: ["apm", "traces", "application map", "kql"], glyph: "bell" },
  { id: "key-vault", icon: "/icons/azure/key-vaults.svg", name: "Key vaults", description: "Safeguard keys and secrets", category: "Security", glyph: "shield" },
{ id: "front-door", icon: "/icons/azure/front-door.svg", name: "Azure Front Door", short: "Front Door", description: "Global entry point for fast, secure web apps", category: "Networking", keywords: ["cdn", "waf", "load balancing", "front door"], glyph: "network" },
{ id: "event-hubs", icon: "/icons/azure/event-hubs.svg", name: "Azure Event Hubs", short: "Event Hubs", description: "Big data streaming platform and event ingestion", category: "Analytics", keywords: ["streaming", "event ingestion", "kafka", "telemetry"], glyph: "bell" },
{ id: "stream-analytics", icon: "/icons/azure/stream-analytics.svg", name: "Azure Stream Analytics", short: "Stream Analytics", description: "Run real-time analytics on streaming data", category: "Analytics", keywords: ["streaming", "real-time", "sql", "iot", "query"], glyph: "table" },
{ id: "data-lake", icon: "/icons/azure/data-lake.svg", name: "Azure Data Lake Storage", short: "Data Lake Storage", description: "Scalable data lake storage for big data analytics", category: "Storage", keywords: ["data lake", "big data", "hdfs", "gen2", "adls"], glyph: "storage" },
{ id: "synapse", icon: "/icons/azure/synapse.svg", name: "Azure Synapse Analytics", short: "Synapse", description: "Analytics service for data integration, warehousing and big data", category: "Analytics", keywords: ["sql pool", "spark", "data warehouse", "pipelines", "synapse"], glyph: "table" },
{ id: "aks", icon: "/icons/azure/aks.svg", name: "Azure Kubernetes Service", short: "AKS", description: "Managed Kubernetes for deploying containerized applications", category: "Containers", keywords: ["kubernetes", "k8s", "cluster", "containers"], glyph: "server" },
{ id: "management-groups", icon: "/icons/azure/management-groups.svg", name: "Management groups", description: "Organize subscriptions into a hierarchy for governance", category: "Management and governance", keywords: ["hierarchy", "governance", "subscriptions", "policy"], glyph: "grid" },
{ id: "policy", icon: "/icons/azure/policy.svg", name: "Azure Policy", description: "Create and manage policies that enforce resource rules", category: "Management and governance", keywords: ["compliance", "governance", "deny", "audit", "policy"], glyph: "grid" },
{ id: "logic-apps", icon: "/icons/azure/logic-apps.svg", name: "Azure Logic Apps", short: "Logic Apps", description: "Automate workflows and integrate apps and data", category: "Integration", keywords: ["workflow", "integration", "connectors", "automation"], glyph: "grid" },
{ id: "pim", icon: "/icons/azure/entra-id.svg", name: "Microsoft Entra Privileged Identity Management", short: "PIM", description: "Manage, control and monitor privileged access", category: "Identity", keywords: ["pim", "privileged", "just-in-time", "roles", "eligible assignments"], glyph: "shield" },
];

export function servicesFor(provider: Provider): CloudService[] {
  return provider === "aws" ? AWS_SERVICES : AZURE_SERVICES;
}

export function findService(provider: Provider, id: string): CloudService | undefined {
  return servicesFor(provider).find((service) => service.id === id);
}

/** Search like the console's top bar: name, short name, description and keywords, best matches first. */
export function searchServices(provider: Provider, query: string): CloudService[] {
  const term = query.trim().toLowerCase();
  if (!term) {
    return [];
  }
  const score = (service: CloudService): number => {
    const names = [service.name, service.short ?? ""].map((name) => name.toLowerCase());
    if (names.some((name) => name === term)) return 4;
    if (names.some((name) => name.startsWith(term) || name.split(" ").some((word) => word.startsWith(term)))) return 3;
    if ((service.keywords ?? []).some((keyword) => keyword.includes(term))) return 2;
    if (names.some((name) => name.includes(term)) || service.description.toLowerCase().includes(term)) return 1;
    return 0;
  };
  return servicesFor(provider)
    .map((service) => ({ service, score: score(service) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.service);
}
