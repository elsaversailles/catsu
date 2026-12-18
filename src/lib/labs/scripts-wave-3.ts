import type { LabScript, Spot } from "./scripts";
import type { LabId, Provider } from "./types";

/*
 * Wave 3 lab scripts. Each spot's targets are the exact accessible names of
 * controls the lab's console must render (buttons, links, tabs or menu items
 * in the console, then side-navigation items), so the guided tour can find
 * them. The consoles are built against these names.
 */

const spot = (text: string, ...targets: string[]): Spot => ({ text, targets });

type Wave3Id = Extract<
  LabId,
  | "multi-region-app"
  | "streaming-analytics"
  | "kubernetes-microservices"
  | "landing-zone"
  | "saga-orchestration"
>;

export const WAVE_3_SCRIPTS: Record<Wave3Id, Record<Provider, LabScript>> = {
  "multi-region-app": {
    aws: {
      services: ["dynamodb", "route53", "s3"],
      searchHint: "DynamoDB",
      whereToGo:
        "Start in DynamoDB to replicate the Orders table, and S3 for the assets bucket. Then open Route 53 for routing, the traffic test and the game day. Use the search bar or Console Home.",
      spots: {
        "create-replica": spot("Create the replica table from Tables in DynamoDB.", "Create table", "Tables"),
        "configure-global-routing": spot("Create the hosted zone from Hosted zones in Route 53.", "Create hosted zone", "Hosted zones"),
        "verify-routing": spot("Run a traffic test in the Route 53 traffic simulator.", "Run traffic test", "Traffic simulator"),
        "failover-region": spot("Start the game day from Hosted zones in Route 53.", "Start game day", "Hosted zones"),
        "restore-region": spot("Restore the region from Hosted zones.", "Restore Region", "Hosted zones"),
      },
    },
    azure: {
      services: ["cosmos", "front-door", "storage"],
      searchHint: "Cosmos DB",
      whereToGo:
        "Start in Azure Cosmos DB and Storage accounts for the data tier. Then open Front Door for routing, the traffic test and the game day. Use the search bar or Home.",
      spots: {
        "create-replica": spot("Start here: create the Cosmos DB account with a second write region.", "+ Create", "Create"),
        "configure-global-routing": spot("Create the origin group from Origin groups in Front Door.", "+ Create", "Origin groups"),
        "verify-routing": spot("Run a traffic test in Frontend manager.", "Run traffic test", "Frontend manager"),
        "failover-region": spot("Start the game day from Overview.", "Start game day", "Overview"),
        "restore-region": spot("Restore the region from Overview.", "Restore region", "Overview"),
      },
    },
  },
  "streaming-analytics": {
    aws: {
      services: ["kinesis", "firehose", "managed-flink", "glue", "athena", "s3"],
      searchHint: "Kinesis",
      whereToGo:
        "Start in Kinesis for the stream. Then open Firehose, Managed Service for Apache Flink, Glue, Athena and S3. Use the search bar or Console Home.",
      spots: {
        "create-stream": spot("Create the data stream from Data streams in Kinesis.", "Create data stream", "Data streams"),
        "route-to-lake": spot("Create the delivery stream from Delivery streams in Firehose.", "Create delivery stream", "Delivery streams"),
        "process-windows": spot("Create the Flink application from Applications.", "Create application", "Applications"),
        "catalog-data": spot("Run the crawler from Crawlers in Glue.", "Run crawler", "Crawlers"),
        "verify-results": spot("Run the query in the Athena query editor.", "Run query", "Query editor"),
      },
    },
    azure: {
      services: ["event-hubs", "stream-analytics", "data-lake", "synapse"],
      searchHint: "Event Hubs",
      whereToGo:
        "Start in Event Hubs. Then open Stream Analytics, Data Lake Storage and Synapse. Use the search bar or Home.",
      spots: {
        "create-stream": spot("Create the event hub from the Create page.", "+ Create", "Create"),
        "route-to-lake": spot("Create the container from Containers in Data Lake Storage.", "+ Create", "Containers"),
        "process-windows": spot("Start the query in Stream Analytics.", "Start", "Query"),
        "catalog-data": spot("Create a new SQL script in Synapse.", "New SQL script", "SQL script"),
        "verify-results": spot("Run the query from SQL script in Synapse.", "Run query", "SQL script"),
      },
    },
  },
  "kubernetes-microservices": {
    aws: {
      services: ["eks", "ecr", "vpc"],
      searchHint: "EKS",
      whereToGo:
        "Start in EKS for the cluster. Images are in ECR and the network is in VPC. Use the search bar or Console Home.",
      spots: {
        "create-cluster": spot("Create the cluster from Clusters in EKS.", "Create cluster", "Clusters"),
        "deploy-services": spot("Apply the manifest from Clusters in EKS.", "Apply manifest", "Clusters"),
        "configure-mesh": spot("Create the virtual gateway from Meshes.", "Create virtual gateway", "Meshes"),
        "secure-scale": spot("Apply the policy from Network policies.", "Apply policy", "Network policies"),
        "canary-release": spot("Shift traffic from Canary releases.", "Shift traffic", "Canary releases"),
      },
    },
    azure: {
      services: ["aks", "container-registry", "app-gateway"],
      searchHint: "Kubernetes",
      whereToGo:
        "Start in AKS for the cluster. Images are in ACR and ingress is in Application Gateway. Use the search bar or Home.",
      spots: {
        "create-cluster": spot("Create the cluster from the Create page.", "+ Create", "Create"),
        "deploy-services": spot("Apply the manifest from Kubernetes resources in AKS.", "Apply manifest", "Kubernetes resources"),
        "configure-mesh": spot("Configure the mesh from Service mesh.", "Configure mesh", "Service mesh"),
        "secure-scale": spot("Apply the policy from Network policies.", "Apply policy", "Network policies"),
        "canary-release": spot("Shift traffic from Canary releases.", "Shift traffic", "Canary releases"),
      },
    },
  },
  "landing-zone": {
    aws: {
      services: ["organizations", "identity-center", "cloudtrail", "config", "guardduty", "s3"],
      searchHint: "Organizations",
      whereToGo:
        "Start in Organizations for the account structure. Then open Identity Center, CloudTrail, Config and GuardDuty. Use S3 for the log bucket if needed.",
      spots: {
        "create-structure": spot("Create the organizational unit from AWS accounts.", "Create organizational unit", "AWS accounts"),
        "centralize-security": spot("Create the trail from Trails in CloudTrail.", "Create trail", "Trails"),
        "configure-access": spot("Create the permission set from Permission sets in Identity Center.", "Create permission set", "Permission sets"),
        "apply-guardrails": spot("Create the policy from Policies in Organizations.", "Create policy", "Policies"),
        "verify-compliance": spot("Run the compliance check from Compliance.", "Run compliance check", "Compliance"),
      },
    },
    azure: {
      services: ["management-groups", "policy", "monitor", "defender", "entra"],
      searchHint: "Management groups",
      whereToGo:
        "Start in Management groups. Then open Policy, Monitor/Log Analytics, Defender for Cloud and Entra PIM. Use the search bar or Home.",
      spots: {
        "create-structure": spot("Create the management group from Management groups.", "Create management group", "Management groups"),
        "centralize-security": spot("Enable Defender for Cloud from its page.", "Enable Defender for Cloud", "Defender for Cloud"),
        "configure-access": spot("Create the eligible assignment in PIM.", "Create eligible assignment", "PIM"),
        "apply-guardrails": spot("Assign the policy from Assignments in Azure Policy.", "Assign policy", "Assignments"),
        "verify-compliance": spot("Run the compliance scan from Compliance.", "Run compliance scan", "Compliance"),
      },
    },
  },
  "saga-orchestration": {
    aws: {
      services: ["step-functions", "lambda", "dynamodb", "sqs", "eventbridge"],
      searchHint: "Step Functions",
      whereToGo:
        "Start in Step Functions for the workflow. Functions are in Lambda, idempotency in DynamoDB, and the DLQ and events in SQS/EventBridge.",
      spots: {
        "create-workflow": spot("Create the state machine from State machines in Step Functions.", "Create state machine", "State machines"),
        "add-idempotency": spot("Apply idempotency from State machines.", "Apply idempotency", "State machines"),
        "handle-failures": spot("Configure error handling from State machines.", "Configure error handling", "State machines"),
        "publish-events": spot("Create the rule from Rules in EventBridge.", "Create rule", "Rules"),
        "run-scenarios": spot("Start the execution from Executions in Step Functions.", "Start execution", "Executions"),
      },
    },
    azure: {
      services: ["function-apps", "logic-apps", "service-bus", "cosmos"],
      searchHint: "Function App",
      whereToGo:
        "Start in Function App for the durable orchestration. Then use Cosmos DB and Service Bus for idempotency and events, and Logic Apps for the exception workflow. Use the search bar or Home.",
      spots: {
        "create-workflow": spot("Start here: create the function app that hosts the orchestration.", "+ Create", "Create"),
        "add-idempotency": spot("Configure idempotency in Durable Functions.", "Configure idempotency", "Durable Functions"),
        "handle-failures": spot("Configure error handling in Logic Apps.", "Configure error handling", "Logic Apps"),
        "publish-events": spot("Create the topic from Topics in Service Bus.", "+ Topic", "Topics"),
        "run-scenarios": spot("Start the orchestration from Orchestrations.", "Start orchestration", "Orchestrations"),
      },
    },
  },
};