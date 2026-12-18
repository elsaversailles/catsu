import type { LabId, Provider } from "./types";
import { WAVE_2_SCRIPTS } from "./scripts-wave-2";
import { WAVE_3_SCRIPTS } from "./scripts-wave-3";

/**
 * Lab scripts: what each lab lets the learner open from Console Home, how
 * the guide tells them where to go, and where the spotlight points for each
 * task. The consoles stay generic; this file decides what a lab allows.
 */

export interface Spot {
  /** Shown in the spotlight popover. */
  text: string;
  /**
   * Accessible names of controls to point at, tried in order: buttons,
   * links and tabs in the console first, then navigation items. The first
   * one on screen wins; with none, the popover is centered.
   */
  targets: string[];
}

export interface LabScript {
  /** Service ids from src/lib/cloud/services.ts. The first is the lab's main service. */
  services: string[];
  /** What to type in the search bar to find the main service. */
  searchHint: string;
  /** Plain-language directions shown in the guide while the learner is on Home. */
  whereToGo: string;
  /** Resources already in the sandbox, listed under Recent resources on Azure Home. */
  seedResources?: Array<{ name: string; type: string }>;
  /** One spotlight per task id. */
  spots: Record<string, Spot>;
}

const spot = (text: string, ...targets: string[]): Spot => ({ text, targets });

export const LAB_SCRIPTS: Record<LabId, Record<Provider, LabScript>> = {
  "static-website": {
    aws: {
      services: ["s3"],
      searchHint: "S3",
      whereToGo: "Open Amazon S3. Search for S3 in the top bar, or choose it on Console Home.",
      spots: {
        "create-bucket": spot("Start here: create a general purpose bucket.", "Create bucket"),
        "upload-index": spot("Open your bucket, then choose Upload.", "Upload", "General purpose buckets"),
        "website-hosting": spot("Static website hosting is on the bucket's Properties tab.", "Properties", "General purpose buckets"),
        "block-public-access": spot("Block Public Access is on the bucket's Permissions tab.", "Permissions", "General purpose buckets"),
        "bucket-policy": spot("The bucket policy is on the Permissions tab, below Block Public Access.", "Permissions", "General purpose buckets"),
        "visit-site": spot("The website endpoint is at the bottom of the Properties tab.", "Properties", "General purpose buckets"),
      },
    },
    azure: {
      services: ["storage"],
      searchHint: "Storage accounts",
      whereToGo: "Open Storage accounts. Search for storage in the top bar, or choose it on Home.",
      spots: {
        "create-account": spot("Start here: create a storage account.", "+ Create", "Create storage account"),
        "static-website": spot("Static website is under Data management in the storage account menu.", "Static website", "All storage accounts"),
        "upload-index": spot("Open Containers, then the $web container, and upload your page.", "Containers", "$web"),
        "visit-site": spot("The primary endpoint is on the Static website page.", "Static website"),
        "compare-blob-url": spot("Open index.html in the $web container to find its blob URL.", "$web", "Containers"),
      },
    },
  },
  "secure-account": {
    aws: {
      services: ["iam"],
      searchHint: "IAM",
      whereToGo: "Open IAM. Search for IAM in the top bar, or choose it on Console Home.",
      spots: {
        "root-mfa": spot("The IAM dashboard recommends adding MFA for the root user.", "Add MFA", "Dashboard"),
        "password-policy": spot("The password policy is in Account settings.", "Edit", "Account settings"),
        "create-group": spot("Create the group from User groups.", "Create group", "User groups"),
        "create-user": spot("Create Mia's user from Users.", "Create user", "Users"),
        "test-access": spot("The policy simulator is under Tools.", "Run Simulation", "Policy simulator"),
      },
    },
    azure: {
      services: ["entra", "resource-groups"],
      searchHint: "Entra",
      whereToGo:
        "Open Microsoft Entra ID for the first three tasks. Later, open Resource groups to assign a role. Use the search bar or Home.",
      seedResources: [
        { name: "Sandbox Tenant", type: "Microsoft Entra ID" },
        { name: "rg-portfolio", type: "Resource group" },
        { name: "stportfoliosite", type: "Storage account" },
      ],
      spots: {
        "security-defaults": spot("Security defaults are managed from the tenant's Properties page.", "Manage security defaults", "Properties"),
        "create-user": spot("Create Mia's account from Users.", "+ New user", "Users"),
        "create-group": spot("Create the security group from Groups.", "New group", "Groups"),
        "assign-role": spot("Open the resource group's Access control (IAM) page.", "+ Add", "Access control (IAM)", "Resource groups"),
        "check-access": spot("Check access is the first tab on the Access control (IAM) page.", "Check access", "Access control (IAM)"),
      },
    },
  },
  "budget-alerts": {
    aws: {
      services: ["billing"],
      searchHint: "Billing",
      whereToGo: "Open Billing and Cost Management. Search for billing or budgets in the top bar.",
      spots: {
        "create-budget": spot("Budgets are under Budgets and Planning.", "Create budget", "Budgets"),
        "budget-alerts": spot("Open your budget to check its alerts.", "Budgets"),
        "tag-resources": spot("Tag Editor finds every resource so you can tag them together.", "Search resources", "Tag Editor"),
        "activate-tag": spot("Activate the tag in Cost allocation tags.", "Activate", "Cost allocation tags"),
        "cost-by-tag": spot("Group costs by tag in Cost Explorer.", "Cost Explorer"),
      },
    },
    azure: {
      services: ["cost", "resource-groups"],
      searchHint: "Cost Management",
      whereToGo:
        "Open Cost Management for the budget. Open Resource groups to tag resources and add a lock. Use the search bar or Home.",
      seedResources: [
        { name: "rg-portfolio", type: "Resource group" },
        { name: "stportfolio01", type: "Storage account" },
        { name: "vm-portfolio-web", type: "Virtual machine" },
        { name: "cosmos-portfolio", type: "Azure Cosmos DB account" },
      ],
      spots: {
        "create-budget": spot("Add a budget from the Budgets page.", "+ Add", "Budgets"),
        "budget-alerts": spot("Alert conditions are on the Set alerts step of your budget.", "Budgets"),
        "tag-resources": spot("Each resource has a Tags page. The resource group can assign tags to several at once.", "Assign tags", "Tags", "Resource groups"),
        "resource-lock": spot("Locks are under Settings on the storage account.", "+ Add", "Locks"),
        "cost-by-tag": spot("Group costs by tag in Cost analysis.", "Cost analysis"),
      },
    },
  },
  "nosql-database": {
    aws: {
      services: ["dynamodb"],
      searchHint: "DynamoDB",
      whereToGo: "Open DynamoDB. Search for DynamoDB in the top bar, or choose it on Console Home.",
      spots: {
        "create-table": spot("Create the Orders table from Tables.", "Create table", "Tables"),
        "add-items": spot("Add items from Explore items.", "Create item", "Explore items"),
        "query-items": spot("Switch Explore items to Query, then Run.", "Query", "Explore items"),
        "scan-items": spot("Switch Explore items to Scan, then Run.", "Scan", "Explore items"),
        "enable-pitr": spot("Point-in-time recovery is on the table's Backups tab.", "Backups", "Tables"),
      },
    },
    azure: {
      services: ["cosmos"],
      searchHint: "Cosmos DB",
      whereToGo: "Open Azure Cosmos DB. Search for Cosmos in the top bar, or choose it on Home.",
      spots: {
        "create-account": spot("Start here: create a Cosmos DB account.", "+ Create", "Create"),
        "create-container": spot("Create the container in Data Explorer.", "New Container", "Data Explorer"),
        "add-items": spot("Open the container's Items, then New Item.", "New Item", "Items", "Data Explorer"),
        "query-items": spot("Open a new SQL query in Data Explorer.", "New SQL Query", "Data Explorer"),
        "continuous-backup": spot("The backup policy is under Settings, Backup & Restore.", "Backup & Restore"),
      },
    },
  },
  "virtual-server": {
    aws: {
      services: ["ec2"],
      searchHint: "EC2",
      whereToGo: "Open EC2. Search for EC2 in the top bar, or choose it on Console Home.",
      spots: {
        "launch-instance": spot("Start here: launch an instance.", "Launch instances", "Launch instance", "Instances"),
        "restrict-ssh": spot("Edit the inbound rules of the instance's security group.", "Edit inbound rules", "Security Groups"),
        "review-cpu": spot("CPU utilization is on the instance's Monitoring tab.", "Monitoring", "Instances"),
        "right-size": spot("Stop the instance from Instance state, then change its type from Actions.", "Instance state", "Instances"),
        "cpu-alarm": spot("Create the alarm from Actions, Monitor and troubleshoot.", "Actions", "Instances"),
      },
    },
    azure: {
      services: ["vm"],
      searchHint: "Virtual machines",
      whereToGo: "Open Virtual machines. Search for virtual machines in the top bar, or choose it on Home.",
      spots: {
        "create-vm": spot("Start here: create an Azure virtual machine.", "+ Create", "Create"),
        "restrict-ssh": spot("Inbound port rules are on the VM's Network settings page.", "Network settings"),
        "review-cpu": spot("Percentage CPU is on the Metrics page.", "Metrics"),
        "resize-vm": spot("Pick a smaller size on the Size page.", "Size"),
        "cpu-alert": spot("Create the alert rule from Alerts.", "+ Create", "Alerts"),
      },
    },
  },
  "high-availability": {
    aws: {
      services: ["ec2"],
      searchHint: "Auto Scaling",
      whereToGo: "Open EC2. Auto Scaling groups and load balancers are in its menu. Search for EC2 or Auto Scaling.",
      spots: {
        "create-asg": spot("Create the group from Auto Scaling Groups.", "Create Auto Scaling group", "Auto Scaling Groups"),
        "attach-alb": spot("Check the load balancer and its targets from Load Balancers.", "Load Balancers", "Target Groups"),
        "scaling-policy": spot("Dynamic scaling policies are on the group's Automatic scaling tab.", "Automatic scaling", "Auto Scaling Groups"),
        "az-outage": spot("Start the simulated outage from Resilience testing.", "Resilience testing (simulated)"),
        "unhealthy-alarm": spot("Create the alarm from CloudWatch Alarms.", "Create alarm", "Alarms"),
      },
    },
    azure: {
      services: ["vmss", "lb", "chaos"],
      searchHint: "Scale sets",
      whereToGo:
        "Open Virtual machine scale sets first. Load balancers and Chaos Studio come later. Use the search bar or Home.",
      seedResources: [
        { name: "rg-ha-lab", type: "Resource group" },
        { name: "vnet-ha-lab", type: "Virtual network" },
      ],
      spots: {
        "create-vmss": spot("Start here: create a scale set.", "+ Create", "Create"),
        "load-balancer": spot("Check the health probe and rules on the load balancer.", "Health probes", "Load balancers"),
        "autoscale": spot("Autoscale is on the scale set's Scaling page.", "Scaling"),
        "zone-outage": spot("Start the simulated zone outage in Chaos Studio.", "Chaos Studio (simulated)"),
        "health-alert": spot("Create the alert rule from the load balancer's Alerts page.", "+ Create", "Alerts"),
      },
    },
  },
  ...WAVE_2_SCRIPTS,
  ...WAVE_3_SCRIPTS,
};

export function getLabScript(labId: LabId, provider: Provider): LabScript {
  return LAB_SCRIPTS[labId][provider];
}

export function consoleHref(labId: LabId, provider: Provider): string {
  return `/console/${provider}?lab=${labId}`;
}
