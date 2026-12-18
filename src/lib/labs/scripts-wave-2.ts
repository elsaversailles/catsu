import type { LabScript, Spot } from "./scripts";
import type { LabId, Provider } from "./types";

/*
 * Wave 2 lab scripts. Each spot's targets are the exact accessible names of
 * controls the lab's console must render (buttons, links, tabs or menu items
 * in the console, then side-navigation items), so the guided tour can find
 * them. The consoles are built against these names.
 */

const spot = (text: string, ...targets: string[]): Spot => ({ text, targets });

type Wave2Id = Extract<LabId, "serverless-api" | "file-pipeline" | "three-tier-app" | "container-cicd" | "incident-response">;

export const WAVE_2_SCRIPTS: Record<Wave2Id, Record<Provider, LabScript>> = {
  "serverless-api": {
    aws: {
      services: ["dynamodb", "lambda", "api-gateway"],
      searchHint: "DynamoDB",
      whereToGo:
        "Start in DynamoDB to create the table. Then open Lambda for the function and API Gateway for the API. Use the search bar or Console Home.",
      spots: {
        "create-table": spot("Start here: create the Products table from Tables.", "Create table", "Tables"),
        "create-function": spot("Create the function from Functions in Lambda.", "Create function", "Functions"),
        "create-api": spot("Create a REST API from APIs in API Gateway.", "Create API", "APIs"),
        "deploy-api": spot("Deploy the API from its Resources page.", "Deploy API", "Resources"),
        "test-crud": spot("Each method has a Test tab on the Resources page.", "Test", "Resources"),
      },
    },
    azure: {
      services: ["cosmos", "function-apps", "api-management"],
      searchHint: "Cosmos DB",
      whereToGo:
        "Start in Azure Cosmos DB for the data. Then open Function App for the functions and API Management for the API. Use the search bar or Home.",
      seedResources: [{ name: "rg-products-api", type: "Resource group" }],
      spots: {
        "create-cosmos": spot("Start here: create the Cosmos DB account.", "+ Create", "Create"),
        "create-function-app": spot("Create the function app from Function App.", "+ Create", "Create"),
        "add-functions": spot("Add functions from the function app's Functions page.", "Create function", "Functions"),
        "import-api": spot("Add the API from the APIs page of API Management.", "+ Add API", "APIs"),
        "test-crud": spot("Each operation has a Test tab on the APIs page.", "Test", "APIs"),
      },
    },
  },
  "file-pipeline": {
    aws: {
      services: ["s3", "sqs", "eventbridge", "lambda"],
      searchHint: "S3",
      whereToGo:
        "Start in Amazon S3 for the buckets. Then open SQS for the queue, EventBridge for the rule and Lambda for the processor. Use the search bar or Console Home.",
      spots: {
        "create-buckets": spot("Start here: create both buckets from General purpose buckets.", "Create bucket", "General purpose buckets"),
        "create-queue": spot("Create the queue from Queues in Amazon SQS.", "Create queue", "Queues"),
        "create-rule": spot("Create the rule from Rules in EventBridge.", "Create rule", "Rules"),
        "create-processor": spot("Create the function, then add the SQS trigger on its page.", "Create function", "Add trigger", "Functions"),
        "test-pipeline": spot("Upload the test files to the uploads bucket.", "Upload", "General purpose buckets"),
      },
    },
    azure: {
      services: ["storage", "service-bus", "event-grid", "function-apps"],
      searchHint: "Storage accounts",
      whereToGo:
        "Start in Storage accounts. Then open Service Bus for the queue, the storage account's Events page for Event Grid, and Function App for the processor. Use the search bar or Home.",
      seedResources: [{ name: "rg-invoice-pipeline", type: "Resource group" }],
      spots: {
        "create-storage": spot("Start here: create the storage account.", "+ Create", "Create"),
        "create-queue": spot("Create the queue from the namespace's Queues page.", "+ Queue", "Queues"),
        "create-subscription": spot("Event subscriptions are on the storage account's Events page.", "+ Event Subscription", "Events"),
        "create-function": spot("Add the function from the function app's Functions page.", "Create function", "Functions"),
        "test-pipeline": spot("Upload the test files to the uploads container.", "Upload", "Containers"),
      },
    },
  },
  "three-tier-app": {
    aws: {
      services: ["vpc", "ec2", "rds"],
      searchHint: "VPC",
      whereToGo:
        "Start in VPC for the network and security groups. Then open Aurora and RDS for the database and EC2 for the app tier. Use the search bar or Console Home.",
      spots: {
        "create-vpc": spot("Start here: create the VPC from Your VPCs.", "Create VPC", "Your VPCs"),
        "security-groups": spot("Create the three groups from Security groups.", "Create security group", "Security groups"),
        "create-database": spot("Create the database from Databases.", "Create database", "Databases"),
        "launch-app-tier": spot("Create the load balancer from Load Balancers in EC2.", "Create load balancer", "Load Balancers"),
        "test-access": spot("Check each path with Reachability Analyzer.", "Analyze path", "Reachability Analyzer"),
      },
    },
    azure: {
      services: ["vnet", "sql", "app-gateway", "vm", "network-watcher"],
      searchHint: "Virtual networks",
      whereToGo:
        "Start in Virtual networks for the subnets and NSGs. Then open SQL databases, Application gateways and Network Watcher. Use the search bar or Home.",
      seedResources: [{ name: "rg-three-tier", type: "Resource group" }],
      spots: {
        "create-vnet": spot("Start here: create the virtual network.", "+ Create", "Create"),
        "nsg-rules": spot("Add inbound rules on each network security group.", "+ Add", "Inbound security rules", "Network security groups"),
        "create-sql": spot("Create the database from SQL databases.", "+ Create", "Create"),
        "deploy-app-tier": spot("Create the application gateway, then check its backend pool.", "+ Create", "Backend pools"),
        "test-access": spot("Check each path with Connection troubleshoot in Network Watcher.", "Run diagnostic tests", "Connection troubleshoot"),
      },
    },
  },
  "container-cicd": {
    aws: {
      services: ["ecr", "codebuild", "ecs", "codepipeline"],
      searchHint: "ECR",
      whereToGo:
        "Start in Elastic Container Registry. Then open CodeBuild, Elastic Container Service and CodePipeline. Use the search bar or Console Home.",
      spots: {
        "create-repository": spot("Start here: create a private repository.", "Create repository", "Repositories"),
        "create-build": spot("Create the project from Build projects in CodeBuild.", "Create build project", "Build projects"),
        "create-service": spot("Create the service from the cluster's Services tab.", "Create", "Clusters"),
        "create-pipeline": spot("Create the pipeline from Pipelines in CodePipeline.", "Create pipeline", "Pipelines"),
        "ship-change": spot("Push a commit from the simulated repository, then watch the pipeline.", "Push a commit (simulated)", "Pipelines"),
      },
    },
    azure: {
      services: ["container-registry", "container-apps"],
      searchHint: "Container registries",
      whereToGo:
        "Start in Container registries. Then open Container Apps for the app, continuous deployment and revisions. Use the search bar or Home.",
      seedResources: [{ name: "rg-container-cicd", type: "Resource group" }],
      spots: {
        "create-registry": spot("Start here: create a container registry.", "+ Create", "Create"),
        "create-container-app": spot("Create the container app from Container Apps.", "+ Create", "Create"),
        "connect-workflow": spot("Continuous deployment is under Settings on the container app.", "Continuous deployment"),
        "add-tests": spot("Edit the workflow file from Continuous deployment.", "Edit workflow", "Continuous deployment"),
        "ship-change": spot("Push a commit, then watch the run and the new revision.", "Push a commit (simulated)", "Revisions and replicas"),
      },
    },
  },
  "incident-response": {
    aws: {
      services: ["cloudwatch", "xray", "lambda"],
      searchHint: "CloudWatch",
      whereToGo:
        "Start in CloudWatch: dashboards, alarms, Logs Insights and X-Ray traces are in its menu. Open Lambda for the fix. Use the search bar or Console Home.",
      spots: {
        "build-dashboard": spot("Start here: create a dashboard from Dashboards.", "Create dashboard", "Dashboards"),
        "create-alarm": spot("Create the alarm from All alarms.", "Create alarm", "All alarms"),
        "investigate-logs": spot("Query the function's logs in Logs Insights.", "Run query", "Logs Insights"),
        "trace-request": spot("Open the trace map, then the slowest trace.", "Trace Map", "Traces"),
        "fix-and-verify": spot("Point the live alias back to the previous version in Lambda.", "Edit", "Aliases", "Functions"),
      },
    },
    azure: {
      services: ["app-insights", "monitor", "app-services"],
      searchHint: "Application Insights",
      whereToGo:
        "Start in Application Insights: workbooks, alerts, logs and the application map are in its menu. Open App Services for the fix. Use the search bar or Home.",
      seedResources: [
        { name: "rg-checkout", type: "Resource group" },
        { name: "appi-checkout", type: "Application Insights" },
        { name: "app-checkout", type: "App Service" },
      ],
      spots: {
        "build-workbook": spot("Start here: create a workbook from Workbooks.", "+ New", "Workbooks"),
        "create-alert": spot("Create the alert rule from Alerts.", "+ Create", "Alerts"),
        "investigate-logs": spot("Run a KQL query from Logs.", "Run", "Logs"),
        "trace-request": spot("Open the application map, then the failing dependency.", "Application map", "Transaction search"),
        "fix-and-verify": spot("Swap the slots back from Deployment slots on the web app.", "Swap", "Deployment slots"),
      },
    },
  },
};
