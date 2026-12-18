import type { LabDefinition } from "./catalog";
import type { TaskQuestion } from "./types";

/*
 * Wave 2: intermediate labs. Each lab connects several services into one
 * working system, in an AWS version and a Microsoft Azure version.
 *
 * Task ids are a contract: each lab's simulator (src/lib/console/*-sim.ts)
 * returns tasks with exactly these ids, in this order, and the lab script
 * (src/lib/labs/scripts.ts) has one spotlight per id.
 */

const q = (heading: string, question: string, placeholder: string): TaskQuestion => ({ heading, question, placeholder });

export const WAVE_2_LABS: LabDefinition[] = [
  {
    id: "serverless-api",
    number: 7,
    wave: 2,
    title: "Build a serverless REST API",
    summary: "Create CRUD endpoints backed by functions and a NoSQL table, with no servers to manage.",
    duration: "About 50 minutes",
    topics: "Serverless · REST APIs · NoSQL",
    providers: {
      aws: {
        service: "Amazon API Gateway",
        detail: "Console-style simulator: DynamoDB, Lambda and API Gateway REST APIs with stages and a method tester",
        practice: [
          "Giving a Lambda function least-privilege access to one DynamoDB table",
          "Mapping REST resources and methods to a Lambda proxy integration",
          "Deploying to a stage and testing create, read, update and delete",
        ],
        buildSummary: "A products API: API Gateway sends each request to a Lambda function that reads and writes DynamoDB.",
        consoleHref: "/console/aws?lab=serverless-api",
        projectTitle: "Building a serverless REST API on AWS",
        examTopics: [
          "DVA-C02 Domain 1: develop code for AWS Lambda",
          "DVA-C02 Domain 1: use data stores in application development",
          "SAA-C03 Domain 3: design high-performing and scalable application architectures",
        ],
        services: ["Amazon API Gateway", "AWS Lambda", "Amazon DynamoDB", "AWS IAM"],
        concepts: [
          "Serverless architecture",
          "REST resources and HTTP methods",
          "Lambda proxy integration",
          "Execution roles and least privilege",
          "API stages and deployments",
        ],
        rationaleTask: "create-function",
        questions: {
          "create-table": q(
            "Creating the Products table",
            "Why did you choose productId as the partition key, and why on-demand capacity for this API?",
            "I chose productId because...",
          ),
          "create-function": q(
            "Creating the Lambda function",
            "What does the function's execution role allow, and why is it limited to one table?",
            "The execution role lets the function...",
          ),
          "create-api": q(
            "Designing the REST API",
            "How do your resources and methods map to create, read, update and delete?",
            "POST /products creates...",
          ),
          "deploy-api": q(
            "Deploying the API to a stage",
            "Why does an API need a deployment and a stage before clients can call it?",
            "A stage is...",
          ),
          "test-crud": q(
            "Testing every endpoint",
            "What did each test return, and how did you confirm the data changed in DynamoDB?",
            "When I tested POST /products...",
          ),
        },
      },
      azure: {
        service: "Azure API Management",
        detail: "Portal-style simulator: Cosmos DB, a Function App with HTTP triggers, and API Management with a test console",
        practice: [
          "Creating a serverless Cosmos DB container for the API's data",
          "Writing HTTP-triggered functions that use a managed identity",
          "Publishing the functions as one API in API Management and testing it",
        ],
        buildSummary: "A products API: API Management routes each request to Azure Functions that read and write Cosmos DB.",
        consoleHref: "/console/azure?lab=serverless-api",
        projectTitle: "Building a serverless REST API on Azure",
        examTopics: [
          "AZ-204: implement Azure Functions",
          "AZ-204: develop solutions that use Azure Cosmos DB",
          "AZ-204: implement API Management",
        ],
        services: ["Azure API Management", "Azure Functions", "Azure Cosmos DB", "Managed identities"],
        concepts: [
          "Serverless architecture",
          "HTTP triggers and routes",
          "Managed identities",
          "API gateways and products",
          "Partition keys",
        ],
        rationaleTask: "create-function-app",
        questions: {
          "create-cosmos": q(
            "Creating the products container",
            "Why did you choose this partition key, and why the serverless capacity mode?",
            "I chose the partition key because...",
          ),
          "create-function-app": q(
            "Creating the function app",
            "Why did you use a managed identity instead of a connection string, and which hosting plan did you pick?",
            "A managed identity...",
          ),
          "add-functions": q(
            "Adding the CRUD functions",
            "How do your function routes and HTTP methods map to create, read, update and delete?",
            "POST products creates...",
          ),
          "import-api": q(
            "Publishing the API in API Management",
            "What does API Management add in front of the functions?",
            "API Management...",
          ),
          "test-crud": q(
            "Testing every operation",
            "What did each test return, and how did you confirm the data changed in Cosmos DB?",
            "When I tested the POST operation...",
          ),
        },
      },
    },
  },
  {
    id: "file-pipeline",
    number: 8,
    wave: 2,
    title: "Create an event-driven file-processing pipeline",
    summary: "Process uploaded files in the background with events, a queue and a function, and catch the files that fail.",
    duration: "About 50 minutes",
    topics: "Events · Queues · Decoupling",
    providers: {
      aws: {
        service: "Amazon EventBridge",
        detail: "Console-style simulator: S3 buckets, an EventBridge rule, an SQS queue with a dead-letter queue, and a Lambda processor",
        practice: [
          "Routing S3 Object Created events with an EventBridge rule",
          "Buffering work in an SQS queue with a dead-letter queue",
          "Tracing good and bad files through the whole pipeline",
        ],
        buildSummary: "An invoice pipeline: each upload becomes an event, waits in a queue, and a Lambda function writes a summary.",
        consoleHref: "/console/aws?lab=file-pipeline",
        projectTitle: "Processing uploaded files with an event-driven pipeline on AWS",
        examTopics: [
          "SAA-C03 Domain 2: design scalable and loosely coupled architectures",
          "DVA-C02 Domain 1: develop code for applications hosted on AWS",
          "DVA-C02 Domain 4: troubleshoot and optimize applications",
        ],
        services: ["Amazon S3", "Amazon EventBridge", "Amazon SQS", "AWS Lambda"],
        concepts: [
          "Event-driven architecture",
          "Event patterns and rules",
          "Message queues and decoupling",
          "Visibility timeout and retries",
          "Dead-letter queues",
        ],
        rationaleTask: "create-queue",
        questions: {
          "create-buckets": q(
            "Creating the upload and output buckets",
            "Why do uploads and processed files live in separate buckets, and what does turning on EventBridge notifications do?",
            "Separate buckets...",
          ),
          "create-queue": q(
            "Creating the queue and dead-letter queue",
            "How do the visibility timeout, the receive count and the dead-letter queue work together?",
            "When the function takes a message...",
          ),
          "create-rule": q(
            "Routing upload events to the queue",
            "What does your event pattern match, and why send events to a queue instead of straight to the function?",
            "My event pattern matches...",
          ),
          "create-processor": q(
            "Connecting the processor function",
            "How does the SQS trigger deliver messages to the function, and what does the batch size control?",
            "The SQS trigger...",
          ),
          "test-pipeline": q(
            "Tracing files through the pipeline",
            "What happened to the good file and to the broken file, step by step?",
            "The good file...",
          ),
        },
      },
      azure: {
        service: "Azure Event Grid",
        detail: "Portal-style simulator: Blob Storage, an Event Grid subscription, a Service Bus queue and a Functions processor",
        practice: [
          "Subscribing to BlobCreated events with an Event Grid filter",
          "Buffering work in a Service Bus queue with dead-lettering",
          "Tracing good and bad files through the whole pipeline",
        ],
        buildSummary: "An invoice pipeline: each upload raises an Event Grid event, waits in Service Bus, and a function writes a summary.",
        consoleHref: "/console/azure?lab=file-pipeline",
        projectTitle: "Processing uploaded files with an event-driven pipeline on Azure",
        examTopics: [
          "AZ-204: develop event-based solutions",
          "AZ-204: develop message-based solutions",
          "AZ-204: implement Azure Functions",
        ],
        services: ["Azure Blob Storage", "Azure Event Grid", "Azure Service Bus", "Azure Functions"],
        concepts: [
          "Event-driven architecture",
          "System topics and event subscriptions",
          "Message queues and decoupling",
          "Peek-lock and max delivery count",
          "Dead-letter queues",
        ],
        rationaleTask: "create-queue",
        questions: {
          "create-storage": q(
            "Creating the storage account and containers",
            "Why do uploads and processed files live in separate containers?",
            "Separate containers...",
          ),
          "create-queue": q(
            "Creating the Service Bus queue",
            "How do the lock duration, the max delivery count and the dead-letter queue work together?",
            "When the function receives a message...",
          ),
          "create-subscription": q(
            "Subscribing to blob-created events",
            "What does your event subscription filter on, and why send events to a queue instead of straight to the function?",
            "My filter only passes...",
          ),
          "create-function": q(
            "Connecting the processor function",
            "How does the Service Bus trigger receive messages, and what happens when the function throws an error?",
            "The Service Bus trigger...",
          ),
          "test-pipeline": q(
            "Tracing files through the pipeline",
            "What happened to the good file and to the broken file, step by step?",
            "The good file...",
          ),
        },
      },
    },
  },
  {
    id: "three-tier-app",
    number: 9,
    wave: 2,
    title: "Deploy a secure three-tier application",
    summary: "Split a web app into public, private app and private data tiers, and prove only the right paths are open.",
    duration: "About 60 minutes",
    topics: "Networking · Security · Databases",
    providers: {
      aws: {
        service: "Amazon VPC",
        detail: "Console-style simulator: a VPC with public and private subnets, chained security groups, RDS and an Application Load Balancer",
        practice: [
          "Designing public, private app and private database subnets in two Availability Zones",
          "Chaining security groups so each tier only accepts traffic from the tier in front",
          "Proving the network paths with Reachability Analyzer",
        ],
        buildSummary: "A web app with a load balancer in public subnets, app servers in private subnets and a Multi-AZ RDS database.",
        consoleHref: "/console/aws?lab=three-tier-app",
        projectTitle: "Deploying a secure three-tier application on AWS",
        examTopics: [
          "SAA-C03 Domain 1: design secure workloads and applications",
          "SAA-C03 Domain 2: design highly available and fault-tolerant architectures",
          "SAA-C03 Domain 3: design high-performing database solutions",
        ],
        services: ["Amazon VPC", "Amazon EC2", "Elastic Load Balancing", "Amazon RDS"],
        concepts: [
          "Public and private subnets",
          "Route tables and NAT gateways",
          "Security group chaining",
          "Multi-AZ databases",
          "Defense in depth",
        ],
        rationaleTask: "security-groups",
        questions: {
          "create-vpc": q(
            "Creating the VPC and subnets",
            "What makes a subnet public or private, and why does the app tier need a NAT gateway?",
            "A subnet is public when...",
          ),
          "security-groups": q(
            "Chaining the security groups",
            "Why does each security group reference the group in front of it instead of an IP range?",
            "Referencing a security group...",
          ),
          "create-database": q(
            "Creating the private database",
            "Why is the database in private subnets with public access off, and what does Multi-AZ add?",
            "The database is private because...",
          ),
          "launch-app-tier": q(
            "Putting the app tier behind a load balancer",
            "Why does the load balancer sit in public subnets while the app servers stay private?",
            "The load balancer...",
          ),
          "test-access": q(
            "Testing the network paths",
            "Which paths were reachable and which were blocked, and what blocked them?",
            "The internet could reach...",
          ),
        },
      },
      azure: {
        service: "Azure Virtual Network",
        detail: "Portal-style simulator: a virtual network with subnets, NSGs, Azure SQL with a private endpoint and Application Gateway",
        practice: [
          "Designing gateway, app and data subnets in one virtual network",
          "Writing NSG rules so each tier only accepts traffic from the tier in front",
          "Proving the network paths with Network Watcher",
        ],
        buildSummary: "A web app with Application Gateway in front, VMs in a private app subnet and Azure SQL behind a private endpoint.",
        consoleHref: "/console/azure?lab=three-tier-app",
        projectTitle: "Deploying a secure three-tier application on Azure",
        examTopics: [
          "AZ-104: implement and manage virtual networking",
          "AZ-104: secure access to virtual networks",
          "AZ-104: configure load balancing",
        ],
        services: ["Azure Virtual Network", "Network security groups", "Azure Application Gateway", "Azure SQL Database", "Azure Private Link"],
        concepts: [
          "Subnets and address spaces",
          "Network security group rules",
          "Private endpoints",
          "Layer 7 load balancing",
          "Defense in depth",
        ],
        rationaleTask: "nsg-rules",
        questions: {
          "create-vnet": q(
            "Creating the virtual network and subnets",
            "Why does each tier get its own subnet, and how did you size the address ranges?",
            "Each tier has its own subnet because...",
          ),
          "nsg-rules": q(
            "Locking down subnets with NSGs",
            "What do your inbound rules allow on each subnet, and what does the default deny rule do?",
            "The app subnet only allows...",
          ),
          "create-sql": q(
            "Creating the private Azure SQL database",
            "What does the private endpoint change, and why did you turn off public network access?",
            "The private endpoint...",
          ),
          "deploy-app-tier": q(
            "Putting the app tier behind Application Gateway",
            "Why do the VMs have no public IP addresses, and what does the health probe check?",
            "The VMs are private because...",
          ),
          "test-access": q(
            "Testing the network paths",
            "Which paths were reachable and which were blocked, and which rule decided each one?",
            "The internet could reach...",
          ),
        },
      },
    },
  },
  {
    id: "container-cicd",
    number: 10,
    wave: 2,
    title: "Set up CI/CD for a containerized application",
    summary: "Build, test and deploy a Docker app automatically on every change, and stop bad builds before they ship.",
    duration: "About 60 minutes",
    topics: "Containers · CI/CD · DevOps",
    providers: {
      aws: {
        service: "AWS CodePipeline",
        detail: "Console-style simulator: ECR, CodeBuild, an ECS Fargate service and CodePipeline with source, build and deploy stages",
        practice: [
          "Pushing tested images to a private ECR repository",
          "Writing a buildspec that runs tests before it builds the image",
          "Watching a failed test stop the pipeline, then shipping the fix",
        ],
        buildSummary: "A pipeline that tests every commit, builds a Docker image in ECR and rolls it out to ECS on Fargate.",
        consoleHref: "/console/aws?lab=container-cicd",
        projectTitle: "Shipping a containerized app with CI/CD on AWS",
        examTopics: [
          "DVA-C02 Domain 3: prepare application artifacts to be deployed to AWS",
          "DVA-C02 Domain 3: automate deployment testing",
          "DVA-C02 Domain 3: deploy code by using AWS CI/CD services",
        ],
        services: ["AWS CodePipeline", "AWS CodeBuild", "Amazon ECR", "Amazon ECS", "AWS Fargate"],
        concepts: [
          "Continuous integration and delivery",
          "Container images and tags",
          "Build specifications",
          "Rolling deployments",
          "Failing fast on tests",
        ],
        rationaleTask: "create-build",
        questions: {
          "create-repository": q(
            "Creating the ECR repository",
            "Why did you turn on scan on push and immutable tags?",
            "Scan on push...",
          ),
          "create-build": q(
            "Creating the build project",
            "What does your buildspec do in each phase, and why do the tests run before the image is built?",
            "In the pre_build phase...",
          ),
          "create-service": q(
            "Creating the ECS service",
            "What does Fargate manage for you, and how does the rolling update replace tasks safely?",
            "Fargate...",
          ),
          "create-pipeline": q(
            "Creating the pipeline",
            "What happens in each stage of your pipeline, and what triggers it?",
            "The source stage...",
          ),
          "ship-change": q(
            "Shipping a change",
            "What happened when the tests failed, and what changed when you shipped the fix?",
            "When the tests failed...",
          ),
        },
      },
      azure: {
        service: "Azure Container Apps",
        detail: "Portal-style simulator: Container Registry, Container Apps with revisions, and a GitHub Actions workflow (simulated)",
        practice: [
          "Pulling images from Azure Container Registry with a managed identity",
          "Setting up continuous deployment with a GitHub Actions workflow",
          "Watching a failed test stop the workflow, then shipping the fix as a new revision",
        ],
        buildSummary: "A workflow that tests every push, builds a Docker image in ACR and deploys it as a new Container Apps revision.",
        consoleHref: "/console/azure?lab=container-cicd",
        projectTitle: "Shipping a containerized app with CI/CD on Azure",
        examTopics: [
          "AZ-204: implement containerized solutions",
          "AZ-204: manage container images in Azure Container Registry",
          "AZ-204: create solutions by using Azure Container Apps",
        ],
        services: ["Azure Container Apps", "Azure Container Registry", "GitHub Actions", "Managed identities"],
        concepts: [
          "Continuous integration and delivery",
          "Container images and tags",
          "Workflow jobs and dependencies",
          "Revisions and traffic splitting",
          "Failing fast on tests",
        ],
        rationaleTask: "add-tests",
        questions: {
          "create-registry": q(
            "Creating the container registry",
            "Why did you keep the admin user turned off?",
            "The admin user...",
          ),
          "create-container-app": q(
            "Creating the container app",
            "How does the app pull images from the registry, and what do your ingress and scale settings do?",
            "The container app pulls images by...",
          ),
          "connect-workflow": q(
            "Setting up continuous deployment",
            "What does the GitHub Actions workflow do on each push, and how does it sign in to Azure?",
            "On every push to main...",
          ),
          "add-tests": q(
            "Making tests gate the deployment",
            "Why does the deploy job need the test job, and what happens when a test fails?",
            "The deploy job waits for...",
          ),
          "ship-change": q(
            "Shipping a change",
            "What happened when the tests failed, and what changed when you shipped the fix?",
            "When the tests failed...",
          ),
        },
      },
    },
  },
  {
    id: "incident-response",
    number: 11,
    wave: 2,
    title: "Monitor and troubleshoot a production incident",
    summary: "Use dashboards, alarms, logs and traces to find out why checkout is failing, fix it, and confirm recovery.",
    duration: "About 50 minutes",
    topics: "Observability · Troubleshooting · Operations",
    providers: {
      aws: {
        service: "Amazon CloudWatch",
        detail: "Console-style simulator: CloudWatch dashboards, alarms and Logs Insights, X-Ray traces, and Lambda aliases",
        practice: [
          "Building a dashboard for requests, errors and latency",
          "Alarming on an error rate with metric math",
          "Using logs and traces to find the root cause, then rolling back",
        ],
        buildSummary: "An investigation of a failing checkout API, from the first alarm to the root cause and a verified fix.",
        consoleHref: "/console/aws?lab=incident-response",
        projectTitle: "Troubleshooting a production incident on AWS",
        examTopics: [
          "DVA-C02 Domain 4: instrument code for observability",
          "DVA-C02 Domain 4: assist in a root cause analysis",
          "SAA-C03 Domain 2: design highly available and fault-tolerant architectures",
        ],
        services: ["Amazon CloudWatch", "CloudWatch Logs Insights", "AWS X-Ray", "AWS Lambda"],
        concepts: [
          "Metrics, logs and traces",
          "Dashboards",
          "Alarms and metric math",
          "Root cause analysis",
          "Rollbacks with versions and aliases",
        ],
        rationaleTask: "trace-request",
        questions: {
          "build-dashboard": q(
            "Building an operations dashboard",
            "Which widgets did you add, and why do requests, errors and latency belong together?",
            "My dashboard shows...",
          ),
          "create-alarm": q(
            "Alarming on the error rate",
            "Why does the alarm watch the error rate instead of the error count, and how many data points must breach?",
            "An error rate...",
          ),
          "investigate-logs": q(
            "Finding the errors in the logs",
            "What did your Logs Insights query find, and when did the errors start?",
            "My query showed...",
          ),
          "trace-request": q(
            "Tracing a slow request",
            "Which part of the request was slow or failing, and how did the trace show it?",
            "The trace showed...",
          ),
          "fix-and-verify": q(
            "Fixing the problem and verifying recovery",
            "What was the root cause, what did you change, and how did you confirm the service recovered?",
            "The root cause was...",
          ),
        },
      },
      azure: {
        service: "Application Insights",
        detail: "Portal-style simulator: Application Insights workbooks, alerts, KQL logs, the application map and deployment slots",
        practice: [
          "Building a workbook for requests, failures and response time",
          "Alerting on the failed request rate",
          "Using KQL and the application map to find the root cause, then swapping back",
        ],
        buildSummary: "An investigation of a failing checkout API, from the first alert to the root cause and a verified fix.",
        consoleHref: "/console/azure?lab=incident-response",
        projectTitle: "Troubleshooting a production incident on Azure",
        examTopics: [
          "AZ-204: monitor and troubleshoot solutions by using Application Insights",
          "AZ-104: monitor resources in Azure",
          "AZ-104: configure deployment slots",
        ],
        services: ["Application Insights", "Azure Monitor", "Log Analytics", "Azure App Service"],
        concepts: [
          "Metrics, logs and traces",
          "Workbooks",
          "Alert rules and action groups",
          "Kusto Query Language (KQL)",
          "Root cause analysis",
        ],
        rationaleTask: "trace-request",
        questions: {
          "build-workbook": q(
            "Building an operations workbook",
            "Which charts did you add, and why do requests, failures and response time belong together?",
            "My workbook shows...",
          ),
          "create-alert": q(
            "Alerting on failed requests",
            "Why does the alert watch the failure rate instead of a count, and who does the action group notify?",
            "A failure rate...",
          ),
          "investigate-logs": q(
            "Finding the errors with KQL",
            "What did your KQL query find, and when did the exceptions start?",
            "My query showed...",
          ),
          "trace-request": q(
            "Tracing a slow request",
            "Which dependency was slow or failing, and how did the application map and transaction details show it?",
            "The application map showed...",
          ),
          "fix-and-verify": q(
            "Fixing the problem and verifying recovery",
            "What was the root cause, what did you change, and how did you confirm the service recovered?",
            "The root cause was...",
          ),
        },
      },
    },
  },
];
