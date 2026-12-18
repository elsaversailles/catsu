import type { LabId, Provider, TaskQuestion } from "./types";
import { WAVE_2_LABS } from "./catalog-wave-2";
import { WAVE_3_LABS } from "./catalog-wave-3";

export interface LabProviderContent {
  /** Service named on the lab version card, for example "Amazon S3". */
  service: string;
  /** One line describing the simulator on the lab version card. */
  detail: string;
  /** The "You will practice" list on the lab page. */
  practice: string[];
  /** One sentence for "What you will build". */
  buildSummary: string;
  consoleHref: string;
  projectTitle: string;
  examTopics: string[];
  services: string[];
  concepts: string[];
  /** The task whose answer fills "A decision I made" on the project page. */
  rationaleTask: string;
  /** One question per task, in task order. Keys must match the simulator's task ids. */
  questions: Record<string, TaskQuestion>;
}

export interface LabDefinition {
  id: LabId;
  number: number;
  /** Wave 1 is beginner, wave 2 intermediate and wave 3 advanced. */
  wave: 1 | 2 | 3;
  title: string;
  summary: string;
  duration: string;
  topics: string;
  providers: Record<Provider, LabProviderContent>;
}

const q = (heading: string, question: string, placeholder: string): TaskQuestion => ({
  heading,
  question,
  placeholder,
});

export const LABS: LabDefinition[] = [
  {
    id: "static-website",
    number: 1,
    wave: 1,
    title: "Host a static website",
    summary: "Create object storage, upload a page, and choose the right access and storage option.",
    duration: "About 30 minutes",
    topics: "Object storage · Security · Storage tiers",
    providers: {
      aws: {
        service: "Amazon S3",
        detail: "Console-style simulator: buckets, uploads, website hosting and bucket policies",
        practice: [
          "Creating a bucket with a globally unique name",
          "Turning off Block Public Access on purpose, for one bucket only",
          "Writing a least-privilege bucket policy for public reads",
        ],
        buildSummary: "A one-page website served from Amazon S3.",
        consoleHref: "/console/aws?lab=static-website",
        projectTitle: "Hosting my first website on Amazon S3",
        examTopics: [
          "CLF-C02 3.6: object storage and storage classes",
          "CLF-C02 2.1: the shared responsibility model",
          "CLF-C02 2.3: least privilege in access policies",
        ],
        services: ["Amazon S3"],
        concepts: [
          "Object storage and buckets",
          "Storage classes",
          "Static website hosting",
          "Block Public Access",
          "Bucket policies and least privilege",
        ],
        rationaleTask: "upload-index",
        questions: {
          "create-bucket": q(
            "Creating an S3 bucket",
            "What is Amazon S3, and why must bucket names be unique across every account?",
            "Amazon S3 is...",
          ),
          "upload-index": q(
            "Uploading my website file",
            "Why did you choose the Standard storage class for index.html?",
            "I chose Standard because...",
          ),
          "website-hosting": q(
            "Turning on static website hosting",
            "What does turning on static website hosting change about the bucket?",
            "Static website hosting lets...",
          ),
          "block-public-access": q(
            "Handling Block Public Access",
            "Why is Block Public Access on by default, and why is it OK to turn it off for this bucket?",
            "Block Public Access is on by default because...",
          ),
          "bucket-policy": q(
            "Writing a bucket policy",
            "What does your bucket policy allow, and why does it grant only s3:GetObject?",
            "My policy lets anyone...",
          ),
          "visit-site": q(
            "Testing my website",
            "What happened when you opened the website endpoint? If you hit an error first, what fixed it?",
            "When I opened the endpoint...",
          ),
        },
      },
      azure: {
        service: "Azure Blob Storage",
        detail: "Portal-style simulator: resource groups, storage accounts, the $web container and access tiers",
        practice: [
          "Creating a resource group and a storage account",
          "Choosing redundancy and an access tier for a real use case",
          "Serving a public site while blob access stays private",
        ],
        buildSummary: "A one-page website served from Azure Blob Storage.",
        consoleHref: "/console/azure?lab=static-website",
        projectTitle: "Hosting my first website on Azure Blob Storage",
        examTopics: [
          "AZ-900: storage accounts and redundancy options",
          "AZ-900: storage access tiers",
          "AZ-900: resource groups and the Azure resource hierarchy",
        ],
        services: ["Azure Blob Storage"],
        concepts: [
          "Resource groups",
          "Storage accounts and redundancy",
          "Access tiers",
          "Static website hosting and the $web container",
          "Anonymous access",
        ],
        rationaleTask: "upload-index",
        questions: {
          "create-account": q(
            "Creating a storage account",
            "What is a resource group, and which redundancy option did you choose and why?",
            "A resource group is...",
          ),
          "static-website": q(
            "Turning on the static website",
            "What happened when you turned on the static website, and what is the $web container for?",
            "When I turned it on, Azure...",
          ),
          "upload-index": q(
            "Uploading my website file",
            "Why did you choose the Hot access tier for index.html?",
            "I chose Hot because...",
          ),
          "visit-site": q(
            "Testing my website",
            "What happened when you opened the primary endpoint? If you hit an error first, what fixed it?",
            "When I opened the endpoint...",
          ),
          "compare-blob-url": q(
            "Comparing the blob URL",
            "Why is the blob URL blocked while the website still loads?",
            "The blob URL is blocked because...",
          ),
        },
      },
    },
  },
  {
    id: "secure-account",
    number: 2,
    wave: 1,
    title: "Lock down a new cloud account",
    summary: "Turn on MFA, set up users and groups, and give a teammate only the access she needs.",
    duration: "About 35 minutes",
    topics: "Identity · MFA · Least privilege",
    providers: {
      aws: {
        service: "AWS IAM",
        detail: "Console-style simulator: root user MFA, password policy, user groups, users and the policy simulator",
        practice: [
          "Protecting the root user with multi-factor authentication",
          "Giving permissions through a user group, not to a person directly",
          "Proving least privilege with the policy simulator",
        ],
        buildSummary: "A secured AWS account where a teammate can read website files and nothing else.",
        consoleHref: "/console/aws?lab=secure-account",
        projectTitle: "Securing a new AWS account with IAM",
        examTopics: [
          "CLF-C02 2.3: protecting the root user and MFA",
          "CLF-C02 2.3: IAM users, groups and least privilege",
          "CLF-C02 2.1: the shared responsibility model",
        ],
        services: ["AWS Identity and Access Management (IAM)"],
        concepts: [
          "Root user protection",
          "Multi-factor authentication (MFA)",
          "Password policies",
          "IAM users and user groups",
          "Least privilege",
        ],
        rationaleTask: "create-group",
        questions: {
          "root-mfa": q(
            "Protecting the root user",
            "Why is the root user so powerful, and what does MFA add to its protection?",
            "The root user can...",
          ),
          "password-policy": q(
            "Setting a password policy",
            "Which password rules did you set, and how do they make passwords harder to guess?",
            "I required...",
          ),
          "create-group": q(
            "Creating a user group",
            "Why did you attach AmazonS3ReadOnlyAccess to the group instead of a broader policy like AdministratorAccess?",
            "I chose read-only access because...",
          ),
          "create-user": q(
            "Creating Mia's user",
            "Why did you add Mia to a group instead of attaching policies to her user directly?",
            "Adding Mia to a group means...",
          ),
          "test-access": q(
            "Testing Mia's permissions",
            "What did the policy simulator show for each action, and why is that the result you want?",
            "The simulator showed...",
          ),
        },
      },
      azure: {
        service: "Microsoft Entra ID",
        detail: "Portal-style simulator: security defaults, users, security groups, role assignments and Check access",
        practice: [
          "Requiring MFA for everyone with security defaults",
          "Managing access through a security group",
          "Assigning the least-privileged role at the right scope",
        ],
        buildSummary: "A secured Azure tenant where a teammate can read website files and nothing else.",
        consoleHref: "/console/azure?lab=secure-account",
        projectTitle: "Securing access to Azure with Microsoft Entra ID",
        examTopics: [
          "AZ-900: Microsoft Entra ID",
          "AZ-900: authentication methods, including MFA",
          "AZ-900: Azure role-based access control (RBAC)",
        ],
        services: ["Microsoft Entra ID", "Azure role-based access control (Azure RBAC)"],
        concepts: [
          "Security defaults and MFA",
          "Users and security groups",
          "Role assignments and scope",
          "Least privilege",
        ],
        rationaleTask: "assign-role",
        questions: {
          "security-defaults": q(
            "Turning on security defaults",
            "What do security defaults turn on, and why does MFA matter for every account?",
            "Security defaults require...",
          ),
          "create-user": q(
            "Creating Mia's account",
            "What is Microsoft Entra ID, and what details did you set for Mia's account?",
            "Microsoft Entra ID is...",
          ),
          "create-group": q(
            "Creating a security group",
            "Why manage access through a group instead of giving it to Mia directly?",
            "Using a group means...",
          ),
          "assign-role": q(
            "Assigning a role",
            "Which role did you assign, at which scope, and why is it the least access Mia needs?",
            "I assigned...",
          ),
          "check-access": q(
            "Checking Mia's access",
            "What did Check access show, and how did Mia get that access?",
            "Check access showed...",
          ),
        },
      },
    },
  },
  {
    id: "budget-alerts",
    number: 3,
    wave: 1,
    title: "Set a budget and stop surprise bills",
    summary: "Create a budget with early alerts, tag resources by project, and read costs by tag.",
    duration: "About 30 minutes",
    topics: "Budgets · Tags · Cost controls",
    providers: {
      aws: {
        service: "AWS Billing and Cost Management",
        detail: "Console-style simulator: AWS Budgets, Tag Editor, cost allocation tags and Cost Explorer",
        practice: [
          "Creating a monthly cost budget with actual and forecasted alerts",
          "Tagging resources so the bill shows who spent what",
          "Grouping costs by project in Cost Explorer",
        ],
        buildSummary: "A $50 monthly budget that warns the team early, with costs grouped by project.",
        consoleHref: "/console/aws?lab=budget-alerts",
        projectTitle: "Controlling AWS costs with budgets and tags",
        examTopics: [
          "CLF-C02 4.2: AWS Budgets and Cost Explorer",
          "CLF-C02 4.2: cost allocation tags",
          "CLF-C02 1.4: cloud economics",
        ],
        services: ["AWS Budgets", "AWS Cost Explorer", "Tag Editor"],
        concepts: [
          "Cost budgets",
          "Actual and forecasted alerts",
          "Resource tags",
          "Cost allocation tags",
          "Cost analysis",
        ],
        rationaleTask: "budget-alerts",
        questions: {
          "create-budget": q(
            "Creating a budget",
            "What budget did you create, and what does a budget do (and not do) when spending goes over it?",
            "My budget...",
          ),
          "budget-alerts": q(
            "Setting up alerts",
            "Which alert thresholds did you set, and why add a forecasted alert as well as an actual one?",
            "I set alerts at...",
          ),
          "tag-resources": q(
            "Tagging resources",
            "What tag did you add, and how do tags help a team understand its bill?",
            "I tagged every resource with...",
          ),
          "activate-tag": q(
            "Activating a cost allocation tag",
            "Why does a tag need to be activated before it shows up in billing reports?",
            "A tag needs to be activated because...",
          ),
          "cost-by-tag": q(
            "Reviewing costs by project",
            "What did Cost Explorer show when you grouped costs by your tag, and which service cost the most?",
            "Cost Explorer showed...",
          ),
        },
      },
      azure: {
        service: "Microsoft Cost Management",
        detail: "Portal-style simulator: budgets, alert conditions, tags, resource locks and Cost analysis",
        practice: [
          "Creating a monthly budget with actual and forecasted alerts",
          "Tagging every resource, not just the resource group",
          "Protecting a resource from deletion with a lock",
        ],
        buildSummary: "A $50 monthly budget that warns the team early, with costs grouped by project.",
        consoleHref: "/console/azure?lab=budget-alerts",
        projectTitle: "Controlling Azure costs with budgets, tags and locks",
        examTopics: [
          "AZ-900: cost management capabilities in Azure",
          "AZ-900: the purpose of tags",
          "AZ-900: the purpose of resource locks",
        ],
        services: ["Microsoft Cost Management", "Azure tags", "Azure resource locks"],
        concepts: [
          "Budgets",
          "Actual and forecasted alerts",
          "Tags and tag inheritance",
          "Resource locks",
          "Cost analysis",
        ],
        rationaleTask: "budget-alerts",
        questions: {
          "create-budget": q(
            "Creating a budget",
            "What budget did you create, and what happens (and doesn't happen) when spending passes it?",
            "My budget...",
          ),
          "budget-alerts": q(
            "Setting up alerts",
            "Which alert conditions did you set, and why include a forecasted alert?",
            "I set alerts at...",
          ),
          "tag-resources": q(
            "Tagging resources",
            "Why wasn't tagging the resource group enough, and how do tags help a team read its bill?",
            "Tags on the resource group...",
          ),
          "resource-lock": q(
            "Locking a resource",
            "Which lock type did you choose, and how is it different from the other lock type?",
            "I chose the Delete lock because...",
          ),
          "cost-by-tag": q(
            "Reviewing costs by project",
            "What did Cost analysis show when you grouped costs by your tag?",
            "Cost analysis showed...",
          ),
        },
      },
    },
  },
  {
    id: "nosql-database",
    number: 4,
    wave: 1,
    title: "Store data in a NoSQL database",
    summary: "Design a table for an order app, add items, and compare a query with a scan.",
    duration: "About 30 minutes",
    topics: "Databases · Keys · Backups",
    providers: {
      aws: {
        service: "Amazon DynamoDB",
        detail: "Console-style simulator: tables, partition and sort keys, items, query, scan and backups",
        practice: [
          "Choosing a partition key and sort key for real queries",
          "Querying one customer's orders instead of scanning everything",
          "Turning on point-in-time recovery",
        ],
        buildSummary: "An Orders table for a bakery app, designed for fast lookups by customer.",
        consoleHref: "/console/aws?lab=nosql-database",
        projectTitle: "Storing orders in Amazon DynamoDB",
        examTopics: [
          "CLF-C02 3.4: NoSQL databases (DynamoDB)",
          "CLF-C02 3.4: AWS managed databases",
          "CLF-C02 3.6: backups",
        ],
        services: ["Amazon DynamoDB"],
        concepts: [
          "NoSQL tables and items",
          "Partition and sort keys",
          "Query versus scan",
          "On-demand capacity",
          "Point-in-time recovery",
        ],
        rationaleTask: "create-table",
        questions: {
          "create-table": q(
            "Creating a DynamoDB table",
            "Why is customerId the partition key and orderDate the sort key for this table?",
            "customerId is the partition key because...",
          ),
          "add-items": q(
            "Adding items",
            "How is a DynamoDB item different from a row in a spreadsheet or a relational table?",
            "A DynamoDB item...",
          ),
          "query-items": q(
            "Querying a customer's orders",
            "What did your query return, and why does a query need the partition key?",
            "My query returned...",
          ),
          "scan-items": q(
            "Running a scan",
            "How did the scan differ from the query, and why are scans costly on big tables?",
            "The scan...",
          ),
          "enable-pitr": q(
            "Turning on point-in-time recovery",
            "What does point-in-time recovery protect against, and how far back can you restore?",
            "Point-in-time recovery protects against...",
          ),
        },
      },
      azure: {
        service: "Azure Cosmos DB",
        detail: "Portal-style simulator: Cosmos DB accounts, Data Explorer, partition keys, SQL queries and backups",
        practice: [
          "Choosing an API and capacity mode for a small app",
          "Picking a partition key for real queries",
          "Comparing request charges for queries",
        ],
        buildSummary: "An Orders container for a bakery app, partitioned for fast lookups by customer.",
        consoleHref: "/console/azure?lab=nosql-database",
        projectTitle: "Storing orders in Azure Cosmos DB",
        examTopics: ["AZ-900: platform as a service (PaaS)", "AZ-900: the consumption-based model"],
        services: ["Azure Cosmos DB"],
        concepts: [
          "The API for NoSQL",
          "Serverless capacity",
          "Containers and partition keys",
          "JSON items and SQL queries",
          "Request units",
          "Continuous backup",
        ],
        rationaleTask: "create-container",
        questions: {
          "create-account": q(
            "Creating a Cosmos DB account",
            "Why did you choose the API for NoSQL and the serverless capacity mode for this app?",
            "I chose serverless because...",
          ),
          "create-container": q(
            "Creating a container",
            "Why is /customerId a good partition key for the Orders container?",
            "/customerId is a good partition key because...",
          ),
          "add-items": q(
            "Adding items",
            "What does each item need, and how is a JSON item different from a row in a relational table?",
            "Each item needs...",
          ),
          "query-items": q(
            "Querying a customer's orders",
            "What did your query return, and why did filtering on the partition key use fewer request units?",
            "My query returned...",
          ),
          "continuous-backup": q(
            "Turning on continuous backup",
            "What does continuous backup let you do that periodic backup doesn't?",
            "Continuous backup lets me...",
          ),
        },
      },
    },
  },
  {
    id: "virtual-server",
    number: 5,
    wave: 1,
    title: "Launch and right-size a virtual server",
    summary: "Launch a web server, lock down its firewall, then resize it to match real usage.",
    duration: "About 40 minutes",
    topics: "Compute · Networking · Pricing",
    providers: {
      aws: {
        service: "Amazon EC2",
        detail: "Console-style simulator: launch an instance, security groups, CPU metrics, instance types and alarms",
        practice: [
          "Launching an instance and reading the firewall warnings",
          "Closing SSH to the internet",
          "Right-sizing from real CPU metrics and pricing",
        ],
        buildSummary: "A small Linux web server, sized to its real traffic, with a CPU alarm.",
        consoleHref: "/console/aws?lab=virtual-server",
        projectTitle: "Launching and right-sizing an Amazon EC2 web server",
        examTopics: [
          "CLF-C02 3.3: EC2 instance types",
          "CLF-C02 3.5: security groups",
          "CLF-C02 1.4: rightsizing",
          "CLF-C02 4.1: compute purchasing options",
        ],
        services: ["Amazon EC2", "Amazon CloudWatch"],
        concepts: [
          "Instance types and AMIs",
          "Security groups",
          "Rightsizing",
          "On-Demand pricing",
          "CloudWatch metrics and alarms",
        ],
        rationaleTask: "right-size",
        questions: {
          "launch-instance": q(
            "Launching an EC2 instance",
            "Which AMI, instance type and firewall rules did you choose when you launched the server, and why?",
            "I launched...",
          ),
          "restrict-ssh": q(
            "Locking down SSH",
            "Why is SSH open to 0.0.0.0/0 risky, and what did you change it to?",
            "SSH open to the internet is risky because...",
          ),
          "review-cpu": q(
            "Reading the CPU metrics",
            "What did a week of CPU metrics show about how busy the server is?",
            "The CPU metrics showed...",
          ),
          "right-size": q(
            "Right-sizing the server",
            "Which instance type did you move to, why did it need to be stopped first, and how much does it save each month?",
            "I moved to...",
          ),
          "cpu-alarm": q(
            "Setting a CloudWatch alarm",
            "What does your alarm watch for, and what happens when it goes off?",
            "My alarm watches...",
          ),
        },
      },
      azure: {
        service: "Azure Virtual Machines",
        detail: "Portal-style simulator: create a VM, network security group rules, metrics, sizes and alert rules",
        practice: [
          "Creating a VM and the resources that come with it",
          "Closing SSH to the internet",
          "Resizing from real CPU metrics and pricing",
        ],
        buildSummary: "A small Linux web server, sized to its real traffic, with a CPU alert.",
        consoleHref: "/console/azure?lab=virtual-server",
        projectTitle: "Launching and right-sizing an Azure virtual machine",
        examTopics: [
          "AZ-900: virtual machine options",
          "AZ-900: the resources required for virtual machines",
          "AZ-900: factors that affect costs in Azure",
          "AZ-900: Azure Monitor alerts",
        ],
        services: ["Azure Virtual Machines", "Azure Monitor"],
        concepts: [
          "VM sizes and images",
          "Network security groups",
          "Resources a VM needs",
          "Rightsizing",
          "Azure Monitor alerts",
        ],
        rationaleTask: "resize-vm",
        questions: {
          "create-vm": q(
            "Creating a virtual machine",
            "Which image, size and inbound ports did you choose, and what other resources did Azure create with the VM?",
            "I created...",
          ),
          "restrict-ssh": q(
            "Locking down SSH",
            "Why is SSH open to any source risky, and what did you change the rule to?",
            "SSH open to any source is risky because...",
          ),
          "review-cpu": q(
            "Reading the CPU metrics",
            "What did a week of CPU metrics show about how busy the VM is?",
            "The CPU metrics showed...",
          ),
          "resize-vm": q(
            "Resizing the virtual machine",
            "Which size did you move to, and how much does it save each month?",
            "I resized to...",
          ),
          "cpu-alert": q(
            "Setting an alert rule",
            "What does your alert rule watch for, and who gets notified?",
            "My alert rule watches...",
          ),
        },
      },
    },
  },
  {
    id: "high-availability",
    number: 6,
    wave: 1,
    title: "Explain high availability",
    summary: "Spread a web app across failure zones, then watch it keep running when one zone fails.",
    duration: "About 40 minutes",
    topics: "Regions · Availability zones · Scaling",
    providers: {
      aws: {
        service: "Amazon EC2 Auto Scaling",
        detail: "Console-style simulator: Auto Scaling groups, Application Load Balancers, scaling policies and alarms",
        practice: [
          "Spreading servers across two Availability Zones",
          "Putting a load balancer with health checks in front",
          "Watching the app survive an Availability Zone outage",
        ],
        buildSummary: "A web app on servers in two Availability Zones behind a load balancer.",
        consoleHref: "/console/aws?lab=high-availability",
        projectTitle: "Building a highly available web app on AWS",
        examTopics: [
          "CLF-C02 3.2: Regions and Availability Zones",
          "CLF-C02 3.3: auto scaling and load balancers",
          "CLF-C02 1.1: high availability and elasticity",
        ],
        services: ["Amazon EC2 Auto Scaling", "Elastic Load Balancing", "Amazon CloudWatch"],
        concepts: [
          "Regions and Availability Zones",
          "High availability",
          "Load balancing and health checks",
          "Auto scaling and elasticity",
          "CloudWatch alarms",
        ],
        rationaleTask: "create-asg",
        questions: {
          "create-asg": q(
            "Spreading servers across Availability Zones",
            "What is an Availability Zone, and why did you spread the servers across two of them?",
            "An Availability Zone is...",
          ),
          "attach-alb": q(
            "Adding a load balancer",
            "What does the load balancer do, and how do health checks help it?",
            "The load balancer...",
          ),
          "scaling-policy": q(
            "Adding a scaling policy",
            "How does your scaling policy decide when to add or remove servers?",
            "My scaling policy...",
          ),
          "az-outage": q(
            "Surviving an outage",
            "What happened to the website and the servers when one Availability Zone went down?",
            "When the Availability Zone went down...",
          ),
          "unhealthy-alarm": q(
            "Alarming on unhealthy servers",
            "What does your alarm watch for, and when would you also use a second AWS Region?",
            "My alarm watches...",
          ),
        },
      },
      azure: {
        service: "Azure Virtual Machine Scale Sets",
        detail: "Portal-style simulator: zone-redundant scale sets, Azure Load Balancer, autoscale and alert rules",
        practice: [
          "Spreading a scale set across availability zones",
          "Putting a load balancer with a health probe in front",
          "Watching the app survive a zone outage",
        ],
        buildSummary: "A web app on VMs in two availability zones behind a load balancer.",
        consoleHref: "/console/azure?lab=high-availability",
        projectTitle: "Building a highly available web app on Azure",
        examTopics: [
          "AZ-900: availability zones",
          "AZ-900: Virtual Machine Scale Sets",
          "AZ-900: high availability and scalability",
          "AZ-900: Azure Monitor alerts",
        ],
        services: ["Azure Virtual Machine Scale Sets", "Azure Load Balancer", "Azure Monitor"],
        concepts: [
          "Regions and availability zones",
          "High availability",
          "Load balancing and health probes",
          "Autoscale and scalability",
          "Azure Monitor alerts",
        ],
        rationaleTask: "create-vmss",
        questions: {
          "create-vmss": q(
            "Spreading VMs across availability zones",
            "What is an availability zone, and why did you spread the scale set across more than one?",
            "An availability zone is...",
          ),
          "load-balancer": q(
            "Adding a load balancer",
            "What does the load balancer do, and how does the health probe help it?",
            "The load balancer...",
          ),
          autoscale: q(
            "Turning on autoscale",
            "How do your autoscale rules decide when to add or remove instances?",
            "My autoscale rules...",
          ),
          "zone-outage": q(
            "Surviving an outage",
            "What happened to the website and the instances when one zone went down?",
            "When the zone went down...",
          ),
          "health-alert": q(
            "Alerting on unhealthy instances",
            "What does your alert watch for, and when would you use a second region or a region pair?",
            "My alert watches...",
          ),
        },
      },
    },
  },
  ...WAVE_2_LABS,
  ...WAVE_3_LABS,
];

/** Labs in a wave, in order. */
export function labsInWave(wave: 1 | 2 | 3): LabDefinition[] {
  return LABS.filter((lab) => lab.wave === wave);
}

export function getLab(id: LabId): LabDefinition {
  const lab = LABS.find((item) => item.id === id);
  if (!lab) {
    throw new Error(`Unknown lab: ${id}`);
  }
  return lab;
}

export function getLabContent(id: LabId, provider: Provider): LabProviderContent {
  return getLab(id).providers[provider];
}

export const PROVIDER_NAMES: Record<Provider, string> = {
  aws: "AWS",
  azure: "Microsoft Azure",
};
