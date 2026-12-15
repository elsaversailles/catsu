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
  { id: "rds", icon: "/icons/aws/aurora.svg", name: "Aurora and RDS", description: "Managed relational database service", category: "Database", glyph: "table" },
  { id: "vpc", icon: "/icons/aws/vpc.svg", name: "VPC", description: "Isolated cloud resources", category: "Networking and content delivery", glyph: "network" },
  { id: "cloudfront", icon: "/icons/aws/cloudfront.svg", name: "CloudFront", description: "Global content delivery network", category: "Networking and content delivery", glyph: "network" },
  { id: "route53", icon: "/icons/aws/route-53.svg", name: "Route 53", description: "Scalable DNS and domain name registration", category: "Networking and content delivery", glyph: "network" },
  { id: "cloudwatch", icon: "/icons/aws/cloudwatch.svg", name: "CloudWatch", description: "Monitor resources and applications", category: "Management and governance", keywords: ["alarm", "metrics"], glyph: "bell" },
  { id: "cloudformation", icon: "/icons/aws/cloudformation.svg", name: "CloudFormation", description: "Create and manage resources with templates", category: "Management and governance", glyph: "grid" },
  { id: "organizations", icon: "/icons/aws/organizations.svg", name: "AWS Organizations", description: "Central governance and management across AWS accounts", category: "Management and governance", glyph: "grid" },
  { id: "sns", icon: "/icons/aws/sns.svg", name: "Simple Notification Service", short: "SNS", description: "Managed message topics for pub/sub", category: "Application integration", glyph: "bell" },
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
  { id: "key-vault", icon: "/icons/azure/key-vaults.svg", name: "Key vaults", description: "Safeguard keys and secrets", category: "Security", glyph: "shield" },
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
