import { dyn } from "../../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Amazon DynamoDB, AWS Lambda and
 * Amazon API Gateway (REST APIs) that the serverless API lab uses. A learner
 * creates a Products table, a products-api function with an execution role,
 * a REST API with five methods behind a Lambda proxy integration, deploys it
 * to a stage, and tests every method. The method tester runs the provided
 * handler against the simulated table, using the function's real settings,
 * so a missing permission or variable fails the way it would on AWS.
 *
 * Every action returns a new state or an error worded like the console's.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const REGION = "us-east-1";
export const REGION_LABEL = "US East (N. Virginia)";

export const LAB_TABLE = "Products";
export const LAB_KEY = "productId";
export const LAB_FUNCTION = "products-api";
export const LAB_RUNTIME = "nodejs22.x";
export const LAB_ROLE = "products-api-dynamodb-role";
export const ADMIN_ROLE = "AdminRole";
export const LAB_API = "products-api";
export const LAB_STAGE = "prod";

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

export type KeyType = "S" | "N" | "B";
export const KEY_TYPE_LABELS: Record<KeyType, string> = { S: "String", N: "Number", B: "Binary" };
export type CapacityMode = "on-demand" | "provisioned";

export type Item = Record<string, unknown>;

export interface Table {
  name: string;
  partitionKey: { name: string; type: KeyType };
  sortKey: { name: string; type: KeyType } | null;
  capacityMode: CapacityMode;
  readCapacity: number;
  writeCapacity: number;
  items: Item[];
  createdAt: string;
}

export interface PolicyStatement {
  actions: string[];
  resources: string[];
}

export interface Policy {
  name: string;
  type: "AWS managed" | "Customer managed" | "Customer inline";
  statements: PolicyStatement[];
}

export interface Role {
  name: string;
  description: string;
  policies: Policy[];
}

export const RUNTIMES = [
  { value: "nodejs22.x", label: "Node.js 22.x" },
  { value: "nodejs20.x", label: "Node.js 20.x" },
  { value: "python3.13", label: "Python 3.13" },
  { value: "python3.12", label: "Python 3.12" },
  { value: "java21", label: "Java 21" },
  { value: "dotnet8", label: ".NET 8" },
  { value: "ruby3.3", label: "Ruby 3.3" },
] as const;
export type Runtime = (typeof RUNTIMES)[number]["value"];
export const runtimeLabel = (runtime: Runtime) => RUNTIMES.find((option) => option.value === runtime)?.label ?? runtime;

export type Architecture = "x86_64" | "arm64";

export interface EnvVar {
  key: string;
  value: string;
}

export interface LambdaFunction {
  name: string;
  description: string;
  runtime: Runtime;
  architecture: Architecture;
  roleName: string;
  memoryMb: number;
  timeoutSeconds: number;
  env: EnvVar[];
  createdAt: string;
  lastModified: string;
}

export const HTTP_METHODS = ["ANY", "DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export type IntegrationType = "LAMBDA" | "MOCK";

export interface Integration {
  type: IntegrationType;
  /** Lambda proxy integration. Only for LAMBDA. */
  proxy: boolean;
  functionName: string | null;
}

export interface ApiMethod {
  httpMethod: HttpMethod;
  integration: Integration;
}

export interface ApiResource {
  id: string;
  path: string;
  pathPart: string;
  parentId: string | null;
  methods: ApiMethod[];
}

export interface Deployment {
  id: string;
  description: string;
  createdAt: string;
  /** What the deployment froze: the API's resources and methods at deploy time. */
  resources: ApiResource[];
}

export interface Stage {
  name: string;
  description: string;
  deploymentId: string;
  createdAt: string;
  lastUpdated: string;
}

export type EndpointType = "REGIONAL" | "EDGE" | "PRIVATE";
export const ENDPOINT_TYPES: Array<{ value: EndpointType; label: string; description: string }> = [
  { value: "REGIONAL", label: "Regional", description: "Deployed in the current Region. Clients in the same Region get the lowest latency." },
  { value: "EDGE", label: "Edge-optimized", description: "Requests go through the nearest CloudFront point of presence." },
  { value: "PRIVATE", label: "Private", description: "Only reachable from your VPCs through an interface VPC endpoint." },
];
export const endpointLabel = (type: EndpointType) => ENDPOINT_TYPES.find((option) => option.value === type)?.label ?? type;

export interface RestApi {
  id: string;
  name: string;
  description: string;
  endpointType: EndpointType;
  createdAt: string;
  resources: ApiResource[];
  deployments: Deployment[];
  stages: Stage[];
}

export interface TestRequest {
  /** Value for the {id} path parameter, when the resource has one. */
  pathValue: string;
  query: string;
  headers: string;
  body: string;
}

export interface TestResult {
  id: number;
  apiId: string;
  resourcePath: string;
  httpMethod: HttpMethod;
  requestPath: string;
  status: number;
  latencyMs: number;
  body: string;
  headers: Record<string, string>;
  logs: string[];
  /** Counts toward the lab: a correctly integrated method that matches what's deployed to prod. */
  counts: boolean;
  at: string;
}

export interface ServerlessState {
  tables: Table[];
  roles: Role[];
  functions: LambdaFunction[];
  apis: RestApi[];
  tests: TestResult[];
  seq: number;
}

export type SimResult = { ok: true; state: ServerlessState } | { ok: false; error: string };

const ok = (state: ServerlessState): SimResult => ({ ok: true, state });
const fail = (error: string): SimResult => ({ ok: false, error });

/* ---------------------------------------------------------------------- */
/* Names, ARNs and deterministic ids                                      */
/* ---------------------------------------------------------------------- */

const ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";

/** A stable pseudo-random id from a seed, like the ids AWS generates. */
export function hashId(seed: string, length: number): string {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619) >>> 0;
  }
  let out = "";
  for (let index = 0; out.length < length; index += 1) {
    hash = Math.imul(hash ^ (index + 0x9e), 16777619) >>> 0;
    hash = (hash ^ (hash >>> 13)) >>> 0;
    out += ID_CHARS[hash % ID_CHARS.length];
  }
  return out;
}

export const tableArn = (name: string) => `arn:aws:dynamodb:${REGION}:${ACCOUNT_ID}:table/${name}`;
export const functionArn = (name: string) => `arn:aws:lambda:${REGION}:${ACCOUNT_ID}:function:${name}`;
export const roleArn = (name: string) => `arn:aws:iam::${ACCOUNT_ID}:role/${name}`;
export const invokeUrl = (api: RestApi, stage: string) => `https://${api.id}.execute-api.${REGION}.amazonaws.com/${stage}`;

export const findTable = (state: ServerlessState, name: string) => state.tables.find((table) => table.name === name);
export const findFunction = (state: ServerlessState, name: string) => state.functions.find((fn) => fn.name === name);
export const findRole = (state: ServerlessState, name: string) => state.roles.find((role) => role.name === name);
export const findApi = (state: ServerlessState, id: string) => state.apis.find((api) => api.id === id);
export const findResource = (api: RestApi, id: string) => api.resources.find((resource) => resource.id === id);
export const findResourceByPath = (api: RestApi, path: string) => api.resources.find((resource) => resource.path === path);
export const envValue = (fn: LambdaFunction, key: string) => fn.env.find((entry) => entry.key === key)?.value;

const basicLogsPolicy = (fnName: string, suffix: string): Policy => ({
  name: `AWSLambdaBasicExecutionRole-${suffix}`,
  type: "Customer managed",
  statements: [
    { actions: ["logs:CreateLogGroup"], resources: [`arn:aws:logs:${REGION}:${ACCOUNT_ID}:*`] },
    {
      actions: ["logs:CreateLogStream", "logs:PutLogEvents"],
      resources: [`arn:aws:logs:${REGION}:${ACCOUNT_ID}:log-group:/aws/lambda/${fnName}:*`],
    },
  ],
});

export const CRUD_ACTIONS = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:Scan"];

/** The roles that already exist in the sandbox account. */
export function seededRoles(): Role[] {
  return [
    {
      name: LAB_ROLE,
      description: "Lets the products-api function read and write the Products table and write its logs.",
      policies: [
        {
          name: "AWSLambdaBasicExecutionRole",
          type: "AWS managed",
          statements: [{ actions: ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"], resources: ["*"] }],
        },
        { name: "ProductsTableCrud", type: "Customer inline", statements: [{ actions: [...CRUD_ACTIONS], resources: [tableArn(LAB_TABLE)] }] },
      ],
    },
    {
      name: ADMIN_ROLE,
      description: "Full access to every service and resource in the account.",
      policies: [{ name: "AdministratorAccess", type: "AWS managed", statements: [{ actions: ["*"], resources: ["*"] }] }],
    },
  ];
}

export function createInitialServerlessState(): ServerlessState {
  return { tables: [], roles: seededRoles(), functions: [], apis: [], tests: [], seq: 1 };
}

/* ---------------------------------------------------------------------- */
/* IAM evaluation                                                         */
/* ---------------------------------------------------------------------- */

function matches(pattern: string, value: string): boolean {
  if (pattern === "*") return true;
  if (pattern.endsWith("*")) return value.startsWith(pattern.slice(0, -1));
  return pattern === value;
}

/** Whether the role allows one action on one resource ARN. */
export function roleAllows(role: Role | undefined, action: string, resource: string): boolean {
  if (!role) return false;
  return role.policies.some((policy) =>
    policy.statements.some(
      (statement) => statement.actions.some((pattern) => matches(pattern, action)) && statement.resources.some((pattern) => matches(pattern, resource)),
    ),
  );
}

export type RoleAccess = "none" | "partial" | "least-privilege" | "too-broad";

/** How a role's access to the Products table compares with what the function needs. */
export function roleAccess(role: Role | undefined): RoleAccess {
  if (!role) return "none";
  const allowed = CRUD_ACTIONS.filter((action) => roleAllows(role, action, tableArn(LAB_TABLE)));
  if (allowed.length === 0) return "none";
  const broad = role.policies.some((policy) =>
    policy.statements.some((statement) => {
      const nonLogs = statement.actions.filter((action) => !action.startsWith("logs:"));
      return nonLogs.length > 0 && (nonLogs.some((action) => action.endsWith("*")) || statement.resources.includes("*"));
    }),
  );
  if (broad) return "too-broad";
  return allowed.length === CRUD_ACTIONS.length ? "least-privilege" : "partial";
}

/** One row per action the role allows, for the Permissions tab's resource summary. */
export function rolePermissionRows(role: Role): Array<{ service: string; action: string; resource: string; policy: string }> {
  return role.policies.flatMap((policy) =>
    policy.statements.flatMap((statement) =>
      statement.actions.flatMap((action) =>
        statement.resources.map((resource) => ({
          service: action === "*" ? "All services" : action.startsWith("logs:") ? "Amazon CloudWatch Logs" : "Amazon DynamoDB",
          action: action === "*" ? "All actions" : action,
          resource: resource === "*" ? "All resources" : resource,
          policy: policy.name,
        })),
      ),
    ),
  );
}

/* ---------------------------------------------------------------------- */
/* DynamoDB                                                               */
/* ---------------------------------------------------------------------- */

export interface CreateTableInput {
  name: string;
  partitionKey: { name: string; type: KeyType };
  sortKey: { name: string; type: KeyType };
  capacityMode: CapacityMode;
  readCapacity: number;
  writeCapacity: number;
}

export const TABLE_NAME_RULE = "Table name must be between 3 and 255 characters long, and may contain only the characters a-z, A-Z, 0-9, '_', '-', and '.'.";

/** Field errors for the Create table form, keyed by field. */
export function validateCreateTable(state: ServerlessState, input: CreateTableInput): Record<string, string | null> {
  const name = input.name.trim();
  const pk = input.partitionKey.name.trim();
  const sk = input.sortKey.name.trim();
  const capacity = (value: number) => (Number.isInteger(value) && value >= 1 && value <= 40000 ? null : "Enter a whole number from 1 to 40,000.");
  return {
    name: !/^[a-zA-Z0-9_.-]{3,255}$/.test(name) ? TABLE_NAME_RULE : findTable(state, name) ? `Table already exists: ${name}` : null,
    partitionKey: pk.length === 0 ? "Partition key is required." : pk.length > 255 ? "Partition key must be 255 characters or fewer." : null,
    sortKey: sk && sk === pk ? "The sort key must be different from the partition key." : null,
    readCapacity: input.capacityMode === "provisioned" ? capacity(input.readCapacity) : null,
    writeCapacity: input.capacityMode === "provisioned" ? capacity(input.writeCapacity) : null,
  };
}

export function createTable(state: ServerlessState, input: CreateTableInput, now: string): SimResult {
  const errors = Object.values(validateCreateTable(state, input)).filter(Boolean);
  if (errors.length > 0) return fail(errors[0] as string);
  const sk = input.sortKey.name.trim();
  const table: Table = {
    name: input.name.trim(),
    partitionKey: { name: input.partitionKey.name.trim(), type: input.partitionKey.type },
    sortKey: sk ? { name: sk, type: input.sortKey.type } : null,
    capacityMode: input.capacityMode,
    readCapacity: input.capacityMode === "provisioned" ? input.readCapacity : 0,
    writeCapacity: input.capacityMode === "provisioned" ? input.writeCapacity : 0,
    items: [],
    createdAt: now,
  };
  return ok({ ...state, tables: [...state.tables, table] });
}

export function deleteTable(state: ServerlessState, name: string): SimResult {
  if (!findTable(state, name)) return fail(`Requested resource not found: Table: ${name} not found`);
  return ok({ ...state, tables: state.tables.filter((table) => table.name !== name) });
}

/* ---------------------------------------------------------------------- */
/* Lambda                                                                 */
/* ---------------------------------------------------------------------- */

export type RoleChoice = { mode: "new" } | { mode: "existing"; roleName: string };

export interface CreateFunctionInput {
  name: string;
  runtime: Runtime;
  architecture: Architecture;
  role: RoleChoice;
}

export const FUNCTION_NAME_RULE = "Function name can contain only letters, numbers, hyphens or underscores, with no spaces, and be 1 to 64 characters long.";

/** The name the console gives a role it creates with basic Lambda permissions. */
export const basicRoleName = (fnName: string) => `${fnName}-role-${hashId(`role:${fnName}`, 8)}`;

export function validateFunctionName(state: ServerlessState, raw: string): string | null {
  const name = raw.trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(name)) return FUNCTION_NAME_RULE;
  if (findFunction(state, name)) return `Function already exist: ${name}`;
  return null;
}

export function createFunction(state: ServerlessState, input: CreateFunctionInput, now: string): SimResult {
  const nameError = validateFunctionName(state, input.name);
  if (nameError) return fail(nameError);
  const name = input.name.trim();
  let roles = state.roles;
  let roleName: string;
  if (input.role.mode === "existing") {
    if (!input.role.roleName) return fail("Choose an existing role.");
    if (!findRole(state, input.role.roleName)) return fail(`The role ${input.role.roleName} doesn't exist.`);
    roleName = input.role.roleName;
  } else {
    roleName = basicRoleName(name);
    if (!findRole(state, roleName)) {
      const role: Role = {
        name: roleName,
        description: `Created by the Lambda console for ${name}. Lets the function write logs to CloudWatch Logs.`,
        policies: [basicLogsPolicy(name, hashId(`policy:${name}`, 8))],
      };
      roles = [...roles, role];
    }
  }
  const fn: LambdaFunction = {
    name,
    description: "",
    runtime: input.runtime,
    architecture: input.architecture,
    roleName,
    memoryMb: 128,
    timeoutSeconds: 3,
    env: [],
    createdAt: now,
    lastModified: now,
  };
  return ok({ ...state, roles, functions: [...state.functions, fn] });
}

export interface BasicSettingsInput {
  description: string;
  memoryMb: number;
  timeoutSeconds: number;
  roleName: string;
}

export function updateBasicSettings(state: ServerlessState, fnName: string, input: BasicSettingsInput, now: string): SimResult {
  const fn = findFunction(state, fnName);
  if (!fn) return fail(`Function not found: ${functionArn(fnName)}`);
  if (!Number.isInteger(input.memoryMb) || input.memoryMb < 128 || input.memoryMb > 10240) {
    return fail("Memory must be a whole number of MB from 128 to 10240.");
  }
  if (!Number.isInteger(input.timeoutSeconds) || input.timeoutSeconds < 1 || input.timeoutSeconds > 900) {
    return fail("Timeout must be from 1 second to 15 minutes (900 seconds).");
  }
  if (!findRole(state, input.roleName)) return fail("Choose an existing role.");
  return ok({
    ...state,
    functions: state.functions.map((entry) =>
      entry.name === fnName
        ? { ...entry, description: input.description.trim(), memoryMb: input.memoryMb, timeoutSeconds: input.timeoutSeconds, roleName: input.roleName, lastModified: now }
        : entry,
    ),
  });
}

const ENV_KEY = /^[a-zA-Z]([a-zA-Z0-9_])+$/;
const RESERVED_ENV = ["AWS_REGION", "AWS_DEFAULT_REGION", "AWS_LAMBDA_FUNCTION_NAME", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"];

export function setEnvironment(state: ServerlessState, fnName: string, vars: EnvVar[], now: string): SimResult {
  const fn = findFunction(state, fnName);
  if (!fn) return fail(`Function not found: ${functionArn(fnName)}`);
  const cleaned = vars.map((entry) => ({ key: entry.key.trim(), value: entry.value }));
  for (const entry of cleaned) {
    if (!ENV_KEY.test(entry.key)) {
      return fail(`The key "${entry.key}" isn't valid. Keys start with a letter and contain only letters, numbers and underscores, at least 2 characters.`);
    }
    if (RESERVED_ENV.includes(entry.key)) {
      return fail(`Lambda was unable to configure your environment variables because the environment variables you have provided contains reserved keys that are currently not supported for modification. Reserved keys used in this request: ${entry.key}`);
    }
  }
  const keys = cleaned.map((entry) => entry.key);
  const duplicate = keys.find((key, index) => keys.indexOf(key) !== index);
  if (duplicate) return fail(`Each key must be unique. ${duplicate} appears more than once.`);
  return ok({ ...state, functions: state.functions.map((entry) => (entry.name === fnName ? { ...entry, env: cleaned, lastModified: now } : entry)) });
}

export function deleteFunction(state: ServerlessState, fnName: string): SimResult {
  if (!findFunction(state, fnName)) return fail(`Function not found: ${functionArn(fnName)}`);
  return ok({ ...state, functions: state.functions.filter((fn) => fn.name !== fnName) });
}

/** The methods in every API that send requests to this function, for its Triggers. */
export function functionTriggers(state: ServerlessState, fnName: string): Array<{ api: RestApi; method: HttpMethod; path: string }> {
  return state.apis.flatMap((api) =>
    api.resources.flatMap((resource) =>
      resource.methods
        .filter((method) => method.integration.type === "LAMBDA" && method.integration.functionName === fnName)
        .map((method) => ({ api, method: method.httpMethod, path: resource.path })),
    ),
  );
}

/** The handler the lab provides, shown read-only on the function's Code tab. */
export const HANDLER_CODE = `import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE_NAME = process.env.TABLE_NAME;

const reply = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? "" : JSON.stringify(body),
});

export const handler = async (event) => {
  const id = event.pathParameters?.id;
  try {
    const input = event.body ? JSON.parse(event.body) : {};
    switch (\`\${event.httpMethod} \${event.resource}\`) {
      case "GET /products": {
        const { Items } = await db.send(new ScanCommand({ TableName: TABLE_NAME }));
        return reply(200, Items);
      }
      case "POST /products": {
        if (!input.productId) return reply(400, { message: "productId is required" });
        await db.send(new PutCommand({
          TableName: TABLE_NAME,
          Item: input,
          ConditionExpression: "attribute_not_exists(productId)",
        }));
        return reply(201, input);
      }
      case "GET /products/{id}": {
        const { Item } = await db.send(new GetCommand({ TableName: TABLE_NAME, Key: { productId: id } }));
        return Item ? reply(200, Item) : reply(404, { message: \`Product \${id} not found\` });
      }
      case "PUT /products/{id}": {
        const names = Object.keys(input).filter((name) => name !== "productId");
        if (names.length === 0) return reply(400, { message: "Send at least one attribute to update" });
        const { Attributes } = await db.send(new UpdateCommand({
          TableName: TABLE_NAME,
          Key: { productId: id },
          UpdateExpression: "SET " + names.map((_, i) => \`#n\${i} = :v\${i}\`).join(", "),
          ExpressionAttributeNames: Object.fromEntries(names.map((name, i) => [\`#n\${i}\`, name])),
          ExpressionAttributeValues: Object.fromEntries(names.map((name, i) => [\`:v\${i}\`, input[name]])),
          ConditionExpression: "attribute_exists(productId)",
          ReturnValues: "ALL_NEW",
        }));
        return reply(200, Attributes);
      }
      case "DELETE /products/{id}": {
        await db.send(new DeleteCommand({ TableName: TABLE_NAME, Key: { productId: id } }));
        return reply(204);
      }
      default:
        return reply(400, { message: \`Unsupported route: \${event.httpMethod} \${event.resource}\` });
    }
  } catch (error) {
    if (error instanceof SyntaxError) return reply(400, { message: "The request body must be valid JSON" });
    if (error.name === "ConditionalCheckFailedException") {
      return event.httpMethod === "POST"
        ? reply(409, { message: "A product with this productId already exists" })
        : reply(404, { message: \`Product \${id} not found\` });
    }
    console.error(error);
    return reply(502, { error: error.name, message: error.message });
  }
};
`;

/* ---------------------------------------------------------------------- */
/* API Gateway                                                            */
/* ---------------------------------------------------------------------- */

export interface CreateApiInput {
  name: string;
  description: string;
  endpointType: EndpointType;
}

export function createRestApi(state: ServerlessState, input: CreateApiInput, now: string): SimResult {
  const name = input.name.trim();
  if (!name) return fail("Enter a name for the API.");
  if (name.length > 1024) return fail("The API name must be 1024 characters or fewer.");
  const id = hashId(`api:${name}:${state.seq}`, 10);
  const api: RestApi = {
    id,
    name,
    description: input.description.trim(),
    endpointType: input.endpointType,
    createdAt: now,
    resources: [{ id: hashId(`root:${id}`, 10), path: "/", pathPart: "", parentId: null, methods: [] }],
    deployments: [],
    stages: [],
  };
  return ok({ ...state, apis: [...state.apis, api], seq: state.seq + 1 });
}

export function deleteRestApi(state: ServerlessState, apiId: string): SimResult {
  if (!findApi(state, apiId)) return fail(`Invalid API identifier specified ${ACCOUNT_ID}:${apiId}`);
  return ok({ ...state, apis: state.apis.filter((api) => api.id !== apiId), tests: state.tests.filter((test) => test.apiId !== apiId) });
}

function updateApi(state: ServerlessState, apiId: string, update: (api: RestApi) => RestApi): ServerlessState {
  return { ...state, apis: state.apis.map((api) => (api.id === apiId ? update(api) : api)) };
}

const PATH_PART = /^([a-zA-Z0-9._-]+|\{[a-zA-Z0-9._-]+\+?\})$/;
export const PATH_PART_RULE =
  "Resource's path part only allow a-zA-Z0-9._- and curly braces at the beginning and the end and an optional plus sign before the closing brace.";

export function createResource(state: ServerlessState, apiId: string, input: { parentId: string; pathPart: string }): SimResult {
  const api = findApi(state, apiId);
  if (!api) return fail(`Invalid API identifier specified ${ACCOUNT_ID}:${apiId}`);
  const parent = findResource(api, input.parentId);
  if (!parent) return fail("Choose the parent resource path.");
  const pathPart = input.pathPart.trim();
  if (!pathPart) return fail("Enter a resource name.");
  if (!PATH_PART.test(pathPart)) return fail(PATH_PART_RULE);
  const siblings = api.resources.filter((resource) => resource.parentId === parent.id);
  if (siblings.some((resource) => resource.pathPart === pathPart)) {
    return fail(`Another resource with the same parent already has this name: ${pathPart}`);
  }
  const variable = siblings.find((resource) => resource.pathPart.startsWith("{"));
  if (pathPart.startsWith("{") && variable) {
    return fail(`A sibling (${variable.pathPart}) of this resource already has a variable path part -- only one is allowed`);
  }
  const path = parent.path === "/" ? `/${pathPart}` : `${parent.path}/${pathPart}`;
  const resource: ApiResource = { id: hashId(`res:${apiId}:${path}:${state.seq}`, 6), path, pathPart, parentId: parent.id, methods: [] };
  return ok({ ...updateApi(state, apiId, (entry) => ({ ...entry, resources: [...entry.resources, resource] })), seq: state.seq + 1 });
}

export function deleteResource(state: ServerlessState, apiId: string, resourceId: string): SimResult {
  const api = findApi(state, apiId);
  const resource = api && findResource(api, resourceId);
  if (!api || !resource) return fail("Invalid Resource identifier specified");
  if (resource.parentId === null) return fail("You can't delete the root resource of an API.");
  const doomed = new Set([resourceId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const entry of api.resources) {
      if (entry.parentId && doomed.has(entry.parentId) && !doomed.has(entry.id)) {
        doomed.add(entry.id);
        grew = true;
      }
    }
  }
  return ok(updateApi(state, apiId, (entry) => ({ ...entry, resources: entry.resources.filter((item) => !doomed.has(item.id)) })));
}

function validateIntegration(state: ServerlessState, integration: Integration): string | null {
  if (integration.type === "LAMBDA") {
    if (!integration.functionName) return "Choose a Lambda function.";
    if (!findFunction(state, integration.functionName)) {
      return `Function not found: ${functionArn(integration.functionName)}. Create the function in Lambda first.`;
    }
  }
  return null;
}

const cleanIntegration = (integration: Integration): Integration =>
  integration.type === "LAMBDA" ? integration : { type: "MOCK", proxy: false, functionName: null };

export function putMethod(state: ServerlessState, apiId: string, resourceId: string, method: ApiMethod): SimResult {
  const api = findApi(state, apiId);
  const resource = api && findResource(api, resourceId);
  if (!api || !resource) return fail("Invalid Resource identifier specified");
  if (resource.methods.some((entry) => entry.httpMethod === method.httpMethod)) return fail("Method already exists for this resource");
  const error = validateIntegration(state, method.integration);
  if (error) return fail(error);
  const added: ApiMethod = { httpMethod: method.httpMethod, integration: cleanIntegration(method.integration) };
  return ok(
    updateApi(state, apiId, (entry) => ({
      ...entry,
      resources: entry.resources.map((item) => (item.id === resourceId ? { ...item, methods: [...item.methods, added] } : item)),
    })),
  );
}

export function updateIntegration(state: ServerlessState, apiId: string, resourceId: string, httpMethod: HttpMethod, integration: Integration): SimResult {
  const api = findApi(state, apiId);
  const resource = api && findResource(api, resourceId);
  if (!api || !resource || !resource.methods.some((entry) => entry.httpMethod === httpMethod)) return fail("Invalid Method identifier specified");
  const error = validateIntegration(state, integration);
  if (error) return fail(error);
  return ok(
    updateApi(state, apiId, (entry) => ({
      ...entry,
      resources: entry.resources.map((item) =>
        item.id === resourceId
          ? { ...item, methods: item.methods.map((m) => (m.httpMethod === httpMethod ? { ...m, integration: cleanIntegration(integration) } : m)) }
          : item,
      ),
    })),
  );
}

export function deleteMethod(state: ServerlessState, apiId: string, resourceId: string, httpMethod: HttpMethod): SimResult {
  const api = findApi(state, apiId);
  const resource = api && findResource(api, resourceId);
  if (!api || !resource || !resource.methods.some((entry) => entry.httpMethod === httpMethod)) return fail("Invalid Method identifier specified");
  return ok(
    updateApi(state, apiId, (entry) => ({
      ...entry,
      resources: entry.resources.map((item) => (item.id === resourceId ? { ...item, methods: item.methods.filter((m) => m.httpMethod !== httpMethod) } : item)),
    })),
  );
}

/** A comparable signature of every method and its integration. */
function methodSignature(path: string, method: ApiMethod): string {
  const { type, proxy, functionName } = method.integration;
  return `${method.httpMethod} ${path} ${type} ${proxy} ${functionName ?? ""}`;
}

function signatures(resources: ApiResource[]): string[] {
  return resources.flatMap((resource) => resource.methods.map((method) => methodSignature(resource.path, method))).sort();
}

export const countMethods = (resources: ApiResource[]) => resources.reduce((sum, resource) => sum + resource.methods.length, 0);

export const NEW_STAGE = "*New stage*";
const STAGE_NAME = /^[a-zA-Z0-9_-]{1,128}$/;

export function deployApi(state: ServerlessState, apiId: string, input: { stage: string; stageName: string; description: string }, now: string): SimResult {
  const api = findApi(state, apiId);
  if (!api) return fail(`Invalid API identifier specified ${ACCOUNT_ID}:${apiId}`);
  if (countMethods(api.resources) === 0) return fail("The REST API doesn't contain any methods. Create a method before you deploy the API.");
  if (!input.stage) return fail("Choose a stage.");
  const isNew = input.stage === NEW_STAGE;
  const stageName = isNew ? input.stageName.trim() : input.stage;
  if (isNew) {
    if (!STAGE_NAME.test(stageName)) return fail("Stage name can contain only letters, numbers, hyphens and underscores, from 1 to 128 characters.");
    if (api.stages.some((stage) => stage.name === stageName)) return fail(`Stage already exists: ${stageName}. Choose it from the Stage list instead.`);
  } else if (!api.stages.some((stage) => stage.name === stageName)) {
    return fail(`Invalid stage identifier specified: ${stageName}`);
  }
  const deployment: Deployment = {
    id: hashId(`dep:${apiId}:${state.seq}`, 6),
    description: input.description.trim(),
    createdAt: now,
    resources: JSON.parse(JSON.stringify(api.resources)) as ApiResource[],
  };
  return ok({
    ...updateApi(state, apiId, (entry) => ({
      ...entry,
      deployments: [...entry.deployments, deployment],
      stages: isNew
        ? [...entry.stages, { name: stageName, description: "", deploymentId: deployment.id, createdAt: now, lastUpdated: now }]
        : entry.stages.map((stage) => (stage.name === stageName ? { ...stage, deploymentId: deployment.id, lastUpdated: now } : stage)),
    })),
    seq: state.seq + 1,
  });
}

export function stageDeployment(api: RestApi, stageName: string): Deployment | undefined {
  const stage = api.stages.find((entry) => entry.name === stageName);
  return stage ? api.deployments.find((deployment) => deployment.id === stage.deploymentId) : undefined;
}

/** True when the stage's deployment has exactly the API's current resources and methods. */
export function stageIsCurrent(api: RestApi, stageName: string): boolean {
  const deployment = stageDeployment(api, stageName);
  return Boolean(deployment) && JSON.stringify(signatures(deployment!.resources)) === JSON.stringify(signatures(api.resources));
}

/* ---------------------------------------------------------------------- */
/* What the lab needs from the API                                        */
/* ---------------------------------------------------------------------- */

export const REQUIRED_ROUTES: Array<{ method: HttpMethod; path: string }> = [
  { method: "POST", path: "/products" },
  { method: "GET", path: "/products" },
  { method: "GET", path: "/products/{id}" },
  { method: "PUT", path: "/products/{id}" },
  { method: "DELETE", path: "/products/{id}" },
];

const routeKey = (method: HttpMethod, path: string) => `${method} ${path}`;

function findMethod(resources: ApiResource[], method: HttpMethod, path: string): ApiMethod | undefined {
  return resources.find((resource) => resource.path === path)?.methods.find((entry) => entry.httpMethod === method);
}

const correctlyIntegrated = (method: ApiMethod | undefined) =>
  Boolean(method && method.integration.type === "LAMBDA" && method.integration.proxy && method.integration.functionName === LAB_FUNCTION);

/** The required routes that are missing or wired wrong in a set of resources. */
type RouteProblem = { key: string; problem: "missing" | "not-lambda" | "no-proxy" | "wrong-function" };

function routeProblems(resources: ApiResource[]): RouteProblem[] {
  return REQUIRED_ROUTES.flatMap(({ method, path }): RouteProblem[] => {
    const found = findMethod(resources, method, path);
    const key = routeKey(method, path);
    if (!found) return [{ key, problem: "missing" }];
    if (found.integration.type !== "LAMBDA") return [{ key, problem: "not-lambda" }];
    if (!found.integration.proxy) return [{ key, problem: "no-proxy" }];
    if (found.integration.functionName !== LAB_FUNCTION) return [{ key, problem: "wrong-function" }];
    return [];
  });
}

/** The products-api REST API the lab grades: the one named products-api that's closest to done. */
export function labApi(state: ServerlessState): RestApi | undefined {
  const named = state.apis.filter((api) => api.name === LAB_API);
  const score = (api: RestApi) =>
    (api.endpointType === "REGIONAL" ? 10 : 0) + (5 - routeProblems(api.resources).length) * 2 + (api.stages.some((stage) => stage.name === LAB_STAGE) ? 1 : 0);
  return [...named].sort((a, b) => score(b) - score(a))[0];
}

const labFunction = (state: ServerlessState) => findFunction(state, LAB_FUNCTION);

export function labTable(state: ServerlessState): Table | undefined {
  const table = findTable(state, LAB_TABLE);
  return table && table.partitionKey.name === LAB_KEY && table.partitionKey.type === "S" && !table.sortKey && table.capacityMode === "on-demand"
    ? table
    : undefined;
}

/* ---------------------------------------------------------------------- */
/* The method tester: API Gateway -> Lambda handler -> DynamoDB            */
/* ---------------------------------------------------------------------- */

class DynamoError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

interface HandlerEvent {
  httpMethod?: string;
  resource?: string;
  path?: string;
  pathParameters?: Record<string, string> | null;
  queryStringParameters?: Record<string, string> | null;
  headers?: Record<string, string> | null;
  body?: string | null;
}

interface HandlerResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

const reply = (statusCode: number, body?: unknown): HandlerResponse => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? "" : JSON.stringify(body),
});

/** Runs the provided handler code against the simulated tables, with the function's role and variables. */
function runHandler(state: ServerlessState, fn: LambdaFunction, event: HandlerEvent): { tables: Table[]; response: HandlerResponse; errorLog: string | null } {
  let tables = state.tables;
  const role = findRole(state, fn.roleName);
  const tableName = envValue(fn, "TABLE_NAME");
  const id = event.pathParameters?.id;

  /** One DynamoDB call: validation, then IAM, then the table lookup, like the service. */
  const table = (action: string): Table => {
    if (!tableName) {
      throw new DynamoError("ValidationException", "1 validation error detected: Value null at 'tableName' failed to satisfy constraint: Member must not be null");
    }
    const arn = tableArn(tableName);
    if (!roleAllows(role, `dynamodb:${action}`, arn)) {
      throw new DynamoError(
        "AccessDeniedException",
        `User: arn:aws:sts::${ACCOUNT_ID}:assumed-role/${fn.roleName}/${fn.name} is not authorized to perform: dynamodb:${action} on resource: ${arn} because no identity-based policy allows the dynamodb:${action} action`,
      );
    }
    const found = tables.find((entry) => entry.name === tableName);
    if (!found) throw new DynamoError("ResourceNotFoundException", "Requested resource not found");
    return found;
  };
  const checkKey = (found: Table, item: Item) => {
    const pk = found.partitionKey;
    if (!(pk.name in item)) {
      throw new DynamoError("ValidationException", `One or more parameter values were invalid: Missing the key ${pk.name} in the item`);
    }
    const actual = typeof item[pk.name] === "number" ? "N" : typeof item[pk.name] === "string" ? "S" : "M";
    if (actual !== pk.type) {
      throw new DynamoError("ValidationException", `One or more parameter values were invalid: Type mismatch for key ${pk.name} expected: ${pk.type} actual: ${actual}`);
    }
  };
  const keyCheck = (found: Table) => {
    if (found.partitionKey.name !== LAB_KEY || found.sortKey) {
      throw new DynamoError("ValidationException", "The provided key element does not match the schema");
    }
  };
  const save = (found: Table, items: Item[]) => {
    tables = tables.map((entry) => (entry.name === found.name ? { ...entry, items } : entry));
  };

  try {
    let input: Item = {};
    if (event.body) {
      const parsed: unknown = JSON.parse(event.body);
      input = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Item) : {};
    }
    let response: HandlerResponse;
    switch (`${event.httpMethod} ${event.resource}`) {
      case "GET /products": {
        response = reply(200, table("Scan").items);
        break;
      }
      case "POST /products": {
        if (!input.productId) {
          response = reply(400, { message: "productId is required" });
          break;
        }
        const found = table("PutItem");
        checkKey(found, input);
        if (found.items.some((item) => item[found.partitionKey.name] === input[found.partitionKey.name])) {
          throw new DynamoError("ConditionalCheckFailedException", "The conditional request failed");
        }
        save(found, [...found.items, input]);
        response = reply(201, input);
        break;
      }
      case "GET /products/{id}": {
        const found = table("GetItem");
        keyCheck(found);
        const item = found.items.find((entry) => entry.productId === id);
        response = item ? reply(200, item) : reply(404, { message: `Product ${id} not found` });
        break;
      }
      case "PUT /products/{id}": {
        const names = Object.keys(input).filter((name) => name !== "productId");
        if (names.length === 0) {
          response = reply(400, { message: "Send at least one attribute to update" });
          break;
        }
        const found = table("UpdateItem");
        keyCheck(found);
        const existing = found.items.find((entry) => entry.productId === id);
        if (!existing) throw new DynamoError("ConditionalCheckFailedException", "The conditional request failed");
        const updated: Item = { ...existing, ...Object.fromEntries(names.map((name) => [name, input[name]])) };
        save(found, found.items.map((entry) => (entry === existing ? updated : entry)));
        response = reply(200, updated);
        break;
      }
      case "DELETE /products/{id}": {
        const found = table("DeleteItem");
        keyCheck(found);
        save(found, found.items.filter((entry) => entry.productId !== id));
        response = reply(204);
        break;
      }
      default:
        response = reply(400, { message: `Unsupported route: ${event.httpMethod} ${event.resource}` });
    }
    return { tables, response, errorLog: null };
  } catch (error) {
    if (error instanceof SyntaxError) {
      return { tables, response: reply(400, { message: "The request body must be valid JSON" }), errorLog: null };
    }
    const dynamo = error as DynamoError;
    if (dynamo.code === "ConditionalCheckFailedException") {
      const response =
        event.httpMethod === "POST" ? reply(409, { message: "A product with this productId already exists" }) : reply(404, { message: `Product ${id} not found` });
      return { tables, response, errorLog: null };
    }
    return {
      tables,
      response: reply(502, { error: dynamo.code, message: dynamo.message }),
      errorLog: `ERROR\tInvoke Error\t${dynamo.code}: ${dynamo.message}`,
    };
  }
}

function parseLines(text: string, separator: string): Record<string, string> {
  return Object.fromEntries(
    text
      .split(/[\n&]/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const index = line.indexOf(separator);
        return index === -1 ? [line, ""] : [line.slice(0, index).trim(), line.slice(index + 1).trim()];
      }),
  );
}

const REASONS: Record<number, string> = { 200: "OK", 201: "Created", 204: "No Content", 400: "Bad Request", 404: "Not Found", 409: "Conflict", 500: "Internal Server Error", 502: "Bad Gateway" };
export const reasonPhrase = (status: number) => REASONS[status] ?? "";

function requestId(seq: number) {
  const hex = hashId(`req:${seq}`, 32).replace(/[g-z]/g, (char) => ((char.charCodeAt(0) - 103) % 10).toString());
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** Runs the Test tab for one method, like API Gateway's test invocation. */
export function testMethod(state: ServerlessState, apiId: string, resourceId: string, httpMethod: HttpMethod, request: TestRequest, now: string): SimResult {
  const api = findApi(state, apiId);
  const resource = api && findResource(api, resourceId);
  const method = resource?.methods.find((entry) => entry.httpMethod === httpMethod);
  if (!api || !resource || !method) return fail("Invalid Method identifier specified");

  const variable = resource.path.match(/\{([^}+]+)\+?\}/)?.[1];
  const pathValue = request.pathValue.trim();
  if (variable && !pathValue) return fail(`Enter a value for the {${variable}} path parameter.`);
  const requestPath = variable ? resource.path.replace(/\{[^}]+\}/, pathValue) : resource.path;
  const query = request.query.trim() ? parseLines(request.query.replace(/^\?/, ""), "=") : null;
  const headers = request.headers.trim() ? parseLines(request.headers, ":") : null;
  const body = request.body.trim() ? request.body : null;

  const seq = state.seq;
  const rid = requestId(seq);
  const stamp = new Date(now).toUTCString();
  const log = (line: string) => `${stamp} : ${line}`;
  const traceId = `Root=1-${hashId(`trace:${seq}`, 8)}-${hashId(`trace2:${seq}`, 24)};Sampled=0`;
  const logs = [
    `Execution log for request ${rid}`,
    log(`Starting execution for request: ${rid}`),
    log(`HTTP Method: ${httpMethod}, Resource Path: ${requestPath}`),
    log(`Method request path: ${JSON.stringify(variable ? { [variable]: pathValue } : {})}`),
    log(`Method request query string: ${JSON.stringify(query ?? {})}`),
    log(`Method request headers: ${JSON.stringify(headers ?? {})}`),
    log(`Method request body before transformations: ${body ?? ""}`),
  ];

  let tables = state.tables;
  let status: number;
  let responseBody: string;
  let responseHeaders: Record<string, string> = { "X-Amzn-Trace-Id": traceId };
  const integrationLatency = 40 + ((seq * 53) % 110);
  let latency = integrationLatency + 8;

  if (method.integration.type === "MOCK") {
    status = 200;
    responseBody = "";
    responseHeaders = { "Content-Type": "application/json", ...responseHeaders };
    logs.push(log("Method response body after transformations: "), log(`Method response headers: ${JSON.stringify(responseHeaders)}`));
    latency = 4;
  } else {
    const fn = findFunction(state, method.integration.functionName ?? "");
    const uri = `https://lambda.${REGION}.amazonaws.com/2015-03-31/functions/${functionArn(method.integration.functionName ?? "")}/invocations`;
    logs.push(log(`Endpoint request URI: ${uri}`));
    if (!fn) {
      status = 500;
      responseBody = JSON.stringify({ message: "Internal server error" });
      responseHeaders = { "Content-Type": "application/json", "x-amzn-ErrorType": "InternalServerErrorException", ...responseHeaders };
      logs.push(
        log(`Execution failed due to configuration error: Function not found: ${functionArn(method.integration.functionName ?? "")}`),
        log("Method completed with status: 500"),
      );
    } else {
      const event: HandlerEvent = method.integration.proxy
        ? {
            httpMethod,
            resource: resource.path,
            path: requestPath,
            pathParameters: variable ? { [variable]: pathValue } : null,
            queryStringParameters: query,
            headers,
            body,
          }
        : // Without proxy integration, the default mapping passes only the request body.
          { body: null, ...(body ? safeParse(body) : {}) };
      logs.push(log(`Endpoint request body after transformations: ${JSON.stringify(event)}`), log(`Sending request to ${uri}`));
      const result = runHandler(state, fn, event);
      tables = result.tables;
      if (result.errorLog) {
        logs.push(log(`Lambda function log: ${result.errorLog}`));
      }
      logs.push(
        log(`Received response. Status: 200, Integration latency: ${integrationLatency} ms`),
        log(`Endpoint response body before transformations: ${JSON.stringify(result.response)}`),
      );
      if (method.integration.proxy) {
        status = result.response.statusCode;
        responseBody = result.response.body;
        responseHeaders = { ...result.response.headers, ...responseHeaders };
      } else {
        // A non-proxy integration returns the function's whole return value as the body.
        status = 200;
        responseBody = JSON.stringify(result.response);
        responseHeaders = { "Content-Type": "application/json", ...responseHeaders };
      }
      logs.push(log(`Method response body after transformations: ${responseBody}`), log(`Method response headers: ${JSON.stringify(responseHeaders)}`));
    }
  }
  if (status !== 500 || method.integration.type === "MOCK") {
    logs.push(log("Successfully completed execution"), log(`Method completed with status: ${status}`));
  }

  const deployment = stageDeployment(api, LAB_STAGE);
  const deployed = deployment ? findMethod(deployment.resources, httpMethod, resource.path) : undefined;
  const required = REQUIRED_ROUTES.some((route) => route.method === httpMethod && route.path === resource.path);
  const counts =
    required &&
    status >= 200 &&
    status < 300 &&
    correctlyIntegrated(method) &&
    Boolean(deployed) &&
    methodSignature(resource.path, deployed!) === methodSignature(resource.path, method);

  const test: TestResult = {
    id: seq,
    apiId,
    resourcePath: resource.path,
    httpMethod,
    requestPath,
    status,
    latencyMs: latency,
    body: responseBody,
    headers: responseHeaders,
    logs,
    counts,
    at: now,
  };
  return ok({ ...state, tables, tests: [...state.tests, test], seq: seq + 1 });
}

function safeParse(body: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(body);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The most recent test of one method, for the Test tab. */
export function lastTest(state: ServerlessState, apiId: string, path: string, method: HttpMethod): TestResult | undefined {
  return [...state.tests].reverse().find((test) => test.apiId === apiId && test.resourcePath === path && test.httpMethod === method);
}

/* ---------------------------------------------------------------------- */
/* Lab tasks and project                                                  */
/* ---------------------------------------------------------------------- */

function tableHint(state: ServerlessState): string | null {
  const table = findTable(state, LAB_TABLE);
  if (!table) {
    const other = state.tables[0];
    return other ? `Your table is named ${dyn(other.name)}. Table names are case sensitive: create one named ${dyn(LAB_TABLE)}.` : null;
  }
  if (table.partitionKey.name !== LAB_KEY) {
    return `The partition key is ${dyn(table.partitionKey.name)}. The function looks items up by ${dyn(LAB_KEY)}. Delete the table and create it again with partition key ${dyn(LAB_KEY)}.`;
  }
  if (table.partitionKey.type !== "S") return `${dyn(LAB_KEY)} is a ${dyn(KEY_TYPE_LABELS[table.partitionKey.type])}. Product ids like p-100 are text, so recreate the table with type String.`;
  if (table.sortKey) return `The table has a sort key (${dyn(table.sortKey.name)}). Each product has one item, so recreate the table with only the partition key.`;
  return "The table uses provisioned capacity. Recreate it with On-demand capacity (the default settings), so you pay only for the requests the API makes.";
}

function functionHint(state: ServerlessState): string | null {
  const fn = labFunction(state);
  if (!fn) {
    const other = state.functions[0];
    return other ? `Your function is named ${dyn(other.name)}. Create one named ${dyn(LAB_FUNCTION)}.` : null;
  }
  if (fn.runtime !== LAB_RUNTIME) {
    return `${dyn(LAB_FUNCTION)} uses ${dyn(runtimeLabel(fn.runtime))}, but the provided handler is JavaScript for Node.js 22.x. Delete the function (Actions, Delete) and create it again with Node.js 22.x.`;
  }
  const tableName = envValue(fn, "TABLE_NAME");
  if (tableName !== LAB_TABLE) {
    return tableName === undefined
      ? "The code reads the table name from process.env.TABLE_NAME. In Configuration, Environment variables, add TABLE_NAME with the value Products."
      : `TABLE_NAME is "${dyn(tableName)}". DynamoDB table names are case sensitive: set it to Products.`;
  }
  const role = findRole(state, fn.roleName);
  const access = roleAccess(role);
  if (access === "too-broad") {
    return `${dyn(fn.roleName)} works, but it allows every action on every resource. If the function had a bug or its code leaked, it could delete anything in the account. Least privilege means only what the function needs: in Configuration, Permissions, choose Edit and switch to ${dyn(LAB_ROLE)}.`;
  }
  if (access !== "least-privilege") {
    return `The execution role ${dyn(fn.roleName)} only lets the function write logs. It has no DynamoDB permissions, so every request to the table will be denied. In Configuration, Permissions, choose Edit and pick the existing role ${dyn(LAB_ROLE)}.`;
  }
  return null;
}

const PROBLEM_TEXT = {
  missing: "is missing",
  "not-lambda": "doesn't use a Lambda function integration",
  "no-proxy": "has Lambda proxy integration turned off",
  "wrong-function": `isn't integrated with ${LAB_FUNCTION}`,
};

function apiHint(state: ServerlessState): string | null {
  const api = labApi(state);
  if (!api) {
    const other = state.apis[0];
    return other ? `Your API is named ${dyn(other.name)}. Create a REST API named ${dyn(LAB_API)}.` : null;
  }
  if (api.endpointType !== "REGIONAL") {
    return `${dyn(LAB_API)} is ${dyn(endpointLabel(api.endpointType))}. Create the REST API again with API endpoint type Regional: the shop's clients are in the same Region.`;
  }
  const problems = routeProblems(api.resources);
  if (problems.length === 0) return null;
  if (!findResourceByPath(api, "/products")) return "Create the resource /products under /, then its child resource {id}.";
  if (!findResourceByPath(api, "/products/{id}")) {
    const child = api.resources.find((resource) => resource.parentId === findResourceByPath(api, "/products")?.id && resource.pathPart.startsWith("{"));
    return child
      ? `The child resource is ${dyn(child.path)}. The function reads event.pathParameters.id, so name it {id}.`
      : "Select /products and create a child resource named {id}, so the path is /products/{id}.";
  }
  const wired = problems.filter((entry) => entry.problem !== "missing");
  if (wired.length > 0) {
    const first = wired[0];
    return `${dyn(first.key)} ${dyn(PROBLEM_TEXT[first.problem])}. Open the method's Integration request tab and choose Edit: use Lambda function, ${dyn(LAB_FUNCTION)}, with Lambda proxy integration on.`;
  }
  return `Still to create: ${dyn(problems.map((entry) => entry.key).join(", "))}.`;
}

function deployHint(state: ServerlessState, apiDone: boolean): string | null {
  const api = labApi(state);
  if (!api || api.stages.length === 0) return null;
  const prod = api.stages.find((stage) => stage.name === LAB_STAGE);
  if (!prod) {
    return `Your stage is named ${dyn(api.stages.map((stage) => stage.name).join(", "))}. Choose Deploy API again and create a new stage named ${dyn(LAB_STAGE)}.`;
  }
  const deployment = stageDeployment(api, LAB_STAGE);
  const missing = deployment ? routeProblems(deployment.resources) : [];
  if (missing.length > 0) {
    return apiDone
      ? `The ${dyn(LAB_STAGE)} stage is out of date: its deployment is missing ${dyn(missing.map((entry) => entry.key).join(", "))}. Changes aren't live until you deploy again. Choose Deploy API and pick ${dyn(LAB_STAGE)}.`
      : `The ${dyn(LAB_STAGE)} stage only has what existed when you deployed. Finish every method, then deploy to ${dyn(LAB_STAGE)} again.`;
  }
  return null;
}

const TESTED_ROUTES = REQUIRED_ROUTES.filter((route) => !(route.method === "GET" && route.path === "/products"));

function testHint(state: ServerlessState, missing: string[]): string | null {
  const api = labApi(state);
  if (!api) return null;
  const recent = [...state.tests].reverse().find((test) => test.apiId === api.id);
  if (!recent) return null;
  if (recent.status === 502 && recent.body.includes("AccessDeniedException")) {
    return "The function's execution role isn't allowed to use the Products table. In Lambda, open products-api, then Configuration, Permissions, and switch the role to products-api-dynamodb-role.";
  }
  if (recent.status >= 500) return "The last test failed in the function. Read the response body and the logs: they name the DynamoDB error.";
  if (recent.status >= 200 && recent.status < 300 && !recent.counts) {
    return `${dyn(recent.httpMethod)} ${dyn(recent.resourcePath)} worked, but it doesn't match what's deployed to ${dyn(LAB_STAGE)}. Deploy the API to ${dyn(LAB_STAGE)}, then test it again.`;
  }
  if (recent.status === 404 && recent.resourcePath === "/products/{id}") {
    return `No product has the id ${dyn(recent.requestPath.split("/").pop())}. Create it with POST /products first, using the same productId.`;
  }
  return missing.length > 0 ? `Still to succeed: ${dyn(missing.join(", "))}.` : null;
}

export function serverlessApiAwsTasks(state: ServerlessState): LabTask[] {
  const tableDone = Boolean(labTable(state));
  const functionDone = functionHint(state) === null && Boolean(labFunction(state));
  const api = labApi(state);
  const apiDone = Boolean(api && api.endpointType === "REGIONAL" && routeProblems(api.resources).length === 0);
  const deployment = api ? stageDeployment(api, LAB_STAGE) : undefined;
  const deployDone = Boolean(api && deployment && routeProblems(deployment.resources).length === 0);
  const passed = new Set(state.tests.filter((test) => test.counts && test.apiId === api?.id).map((test) => routeKey(test.httpMethod, test.resourcePath)));
  const untested = TESTED_ROUTES.map((route) => routeKey(route.method, route.path)).filter((key) => !passed.has(key));
  const testsDone = deployDone && untested.length === 0;

  return [
    {
      id: "create-table",
      title: "Create the Products table",
      detail: "In DynamoDB, create a table named Products with partition key productId (String), no sort key, and on-demand capacity (the default settings).",
      done: tableDone,
      hint: tableDone ? null : tableHint(state),
    },
    {
      id: "create-function",
      title: "Create the products function",
      detail:
        "In Lambda, author a function from scratch named products-api with Node.js 22.x. Give it the least-privilege execution role products-api-dynamodb-role, and add the environment variable TABLE_NAME = Products in Configuration.",
      done: functionDone,
      hint: functionDone ? null : functionHint(state),
    },
    {
      id: "create-api",
      title: "Create the REST API",
      detail:
        "In API Gateway, build a REST API named products-api (Regional). Create /products and /products/{id}, then POST and GET on /products and GET, PUT and DELETE on /{id}, each a Lambda proxy integration with products-api.",
      done: apiDone,
      hint: apiDone ? null : apiHint(state),
    },
    {
      id: "deploy-api",
      title: "Deploy the API to a stage",
      detail: "On the Resources page, choose Deploy API, pick *New stage* and name it prod. The stage's invoke URL is your API's public address.",
      done: deployDone,
      hint: deployDone ? null : deployHint(state, apiDone),
    },
    {
      id: "test-crud",
      title: "Test every CRUD endpoint",
      detail:
        'Use each method\'s Test tab: POST /products with a body like {"productId": "p-100", "name": "Mug", "price": 12}, then GET, PUT and DELETE /products/{id} with id p-100. Check the item in DynamoDB Explore items.',
      done: testsDone,
      hint: testsDone ? null : testHint(state, untested),
    },
  ];
}

export function serverlessApiAwsResources(state: ServerlessState): ProjectResource[] {
  const table = labTable(state) ?? findTable(state, LAB_TABLE);
  const fn = labFunction(state);
  const api = labApi(state);
  const stage = api?.stages.find((entry) => entry.name === LAB_STAGE);
  const deployment = api ? stageDeployment(api, LAB_STAGE) : undefined;
  const role = fn ? findRole(state, fn.roleName) : undefined;
  return [
    {
      label: "DynamoDB table",
      value: table ? `${table.name} (partition key ${table.partitionKey.name}, ${table.capacityMode === "on-demand" ? "on-demand" : "provisioned"})` : "Not created",
    },
    { label: "Lambda function", value: fn ? `${fn.name} (${runtimeLabel(fn.runtime)}, ${fn.architecture})` : "Not created" },
    {
      label: "Execution role",
      value: fn ? `${fn.roleName}${roleAccess(role) === "least-privilege" ? " (GetItem, PutItem, UpdateItem, DeleteItem and Scan on Products only)" : ""}` : "Not created",
    },
    { label: "REST API", value: api ? `${api.name} (${api.id}, ${endpointLabel(api.endpointType)})` : "Not created" },
    { label: "Stage", value: api && stage ? `${stage.name}: ${invokeUrl(api, stage.name)}` : "Not deployed" },
    {
      label: "Routes",
      value: deployment
        ? `${countMethods(deployment.resources)} methods: ${deployment.resources
            .flatMap((resource) => resource.methods.map((method) => `${method.httpMethod} ${resource.path}`))
            .join(", ")}`
        : "Not deployed",
    },
  ];
}
