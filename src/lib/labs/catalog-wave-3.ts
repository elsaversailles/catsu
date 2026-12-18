import type { LabDefinition } from "./catalog";
import type { TaskQuestion } from "./types";

/*
 * Wave 3: advanced labs. Each lab designs a resilient system from several
 * services, in an AWS version and a Microsoft Azure version.
 *
 * Task ids are a contract: each lab's simulator returns tasks with exactly
 * these ids, in this order, and the lab script has one spotlight per id.
 */

const q = (heading: string, question: string, placeholder: string): TaskQuestion => ({ heading, question, placeholder });

export const WAVE_3_LABS: LabDefinition[] = [
  {
    id: "multi-region-app",
    number: 12,
    wave: 3,
    title: "Build a multi-region active-active application",
    summary: "Serve an order application from two Regions, replicate its data, and keep taking orders when one Region goes down.",
    duration: "About 75 minutes",
    topics: "Multi-region · Resilience · Global networking",
    providers: {
      aws: {
        service: "Amazon Route 53",
        detail: "Console-style simulator: DynamoDB global tables, S3 replication, Route 53 latency records, health checks and CloudFront",
        practice: [
          "Replicating an order table and its assets into a second Region",
          "Routing users to both Regions with latency records and health checks",
          "Running a Region-outage game day and restoring service without losing orders",
        ],
        buildSummary: "An active-active order application that answers from the closest healthy AWS Region and survives a Region failure.",
        consoleHref: "/console/aws?lab=multi-region-app",
        projectTitle: "Running an active-active order application across AWS Regions",
        examTopics: [
          "SAA-C03 Domain 2: design highly available and fault-tolerant architectures",
          "SAA-C03 Domain 3: design high-performing database solutions",
          "SAP-C02 Domain 2: design for new solutions",
        ],
        services: ["Amazon Route 53", "Amazon CloudFront", "Amazon DynamoDB", "Amazon S3"],
        concepts: [
          "Active-active architecture",
          "Latency-based routing",
          "Health checks and failover",
          "Data replication and consistency",
          "RPO and RTO",
        ],
        rationaleTask: "configure-global-routing",
        questions: {
          "create-replica": q(
            "Replicating the data tier",
            "What do a DynamoDB global table and S3 Cross-Region Replication each copy, and what can still arrive late or conflict?",
            "I replicated the order table and assets because...",
          ),
          "configure-global-routing": q(
            "Routing users to both Regions",
            "How do latency records, health checks and CloudFront work together to send a user to the fastest healthy Region?",
            "Route 53 uses the latency records to...",
          ),
          "verify-routing": q(
            "Testing global routing",
            "Which Region did each simulated location reach, and how did you prove that latency and health determined the answer?",
            "North American traffic reached...",
          ),
          "failover-region": q(
            "Surviving a Region outage",
            "What happened to DNS answers and in-flight orders when us-east-1 failed, and how did you prove that no orders were lost?",
            "When us-east-1 failed...",
          ),
          "restore-region": q(
            "Recovering and proving resilience",
            "How did you restore us-east-1 without sending traffic to a stale copy, and which evidence showed that the architecture met its RPO and RTO?",
            "I restored the Region by...",
          ),
        },
      },
      azure: {
        service: "Azure Front Door",
        detail: "Portal-style simulator: Cosmos DB multi-region writes, object replication and Front Door origin groups with health probes",
        practice: [
          "Enabling multi-region writes and resolving conflicts in Cosmos DB",
          "Balancing two regional origins through Azure Front Door",
          "Disabling a failed Region, restoring it and documenting the recovery evidence",
        ],
        buildSummary: "An active-active order application behind Azure Front Door, with a multi-region data tier and tested regional failover.",
        consoleHref: "/console/azure?lab=multi-region-app",
        projectTitle: "Running an active-active order application across Azure Regions",
        examTopics: [
          "AZ-305: design business continuity solutions",
          "AZ-305: design infrastructure solutions",
          "AZ-104: configure load balancing",
        ],
        services: ["Azure Front Door", "Azure Cosmos DB", "Azure Blob Storage"],
        concepts: [
          "Active-active architecture",
          "Latency-based routing",
          "Health probes and failover",
          "Multi-region writes and conflict resolution",
          "RPO and RTO",
        ],
        rationaleTask: "configure-global-routing",
        questions: {
          "create-replica": q(
            "Making the data tier multi-region",
            "Why does multi-region write need a conflict-resolution policy, and what does storage replication protect that it does not?",
            "I enabled multi-region writes because...",
          ),
          "configure-global-routing": q(
            "Routing users through Front Door",
            "How do the origin group, health probes, weights and priorities decide which Region receives each request?",
            "The Front Door origin group sends traffic...",
          ),
          "verify-routing": q(
            "Testing global routing",
            "Which origin served each simulated location, and how did session behavior confirm that users stayed on a consistent path?",
            "Traffic from each location reached...",
          ),
          "failover-region": q(
            "Surviving a Region outage",
            "What happened after you disabled the primary origin, and how did you confirm that active sessions and orders survived?",
            "After I disabled the primary origin...",
          ),
          "restore-region": q(
            "Recovering and proving resilience",
            "How did health probes control the restored origin's return, and what did your final report show about RPO, RTO and order integrity?",
            "I re-enabled the origin and...",
          ),
        },
      },
    },
  },
  {
    id: "streaming-analytics",
    number: 13,
    wave: 3,
    title: "Create a real-time streaming analytics platform",
    summary: "Ingest clickstream events, process them in time windows, and make curated data queryable while handling late and malformed records.",
    duration: "About 70 minutes",
    topics: "Streaming · Data lakes · Real-time analytics",
    providers: {
      aws: {
        service: "Amazon Kinesis Data Streams",
        detail: "Console-style simulator: Kinesis shards, Firehose delivery, Flink windowing, Glue catalogs and Athena queries",
        practice: [
          "Designing partition keys and shard capacity for an uneven event stream",
          "Building windowed stream processing with late-data handling",
          "Landing raw and curated data in S3 and querying it with partition projection",
        ],
        buildSummary: "A clickstream platform that streams events through Kinesis and Flink into S3, then answers Athena queries over curated data.",
        consoleHref: "/console/aws?lab=streaming-analytics",
        projectTitle: "Building a real-time clickstream analytics platform on AWS",
        examTopics: [
          "SAA-C03 Domain 3: design high-performing data ingestion and transformation solutions",
          "SAA-C03 Domain 3: design high-performing and scalable storage solutions",
          "DVA-C02 Domain 1: develop code for applications hosted on AWS",
        ],
        services: ["Amazon Kinesis Data Streams", "Amazon Data Firehose", "Amazon Managed Service for Apache Flink", "Amazon S3", "AWS Glue", "Amazon Athena", "AWS Lambda"],
        concepts: [
          "Stream partitioning and hot shards",
          "Buffering and cost",
          "Tumbling windows and watermarks",
          "Late and malformed data",
          "Partition projection",
        ],
        rationaleTask: "process-windows",
        questions: {
          "create-stream": q(
            "Creating and scaling the stream",
            "How does your partition-key choice spread events across shards, and what workload would still create a hot shard?",
            "I chose the partition key because...",
          ),
          "route-to-lake": q(
            "Delivering events to the data lake",
            "Why does Firehose buffer before writing to S3, and what happens to records that the transform Lambda rejects?",
            "Firehose buffers records so...",
          ),
          "process-windows": q(
            "Building the streaming application",
            "How do the tumbling window and watermark decide when a result is emitted, and where does a late event go?",
            "The watermark tells Flink...",
          ),
          "catalog-data": q(
            "Cataloging and querying the data",
            "Why did you use partition projection instead of waiting for a crawler to add every partition, and what does the external table describe?",
            "Partition projection lets Athena...",
          ),
          "verify-results": q(
            "Validating the pipeline",
            "What did your Athena query show for valid, malformed and late events, and which metric revealed the hot shard you fixed?",
            "The validation query showed...",
          ),
        },
      },
      azure: {
        service: "Azure Event Hubs",
        detail: "Portal-style simulator: Event Hubs partitions, Stream Analytics windows, a hierarchical data lake and Synapse serverless SQL",
        practice: [
          "Creating an event hub with partitions and an independent consumer group",
          "Writing a windowed Stream Analytics query with explicit late-data policies",
          "Querying curated and error data through Synapse serverless SQL",
        ],
        buildSummary: "A clickstream platform that ingests events with Event Hubs, processes them in Stream Analytics and stores queryable results in a data lake.",
        consoleHref: "/console/azure?lab=streaming-analytics",
        projectTitle: "Building a real-time clickstream analytics platform on Azure",
        examTopics: [
          "DP-203: design and develop data processing",
          "DP-203: design and implement data storage",
          "DP-203: process data by using Azure Synapse Analytics",
        ],
        services: ["Azure Event Hubs", "Azure Stream Analytics", "Azure Data Lake Storage", "Azure Synapse Analytics"],
        concepts: [
          "Stream partitioning and hot partitions",
          "Buffering and throughput units",
          "Tumbling windows and event time",
          "Late and malformed data",
          "Serverless SQL and external tables",
        ],
        rationaleTask: "process-windows",
        questions: {
          "create-stream": q(
            "Creating the Event Hubs namespace",
            "Why do partition count and consumer groups matter when more than one downstream application reads the same stream?",
            "I set the partition count because...",
          ),
          "route-to-lake": q(
            "Creating the data lake",
            "What belongs in the raw, curated and errors containers, and why does the storage account need a hierarchical namespace?",
            "The raw container holds...",
          ),
          "process-windows": q(
            "Writing the streaming query",
            "How do TIMESTAMP BY and TumblingWindow define event time, and what do your late-arrival and out-of-order policies do?",
            "TIMESTAMP BY uses...",
          ),
          "catalog-data": q(
            "Querying the lake with Synapse",
            "How do OPENROWSET and the external table expose curated files to SQL without copying them into a dedicated pool?",
            "The serverless SQL query reads...",
          ),
          "verify-results": q(
            "Validating the pipeline",
            "What did the Synapse query reveal about valid, malformed and late events, and how did throughput units affect the run?",
            "The Synapse results showed...",
          ),
        },
      },
    },
  },
  {
    id: "kubernetes-microservices",
    number: 14,
    wave: 3,
    title: "Run microservices on Kubernetes with progressive delivery",
    summary: "Deploy a service-to-service application on managed Kubernetes, secure its network, scale it, and ship a canary with an automatic safety check.",
    duration: "About 75 minutes",
    topics: "Kubernetes · Service mesh · Progressive delivery",
    providers: {
      aws: {
        service: "Amazon EKS",
        detail: "Console-style simulator: an EKS cluster, ECR workloads, App Mesh routes, network policies, HPA and canary analysis",
        practice: [
          "Creating an EKS cluster with private access, logging and workload identity",
          "Deploying probed microservices behind an App Mesh ingress path",
          "Applying network policies and HPA, then promoting or rolling back a weighted canary",
        ],
        buildSummary: "A microservices application on Amazon EKS with App Mesh traffic control, network isolation, autoscaling and a guarded canary release.",
        consoleHref: "/console/aws?lab=kubernetes-microservices",
        projectTitle: "Running a progressively delivered microservices application on Amazon EKS",
        examTopics: [
          "DVA-C02 Domain 3: prepare application artifacts to be deployed to AWS",
          "DVA-C02 Domain 3: automate deployment testing",
          "SAA-C03 Domain 2: design highly available and fault-tolerant architectures",
        ],
        services: ["Amazon EKS", "Amazon ECR", "AWS App Mesh", "Elastic Load Balancing", "Amazon CloudWatch"],
        concepts: [
          "Kubernetes control plane and node groups",
          "Deployments, Services and probes",
          "Service mesh and ingress",
          "Network policies and HPA",
          "Canary releases and automated rollback",
        ],
        rationaleTask: "canary-release",
        questions: {
          "create-cluster": q(
            "Creating the EKS cluster",
            "Why did you combine a private endpoint, control-plane logging and OIDC instead of treating cluster creation as a single default choice?",
            "I configured the cluster endpoint because...",
          ),
          "deploy-services": q(
            "Deploying the microservices",
            "How do the readiness probe, liveness probe and resource requests protect users during startup and load?",
            "The readiness probe prevents...",
          ),
          "configure-mesh": q(
            "Connecting the mesh and ingress",
            "How does a request travel from the ALB through the App Mesh virtual gateway to the right virtual service?",
            "The request enters through...",
          ),
          "secure-scale": q(
            "Securing east-west traffic and scaling",
            "Which pod-to-pod calls do your network policies still allow, and which metric makes the HPA add capacity?",
            "The network policies allow...",
          ),
          "canary-release": q(
            "Releasing a canary safely",
            "What did the weighted routes and metric check show, and why did you promote the canary or roll it back?",
            "I sent the first share of traffic to the canary and...",
          ),
        },
      },
      azure: {
        service: "Azure Kubernetes Service",
        detail: "Portal-style simulator: an AKS node pool, ACR workloads, the Istio add-on, network policies, HPA and canary analysis",
        practice: [
          "Creating an AKS cluster with managed identity, Azure CNI and monitoring",
          "Deploying probed microservices through the Istio ingress path",
          "Applying network policies and HPA, then promoting or rolling back a weighted canary",
        ],
        buildSummary: "A microservices application on AKS with Istio traffic control, network isolation, autoscaling and a guarded canary release.",
        consoleHref: "/console/azure?lab=kubernetes-microservices",
        projectTitle: "Running a progressively delivered microservices application on AKS",
        examTopics: [
          "AZ-104: provision and manage Azure Kubernetes Service (AKS)",
          "AZ-204: implement containerized solutions",
          "AZ-400: implement progressive exposure deployment",
        ],
        services: ["Azure Kubernetes Service", "Azure Container Registry", "Azure Application Gateway for Containers", "Azure Monitor"],
        concepts: [
          "Kubernetes control plane and node pools",
          "Deployments, Services and probes",
          "Istio service mesh and ingress",
          "Network policies and HPA",
          "Canary releases and automated rollback",
        ],
        rationaleTask: "canary-release",
        questions: {
          "create-cluster": q(
            "Creating the AKS cluster",
            "Why do managed identity, Azure CNI and monitoring change the way the cluster pulls images, assigns pod IPs and reports health?",
            "I chose a managed identity because...",
          ),
          "deploy-services": q(
            "Deploying the microservices",
            "How do the readiness probe, liveness probe and resource requests protect users during startup and load?",
            "The readiness probe prevents...",
          ),
          "configure-mesh": q(
            "Enabling the Istio mesh and ingress",
            "How do the Gateway and VirtualService direct a request from Application Gateway for Containers to the intended service version?",
            "The Gateway accepts...",
          ),
          "secure-scale": q(
            "Securing east-west traffic and scaling",
            "Which pod-to-pod calls do your network policies still allow, and which metric makes the HPA add capacity?",
            "The network policies allow...",
          ),
          "canary-release": q(
            "Releasing a canary safely",
            "What did the Istio traffic weights and metric check show, and why did you promote the canary or roll it back?",
            "I sent the first share of traffic to the canary and...",
          ),
        },
      },
    },
  },
  {
    id: "landing-zone",
    number: 15,
    wave: 3,
    title: "Build an enterprise landing zone with zero-trust controls",
    summary: "Structure multiple accounts or subscriptions with centralized security, tightly scoped access, preventative guardrails and remediation.",
    duration: "About 75 minutes",
    topics: "Governance · Zero trust · Compliance",
    providers: {
      aws: {
        service: "AWS Organizations",
        detail: "Console-style simulator: OUs and accounts, organization CloudTrail, Config aggregation, Identity Center and SCPs",
        practice: [
          "Designing an OU structure with separate security, infrastructure and workload accounts",
          "Centralizing audit logs and delegating threat detection",
          "Testing permission sets and SCPs, then remediating noncompliant resources",
        ],
        buildSummary: "A multi-account AWS landing zone with centralized security, permission-set access and organization-wide preventative guardrails.",
        consoleHref: "/console/aws?lab=landing-zone",
        projectTitle: "Building a zero-trust multi-account landing zone on AWS",
        examTopics: [
          "SAP-C02 Domain 1: design solutions for organizational complexity",
          "SAP-C02 Domain 1: design a multi-account AWS environment",
          "SAA-C03 Domain 1: design secure access to AWS resources",
        ],
        services: ["AWS Organizations", "AWS CloudTrail", "AWS Config", "Amazon GuardDuty", "AWS IAM Identity Center", "Amazon S3"],
        concepts: [
          "Organizational hierarchy and delegated administration",
          "Centralized logging",
          "Permission sets and least privilege",
          "Preventative guardrails",
          "Compliance and remediation",
        ],
        rationaleTask: "apply-guardrails",
        questions: {
          "create-structure": q(
            "Organizing accounts and OUs",
            "Why do log-archive, audit, production and development belong in different places in the hierarchy, and what would you add next?",
            "I placed the accounts in these OUs because...",
          ),
          "centralize-security": q(
            "Centralizing logs and threat detection",
            "How do an organization trail, a Config aggregator and delegated GuardDuty administration answer an auditor's question about coverage?",
            "The organization trail records...",
          ),
          "configure-access": q(
            "Granting access through permission sets",
            "Why assign permission sets to groups at account scope instead of creating long-lived users in every account?",
            "The permission set gives...",
          ),
          "apply-guardrails": q(
            "Blocking unsafe actions with SCPs",
            "Which action did each SCP deny, and why do permission sets not override a preventative guardrail?",
            "The Region-deny policy...",
          ),
          "verify-compliance": q(
            "Testing and remediating compliance",
            "Which deployment test failed, how did you remediate the resource, and what evidence would you hand to an auditor?",
            "The noncompliant resource was...",
          ),
        },
      },
      azure: {
        service: "Management Groups",
        detail: "Portal-style simulator: management groups, Log Analytics, Defender for Cloud, PIM assignments and Azure Policy remediation",
        practice: [
          "Arranging production and development subscriptions under Platform and LandingZones groups",
          "Centralizing activity logs and security posture with scoped privileged access",
          "Deploying policy guardrails and completing remediation tasks with audit evidence",
        ],
        buildSummary: "An Azure landing zone organized by management groups, with centralized security, PIM-controlled access and enforced Azure Policy.",
        consoleHref: "/console/azure?lab=landing-zone",
        projectTitle: "Building a zero-trust landing zone with Azure management groups",
        examTopics: [
          "AZ-104: manage Azure subscriptions and management groups",
          "AZ-104: manage access by using Azure RBAC",
          "AZ-305: design governance solutions",
        ],
        services: ["Azure Management Groups", "Azure Monitor", "Microsoft Defender for Cloud", "Microsoft Entra ID", "Azure Policy", "Azure RBAC"],
        concepts: [
          "Management hierarchy and policy inheritance",
          "Centralized logging",
          "Permission sets and PIM",
          "Preventative guardrails",
          "Compliance and remediation",
        ],
        rationaleTask: "apply-guardrails",
        questions: {
          "create-structure": q(
            "Organizing subscriptions with management groups",
            "Why put Platform, LandingZones and Sandbox at different levels, and what policy would you expect each child scope to inherit?",
            "I moved the subscriptions because...",
          ),
          "centralize-security": q(
            "Centralizing logs and security",
            "How do Activity Log export, diagnostic settings, a Log Analytics workspace and Defender for Cloud give one security view?",
            "The Activity Log now...",
          ),
          "configure-access": q(
            "Securing privileged access",
            "Why make access eligible through PIM with approval instead of permanently assigning a powerful role?",
            "The eligible assignment lets...",
          ),
          "apply-guardrails": q(
            "Enforcing Azure Policy",
            "What does each policy assignment prevent or deploy, and how does inheritance determine its effective scope?",
            "The allowed-locations policy...",
          ),
          "verify-compliance": q(
            "Testing and remediating compliance",
            "Which deployment test failed, what did the remediation task change, and what evidence proves the scope is compliant now?",
            "The remediation task fixed...",
          ),
        },
      },
    },
  },
  {
    id: "saga-orchestration",
    number: 16,
    wave: 3,
    title: "Orchestrate a distributed transaction with sagas",
    summary: "Coordinate inventory, payment and shipping as one order saga, with idempotent work, controlled retries and compensating actions.",
    duration: "About 70 minutes",
    topics: "Sagas · Orchestration · Event-driven design",
    providers: {
      aws: {
        service: "AWS Step Functions",
        detail: "Console-style simulator: a Standard state machine, DynamoDB idempotency records, retries, compensations and EventBridge events",
        practice: [
          "Orchestrating inventory, payment and shipping as separate stateful tasks",
          "Making duplicate starts harmless with an idempotency key and conditional writes",
          "Exercising retries, compensations and dead-letter handling under realistic failures",
        ],
        buildSummary: "An order saga in Step Functions that reserves stock, charges payment and ships once, while compensating safely when a step fails.",
        consoleHref: "/console/aws?lab=saga-orchestration",
        projectTitle: "Orchestrating a resilient order saga with AWS Step Functions",
        examTopics: [
          "SAA-C03 Domain 2: design scalable and loosely coupled architectures",
          "DVA-C02 Domain 1: develop code for applications hosted on AWS",
          "DVA-C02 Domain 1: use data stores in application development",
        ],
        services: ["AWS Step Functions", "Amazon DynamoDB", "Amazon EventBridge", "Amazon SQS", "AWS Lambda"],
        concepts: [
          "Saga pattern and orchestration",
          "Idempotency",
          "Retries with backoff and jitter",
          "Compensation and dead-lettering",
          "Event-driven completion",
        ],
        rationaleTask: "handle-failures",
        questions: {
          "create-workflow": q(
            "Building the order workflow",
            "Why is this a saga instead of one distributed transaction, and what does Step Functions know about each task's outcome?",
            "I modeled the order as a saga because...",
          ),
          "add-idempotency": q(
            "Making the workflow idempotent",
            "How do the idempotency key and conditional write stop a duplicate start from reserving stock or charging twice?",
            "When the same order starts twice...",
          ),
          "handle-failures": q(
            "Adding retries, timeouts and compensation",
            "Which errors deserve a retry, and when do RefundPayment and ReleaseInventory run instead of a retry?",
            "I retry only...",
          ),
          "publish-events": q(
            "Publishing order events",
            "What does the EventBridge execution-status event contain, and why does the SQS consumer need its own failure handling?",
            "The completion event includes...",
          ),
          "run-scenarios": q(
            "Proving the saga under failure",
            "What happened in the payment-decline, out-of-stock, shipping-timeout and duplicate-order runs, and which state history proved it?",
            "In the payment-decline run...",
          ),
        },
      },
      azure: {
        service: "Azure Logic Apps",
        detail: "Portal-style simulator: Durable Functions orchestration, Cosmos idempotency records, Service Bus messaging and Logic Apps exception paths",
        practice: [
          "Coordinating inventory, payment and shipping with Durable Functions activities",
          "Making duplicate starts harmless with Cosmos conditional writes and Service Bus deduplication",
          "Exercising retries, compensation and dead-letter handling through an exception workflow",
        ],
        buildSummary: "An order saga driven by Durable Functions, with idempotent activities, compensating transactions and Service Bus completion events.",
        consoleHref: "/console/azure?lab=saga-orchestration",
        projectTitle: "Orchestrating a resilient order saga on Azure",
        examTopics: [
          "AZ-204: develop message-based solutions",
          "AZ-204: develop event-based solutions",
          "AZ-204: implement Azure Functions",
        ],
        services: ["Azure Durable Functions", "Azure Logic Apps", "Azure Cosmos DB", "Azure Service Bus", "Azure Functions"],
        concepts: [
          "Saga pattern and durable orchestration",
          "Idempotency and duplicate detection",
          "Retries with backoff and jitter",
          "Compensation and dead-lettering",
          "Event-driven completion",
        ],
        rationaleTask: "handle-failures",
        questions: {
          "create-workflow": q(
            "Building the durable orchestration",
            "How do the orchestrator, activity functions and task hub preserve progress without holding a transaction open across services?",
            "The orchestrator records...",
          ),
          "add-idempotency": q(
            "Making the workflow idempotent",
            "How do the Cosmos idempotency record and Service Bus duplicate detection stop a repeated start from doing the work twice?",
            "When the same order starts twice...",
          ),
          "handle-failures": q(
            "Adding retries, timeouts and compensation",
            "How do activity retry policies and the Logic Apps run-after path decide between a retry, compensation and a dead-lettered message?",
            "The retry policy handles...",
          ),
          "publish-events": q(
            "Publishing order events",
            "Why do notifications and audit need separate Service Bus subscriptions, and what must each consumer do before completing a message?",
            "The notification subscription...",
          ),
          "run-scenarios": q(
            "Proving the saga under failure",
            "What happened in the payment-decline, out-of-stock, shipping-timeout and duplicate-order runs, and which orchestration history proved it?",
            "In the payment-decline run...",
          ),
        },
      },
    },
  },
];