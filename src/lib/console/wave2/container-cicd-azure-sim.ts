import { dyn } from "../../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Azure Container Registry, Azure
 * Container Apps and a GitHub Actions workflow (simulated) that Lab 10 (Azure)
 * uses: a registry with the admin user off, a container app that pulls its
 * image with a managed identity, continuous deployment that writes a workflow
 * file, a test job that gates the deploy, and new revisions from each run.
 *
 * Every action returns a new state or an error worded like the portal's (or
 * like GitHub's, for the workflow). Nothing here reads the clock or uses
 * randomness: callers pass `now`, and IDs, SHAs and suffixes come from names
 * and counters.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const SUBSCRIPTION = "Sandbox subscription";
export const SUBSCRIPTION_ID = "6f1c2a7e-48b3-4d95-a0e6-2c9b71d3f584";
export const TENANT_ID = "0d9e4c51-7a2b-4f36-8c1e-95b3a6d27f40";
export const RESOURCE_GROUP = "rg-container-cicd";
export const REGION_LABEL = "East US";
export const REGIONS = [
  { value: "eastus", label: "(US) East US", short: "East US" },
  { value: "eastus2", label: "(US) East US 2", short: "East US 2" },
  { value: "westus2", label: "(US) West US 2", short: "West US 2" },
  { value: "westeurope", label: "(Europe) West Europe", short: "West Europe" },
  { value: "southeastasia", label: "(Asia Pacific) Southeast Asia", short: "Southeast Asia" },
] as const;
export type Region = (typeof REGIONS)[number]["value"];
export const regionLabel = (region: Region) => REGIONS.find((item) => item.value === region)?.short ?? region;

/** The simulated GitHub side of the lab. */
export const GITHUB_ACCOUNT = "booking-dev";
export const GITHUB_ORG = "booking-team";
export const GITHUB_REPO = "booking-web";
export const GITHUB_BRANCHES = ["main", "develop"] as const;
export const REPO_FILES = [".github/", "src/", "test/", ".dockerignore", "Dockerfile", "package-lock.json", "package.json", "README.md"];
/** The image the team pushed before the lab starts (simulated). */
export const SEED_IMAGE = "booking-web";
export const SEED_TAG = "1.0.0";
/** booking-web listens on this port; the quickstart image listens on 80. */
export const APP_PORT = 8080;
export const QUICKSTART_IMAGE = "mcr.microsoft.com/k8se/quickstart:latest";
export const TEST_COUNT = 12;
/** Registry names already taken elsewhere in Azure (registry names are global). */
export const TAKEN_REGISTRY_NAMES = ["crbooking", "bookingweb", "registry", "myregistry", "containerregistry"];

/* ---------------------------------------------------------------------- */
/* Deterministic IDs                                                      */
/* ---------------------------------------------------------------------- */

/** FNV-1a based hex string, so IDs, SHAs and suffixes are stable for a seed. */
export function hexFrom(seed: string, length: number): string {
  let out = "";
  let round = 0;
  let hash = 2166136261;
  while (out.length < length) {
    for (const char of `${seed}#${round}`) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    out += hash.toString(16).padStart(8, "0");
    round += 1;
  }
  return out.slice(0, length);
}

export function guidFrom(seed: string): string {
  const h = hexFrom(seed, 32);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const DOMAIN_WORDS = ["happyriver", "calmforest", "brightsky", "quietmeadow", "bluestone", "greenhill", "goldenfield", "swiftwater"];

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

export type Sku = "Basic" | "Standard" | "Premium";
export const SKUS: Array<{ value: Sku; label: string; detail: string }> = [
  { value: "Basic", label: "Basic", detail: "10 GiB included storage. For learning and small projects." },
  { value: "Standard", label: "Standard", detail: "100 GiB included storage and more throughput. For most production apps." },
  { value: "Premium", label: "Premium", detail: "500 GiB, geo-replication, private endpoints and availability zones." },
];

export interface Tag {
  name: string;
  value: string;
}

export interface ImageTag {
  tag: string;
  digest: string;
  pushedAt: string;
  /** Who pushed it: the team before the lab, or a workflow run. */
  pushedBy: string;
}

export interface Repository {
  name: string;
  tags: ImageTag[];
}

export interface Registry {
  name: string;
  loginServer: string;
  resourceGroup: string;
  location: Region;
  sku: Sku;
  adminUserEnabled: boolean;
  availabilityZones: boolean;
  tags: Tag[];
  createdAt: string;
  repositories: Repository[];
}

export type EnvironmentType = "workload-profiles" | "consumption";
export const environmentTypeLabel = (type: EnvironmentType) => (type === "consumption" ? "Consumption only" : "Workload profiles");

export interface ContainerAppsEnvironment {
  name: string;
  type: EnvironmentType;
  location: Region;
  defaultDomain: string;
  createdAt: string;
}

export type RegistryAuth = "identity" | "admin";
export type IngressTraffic = "anywhere" | "environment";

export interface Ingress {
  enabled: boolean;
  traffic: IngressTraffic;
  targetPort: number;
  insecure: boolean;
}

export interface Scale {
  min: number;
  max: number;
}

export interface ContainerSpec {
  name: string;
  image: string;
  /** Login server of the registry the image comes from, or null for public images. */
  registryServer: string | null;
  auth: RegistryAuth | null;
  cpu: string;
  memory: string;
}

export interface Revision {
  name: string;
  image: string;
  createdAt: string;
  active: boolean;
  traffic: number;
  scale: Scale;
  createdBy: string;
  /** True when the image came from a commit whose tests failed. */
  failingTests: boolean;
}

export type CdAuth = "identity" | "sp";

export interface ContinuousDeployment {
  org: string;
  repo: string;
  branch: string;
  registry: string;
  image: string;
  dockerfile: string;
  auth: CdAuth;
  /** The user-assigned identity or service principal the workflow signs in as. */
  principalName: string;
  workflowPath: string;
  secrets: string[];
  connectedAt: string;
}

export interface ContainerApp {
  name: string;
  resourceGroup: string;
  location: Region;
  environment: string;
  quickstart: boolean;
  container: ContainerSpec;
  ingress: Ingress;
  scale: Scale;
  principalId: string;
  revisions: Revision[];
  cd: ContinuousDeployment | null;
  tags: Tag[];
  createdAt: string;
}

export interface Commit {
  sha: string;
  message: string;
  branch: string;
  testsPass: boolean;
  time: string;
}

export interface WorkflowFile {
  path: string;
  text: string;
}

export type RunStatus = "success" | "failure" | "skipped";

export interface StepRun {
  name: string;
  status: RunStatus;
  log: string[];
}

export interface JobRun {
  name: string;
  needs: string[];
  status: RunStatus;
  seconds: number;
  steps: StepRun[];
}

export interface WorkflowRun {
  number: number;
  title: string;
  sha: string;
  branch: string;
  event: "push";
  status: "success" | "failure";
  createdAt: string;
  jobs: JobRun[];
  /** A test step failed in this run. */
  testsFailed: boolean;
  /** The revision this run created, if its deploy step ran. */
  deployedRevision: string | null;
  deployedImage: string | null;
}

export interface ActivityEntry {
  operation: string;
  resource: string;
  time: string;
}

export interface CicdState {
  registries: Registry[];
  environments: ContainerAppsEnvironment[];
  apps: ContainerApp[];
  githubAccount: string | null;
  testsPass: boolean;
  commits: Commit[];
  workflow: WorkflowFile | null;
  runs: WorkflowRun[];
  activity: ActivityEntry[];
  counter: number;
}

export type SimResult = { ok: true; state: CicdState } | { ok: false; error: string };

const fail = (error: string): SimResult => ({ ok: false, error });

export function createInitialCicdState(): CicdState {
  return {
    registries: [],
    environments: [],
    apps: [],
    githubAccount: null,
    testsPass: true,
    commits: [{ sha: hexFrom("initial-commit", 40), message: "Add booking web app and Dockerfile", branch: "main", testsPass: true, time: "2025-03-10T09:00:00.000Z" }],
    workflow: null,
    runs: [],
    activity: [],
    counter: 0,
  };
}

/* ---------------------------------------------------------------------- */
/* Lookups                                                                */
/* ---------------------------------------------------------------------- */

export const findRegistry = (state: CicdState, name: string) => state.registries.find((item) => item.name.toLowerCase() === name.toLowerCase());
export const findRegistryByServer = (state: CicdState, server: string | null) =>
  server ? state.registries.find((item) => item.loginServer === server) : undefined;
export const findEnvironment = (state: CicdState, name: string) => state.environments.find((item) => item.name === name);
export const findApp = (state: CicdState, name: string) => state.apps.find((item) => item.name === name);
export const findRun = (state: CicdState, number: number) => state.runs.find((item) => item.number === number);
export const shortSha = (sha: string) => sha.slice(0, 7);
export const appUrl = (state: CicdState, app: ContainerApp) => {
  const env = findEnvironment(state, app.environment);
  return env ? `https://${app.name}.${env.defaultDomain}` : `https://${app.name}.azurecontainerapps.io`;
};
export const activeRevision = (app: ContainerApp) => app.revisions.find((rev) => rev.active && rev.traffic === 100) ?? app.revisions.find((rev) => rev.active);
export const imageTag = (image: string) => image.slice(image.lastIndexOf(":") + 1);
/** Commit SHA tags are shown short, like GitHub does. */
export const displayTag = (tag: string) => (/^[0-9a-f]{40}$/.test(tag) ? shortSha(tag) : tag);
export const imageRepository = (image: string) => {
  const withoutTag = image.slice(0, image.lastIndexOf(":"));
  return withoutTag.slice(withoutTag.indexOf("/") + 1);
};
export const workflowPathFor = (app: string) => `.github/workflows/${app}-AutoDeployTrigger.yml`;
export const secretPrefix = (app: string) => app.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
export const federatedSubject = (cd: Pick<ContinuousDeployment, "org" | "repo" | "branch">) => `repo:${cd.org}/${cd.repo}:ref:refs/heads/${cd.branch}`;
export const cpuLabel = (cpu: string, memory: string) => `${cpu} CPU cores, ${memory} memory`;

/** The port the image's web server listens on. */
export function imagePort(image: string): number {
  return image === QUICKSTART_IMAGE ? 80 : APP_PORT;
}

export interface RevisionHealth {
  status: "Running" | "Failed" | "Deactivated";
  replicas: number;
  message: string | null;
}

export function revisionHealth(app: ContainerApp, revision: Revision): RevisionHealth {
  if (!revision.active) {
    return { status: "Deactivated", replicas: 0, message: null };
  }
  const port = imagePort(revision.image);
  if (app.ingress.enabled && app.ingress.targetPort !== port) {
    return {
      status: "Failed",
      replicas: 0,
      message: `The TargetPort ${app.ingress.targetPort} does not match the listening port ${port}. The startup probe can't reach the container, so the replicas never become ready.`,
    };
  }
  return { status: "Running", replicas: revision.scale.min, message: null };
}

/** The role assignments on a registry, derived from the apps and workflows that use it. */
export function registryRoleAssignments(state: CicdState, registry: Registry): Array<{ role: string; principal: string; type: string }> {
  const rows: Array<{ role: string; principal: string; type: string }> = [];
  for (const app of state.apps) {
    if (app.container.registryServer === registry.loginServer && app.container.auth === "identity") {
      rows.push({ role: "AcrPull", principal: app.name, type: "Container app (system-assigned identity)" });
    }
    if (app.cd && app.cd.registry === registry.name) {
      rows.push({ role: "AcrPush", principal: app.cd.principalName, type: app.cd.auth === "identity" ? "User-assigned managed identity" : "Service principal" });
    }
  }
  return rows;
}

function log(state: CicdState, operation: string, resource: string, time: string): ActivityEntry[] {
  return [...state.activity, { operation, resource, time }];
}

const digestFor = (seed: string) => `sha256:${hexFrom(seed, 64)}`;

/* ---------------------------------------------------------------------- */
/* Container registry                                                     */
/* ---------------------------------------------------------------------- */

export interface CreateRegistryInput {
  resourceGroup: string;
  name: string;
  location: Region;
  sku: Sku;
  availabilityZones: boolean;
  tags: Tag[];
}

export const defaultCreateRegistryInput = (): CreateRegistryInput => ({
  resourceGroup: "",
  name: "",
  location: "eastus",
  sku: "Standard",
  availabilityZones: false,
  tags: [],
});

export function validateRegistryName(state: CicdState, raw: string): string | null {
  const name = raw.trim();
  if (!name) {
    return "The value must not be empty.";
  }
  if (!/^[a-zA-Z0-9]+$/.test(name) || name.length < 5 || name.length > 50) {
    return "Resource names may contain alpha numeric characters only and must be between 5 and 50 characters.";
  }
  if (TAKEN_REGISTRY_NAMES.includes(name.toLowerCase()) || findRegistry(state, name)) {
    return `The registry ${name} is already in use. Registry names are global, because each becomes ${name.toLowerCase()}.azurecr.io. Try adding something of your own, like crbookingweb plus your initials.`;
  }
  return null;
}

export function validateCreateRegistry(state: CicdState, input: CreateRegistryInput): { resourceGroup: string | null; name: string | null } {
  return {
    resourceGroup: input.resourceGroup ? null : "The value must not be empty.",
    name: validateRegistryName(state, input.name),
  };
}

export function createRegistry(state: CicdState, input: CreateRegistryInput, now: string): SimResult {
  const errors = validateCreateRegistry(state, input);
  if (errors.resourceGroup) {
    return fail(`Resource group: ${errors.resourceGroup}`);
  }
  if (errors.name) {
    return fail(errors.name);
  }
  const name = input.name.trim();
  const loginServer = `${name.toLowerCase()}.azurecr.io`;
  const registry: Registry = {
    name,
    loginServer,
    resourceGroup: input.resourceGroup,
    location: input.location,
    sku: input.sku,
    adminUserEnabled: false,
    availabilityZones: input.sku === "Premium" && input.availabilityZones,
    tags: input.tags.filter((tag) => tag.name.trim()),
    createdAt: now,
    repositories: [{ name: SEED_IMAGE, tags: [{ tag: SEED_TAG, digest: digestFor(`${loginServer}/${SEED_IMAGE}:${SEED_TAG}`), pushedAt: now, pushedBy: "Team member (simulated)" }] }],
  };
  return {
    ok: true,
    state: {
      ...state,
      registries: [...state.registries, registry],
      activity: [...log(state, "Create or Update Container Registry", name, now), { operation: `Push image ${SEED_IMAGE}:${SEED_TAG} (simulated)`, resource: name, time: now }],
    },
  };
}

export function setAdminUser(state: CicdState, registryName: string, enabled: boolean, now: string): SimResult {
  const registry = findRegistry(state, registryName);
  if (!registry) {
    return fail(`Registry '${registryName}' was not found.`);
  }
  return {
    ok: true,
    state: {
      ...state,
      registries: state.registries.map((item) => (item === registry ? { ...item, adminUserEnabled: enabled } : item)),
      activity: log(state, enabled ? "Enable admin user" : "Disable admin user", registry.name, now),
    },
  };
}

export function adminCredentials(registry: Registry) {
  return {
    username: registry.name,
    password: `${hexFrom(`${registry.name}-pw1`, 20)}+ACR${hexFrom(`${registry.name}-pw1b`, 8).toUpperCase()}`,
    password2: `${hexFrom(`${registry.name}-pw2`, 20)}+ACR${hexFrom(`${registry.name}-pw2b`, 8).toUpperCase()}`,
  };
}

/* ---------------------------------------------------------------------- */
/* Container apps                                                         */
/* ---------------------------------------------------------------------- */

export const CPU_OPTIONS = [
  { cpu: "0.25", memory: "0.5Gi" },
  { cpu: "0.5", memory: "1Gi" },
  { cpu: "0.75", memory: "1.5Gi" },
  { cpu: "1", memory: "2Gi" },
];

export interface CreateAppInput {
  resourceGroup: string;
  name: string;
  region: Region;
  environment: string;
  /** Set when the environment is created with the app. */
  newEnvironment: { name: string; type: EnvironmentType } | null;
  useQuickstart: boolean;
  containerName: string;
  registry: string;
  image: string;
  tag: string;
  auth: RegistryAuth;
  cpu: string;
  ingressEnabled: boolean;
  ingressTraffic: IngressTraffic;
  targetPort: string;
  insecure: boolean;
  tags: Tag[];
}

export const defaultCreateAppInput = (): CreateAppInput => ({
  resourceGroup: "",
  name: "",
  region: "eastus",
  environment: "",
  newEnvironment: null,
  useQuickstart: true,
  containerName: "",
  registry: "",
  image: "",
  tag: "",
  auth: "identity",
  cpu: "0.5",
  ingressEnabled: true,
  ingressTraffic: "environment",
  targetPort: "80",
  insecure: false,
  tags: [],
});

const APP_NAME_RULE =
  "A name must consist of lower case alphanumeric characters or '-', start with an alphabetic character, and end with an alphanumeric character and cannot have '--'. The length must not be more than 32 characters.";

export function validateAppName(state: CicdState, raw: string): string | null {
  const name = raw.trim();
  if (!name) {
    return "The value must not be empty.";
  }
  if (name.length < 2 || name.length > 32 || !/^[a-z][a-z0-9-]*[a-z0-9]$/.test(name) || name.includes("--")) {
    return APP_NAME_RULE;
  }
  if (findApp(state, name)) {
    return `A container app named '${name}' already exists in ${RESOURCE_GROUP}.`;
  }
  return null;
}

export function validateEnvironmentName(state: CicdState, raw: string): string | null {
  const name = raw.trim();
  if (!name) {
    return "The value must not be empty.";
  }
  if (name.length < 2 || name.length > 60 || !/^[a-z][a-z0-9-]*[a-z0-9]$/.test(name) || name.includes("--")) {
    return "The name must be 2 to 60 lower case letters, numbers or '-', start with a letter, end with a letter or number, and can't contain '--'.";
  }
  if (findEnvironment(state, name)) {
    return `An environment named '${name}' already exists.`;
  }
  return null;
}

export interface CreateAppErrors {
  resourceGroup: string | null;
  name: string | null;
  environment: string | null;
  registry: string | null;
  image: string | null;
  tag: string | null;
  auth: string | null;
  targetPort: string | null;
}

export function validateCreateApp(state: CicdState, input: CreateAppInput): CreateAppErrors {
  const registry = input.useQuickstart ? undefined : findRegistry(state, input.registry);
  const repo = registry?.repositories.find((item) => item.name === input.image);
  let auth: string | null = null;
  if (!input.useQuickstart && registry && input.auth === "admin" && !registry.adminUserEnabled) {
    auth = `Admin credentials aren't available: the admin user is disabled on ${registry.name}. Choose Managed identity, so the app pulls with its own identity and the AcrPull role, with no password to store.`;
  }
  const port = Number(input.targetPort.trim());
  return {
    resourceGroup: input.resourceGroup ? null : "The value must not be empty.",
    name: validateAppName(state, input.name),
    environment: input.environment || input.newEnvironment ? null : "Select or create a Container Apps environment.",
    registry: input.useQuickstart || registry ? null : state.registries.length === 0 ? "No registries found. Create a container registry first." : "Select a registry.",
    image: input.useQuickstart || !registry || repo ? null : "Select an image.",
    tag: input.useQuickstart || !repo || repo.tags.some((item) => item.tag === input.tag) ? null : "Select an image tag.",
    auth,
    targetPort:
      !input.ingressEnabled || (input.targetPort.trim() && Number.isInteger(port) && port >= 1 && port <= 65535)
        ? null
        : "Target port must be a whole number from 1 to 65535.",
  };
}

export const createAppValid = (errors: CreateAppErrors) => Object.values(errors).every((error) => !error);

function newRevisionName(app: string, counter: number) {
  return `${app}--${hexFrom(`${app}-revision-${counter}`, 7)}`;
}

export function createContainerApp(state: CicdState, input: CreateAppInput, now: string): SimResult {
  const errors = validateCreateApp(state, input);
  const first = Object.values(errors).find(Boolean);
  if (first) {
    return fail(first);
  }
  const name = input.name.trim();
  let environments = state.environments;
  let envName = input.environment;
  const activity = [...state.activity];
  if (input.newEnvironment) {
    const envError = validateEnvironmentName(state, input.newEnvironment.name);
    if (envError) {
      return fail(`Container Apps environment: ${envError}`);
    }
    envName = input.newEnvironment.name.trim();
    const word = DOMAIN_WORDS[parseInt(hexFrom(envName, 2), 16) % DOMAIN_WORDS.length];
    environments = [
      ...environments,
      { name: envName, type: input.newEnvironment.type, location: input.region, defaultDomain: `${word}-${hexFrom(envName, 8)}.${input.region}.azurecontainerapps.io`, createdAt: now },
    ];
    activity.push({ operation: "Create or Update Managed Environment", resource: envName, time: now });
  } else if (!findEnvironment(state, envName)) {
    return fail(`Container Apps environment '${envName}' was not found.`);
  }
  const registry = input.useQuickstart ? undefined : findRegistry(state, input.registry);
  const image = registry ? `${registry.loginServer}/${input.image}:${input.tag}` : QUICKSTART_IMAGE;
  const size = CPU_OPTIONS.find((item) => item.cpu === input.cpu) ?? CPU_OPTIONS[1];
  const scale: Scale = { min: 0, max: 10 };
  const counter = state.counter + 1;
  const app: ContainerApp = {
    name,
    resourceGroup: input.resourceGroup,
    location: input.region,
    environment: envName,
    quickstart: input.useQuickstart,
    container: {
      name: input.containerName.trim() || name,
      image,
      registryServer: registry?.loginServer ?? null,
      auth: registry ? input.auth : null,
      cpu: size.cpu,
      memory: size.memory,
    },
    ingress: { enabled: input.ingressEnabled, traffic: input.ingressTraffic, targetPort: input.ingressEnabled ? Number(input.targetPort.trim()) : APP_PORT, insecure: input.insecure },
    scale,
    principalId: guidFrom(`${name}-system-identity`),
    revisions: [{ name: newRevisionName(name, counter), image, createdAt: now, active: true, traffic: 100, scale, createdBy: "Created with the app", failingTests: false }],
    cd: null,
    tags: input.tags.filter((tag) => tag.name.trim()),
    createdAt: now,
  };
  activity.push({ operation: "Create or Update Container App", resource: name, time: now });
  if (registry && input.auth === "identity") {
    activity.push({ operation: `Create role assignment: AcrPull for ${name}`, resource: registry.name, time: now });
  }
  return { ok: true, state: { ...state, environments, apps: [...state.apps, app], activity, counter } };
}

function updateApp(state: CicdState, name: string, change: (app: ContainerApp) => ContainerApp): CicdState {
  return { ...state, apps: state.apps.map((app) => (app.name === name ? change(app) : app)) };
}

export function updateIngress(state: CicdState, appName: string, input: { enabled: boolean; traffic: IngressTraffic; targetPort: string; insecure: boolean }, now: string): SimResult {
  const app = findApp(state, appName);
  if (!app) {
    return fail(`Container app '${appName}' was not found.`);
  }
  const port = Number(input.targetPort.trim());
  if (input.enabled && !(input.targetPort.trim() && Number.isInteger(port) && port >= 1 && port <= 65535)) {
    return fail("Target port must be a whole number from 1 to 65535.");
  }
  const next = updateApp(state, appName, (item) => ({
    ...item,
    ingress: { enabled: input.enabled, traffic: input.traffic, targetPort: input.enabled ? port : item.ingress.targetPort, insecure: input.insecure },
  }));
  return { ok: true, state: { ...next, activity: log(state, "Update ingress", appName, now) } };
}

export function validateScale(input: { min: string; max: string }): string | null {
  const min = Number(input.min.trim());
  const max = Number(input.max.trim());
  if (!input.min.trim() || !Number.isInteger(min) || min < 0 || min > 300) {
    return "Min replicas must be a whole number from 0 to 300.";
  }
  if (!input.max.trim() || !Number.isInteger(max) || max < 1 || max > 300) {
    return "Max replicas must be a whole number from 1 to 300.";
  }
  if (min > max) {
    return `Min replicas (${min}) can't be more than max replicas (${max}).`;
  }
  return null;
}

/** Scale is a revision-scope setting, so saving it creates a new revision. */
export function updateScale(state: CicdState, appName: string, input: { min: string; max: string }, now: string): SimResult {
  const app = findApp(state, appName);
  if (!app) {
    return fail(`Container app '${appName}' was not found.`);
  }
  const error = validateScale(input);
  if (error) {
    return fail(error);
  }
  const scale: Scale = { min: Number(input.min.trim()), max: Number(input.max.trim()) };
  const counter = state.counter + 1;
  const current = activeRevision(app);
  const revision: Revision = {
    name: newRevisionName(app.name, counter),
    image: app.container.image,
    createdAt: now,
    active: true,
    traffic: 100,
    scale,
    createdBy: "Scale settings changed",
    failingTests: current?.failingTests ?? false,
  };
  const next = updateApp(state, appName, (item) => ({
    ...item,
    scale,
    revisions: [...item.revisions.map((rev) => ({ ...rev, active: false, traffic: 0 })), revision],
  }));
  return { ok: true, state: { ...next, counter, activity: log(state, "Create or Update Container App", appName, now) } };
}

export function deleteContainerApp(state: CicdState, appName: string, now: string): SimResult {
  const app = findApp(state, appName);
  if (!app) {
    return fail(`Container app '${appName}' was not found.`);
  }
  return {
    ok: true,
    state: {
      ...state,
      apps: state.apps.filter((item) => item !== app),
      workflow: app.cd ? null : state.workflow,
      activity: log(state, "Delete Container App", appName, now),
    },
  };
}

/* ---------------------------------------------------------------------- */
/* Workflow file: a small YAML structure check                            */
/* ---------------------------------------------------------------------- */

export interface ParsedStep {
  name: string;
  text: string;
  checkout: boolean;
  setupNode: boolean;
  install: boolean;
  test: boolean;
  login: boolean;
  oidcLogin: boolean;
  build: boolean;
  deploy: boolean;
  dockerfile: string | null;
}

export interface ParsedJob {
  name: string;
  runsOn: string | null;
  needs: string[];
  steps: ParsedStep[];
}

export interface ParsedWorkflow {
  name: string | null;
  branches: string[];
  idTokenWrite: boolean;
  jobs: ParsedJob[];
}

export type ParseResult = { ok: true; workflow: ParsedWorkflow } | { ok: false; error: string };

const indentOf = (line: string) => line.length - line.trimStart().length;
const stripComment = (line: string) => line.replace(/\s+#.*$/, "");
const isBlank = (line: string) => !line.trim() || line.trim().startsWith("#");
const unquote = (value: string) => value.trim().replace(/^['"]|['"]$/g, "");

function parseList(value: string): string[] {
  const inner = value.trim().replace(/^\[/, "").replace(/\]$/, "");
  return inner
    .split(",")
    .map(unquote)
    .filter(Boolean);
}

function parseStep(lines: string[]): ParsedStep {
  const text = lines.join("\n");
  const lower = text.toLowerCase();
  const nameMatch = text.match(/^\s*-?\s*name:\s*(.+)$/m);
  const usesMatch = text.match(/uses:\s*(\S+)/);
  const runMatch = text.match(/run:\s*(.*)$/m);
  const runLine = runMatch?.[1].trim() === "|" || runMatch?.[1].trim() === ">" ? lines.find((line) => !/run:|name:|uses:/.test(line))?.trim() : runMatch?.[1].trim();
  const dockerfile = text.match(/(?:-f|--file)\s+(\S+)/)?.[1] ?? null;
  const test = /npm (run )?test\b/.test(lower);
  const install = /npm (ci|install|i)\b/.test(lower);
  const deploy = lower.includes("container-apps-deploy-action") || lower.includes("az containerapp update");
  const build = !deploy && (lower.includes("docker build") || lower.includes("az acr build"));
  const login = lower.includes("azure/login");
  return {
    name: nameMatch ? unquote(stripComment(nameMatch[1])) : usesMatch ? `Run ${usesMatch[1]}` : `Run ${runLine ?? "step"}`,
    text,
    checkout: lower.includes("actions/checkout"),
    setupNode: lower.includes("actions/setup-node"),
    install,
    test,
    login,
    oidcLogin: login && lower.includes("client-id"),
    build,
    deploy,
    dockerfile,
  };
}

/**
 * Checks the structure GitHub Actions needs: an `on:` trigger, a `jobs:` map,
 * each job with `runs-on:` and `steps:` (a list of `- ` items), and `needs:`
 * that point at real jobs without a cycle. It reads the indentation like YAML
 * does, so a setting at the wrong level gives a clear message.
 */
export function parseWorkflow(text: string): ParseResult {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    if (/^\s*\t/.test(lines[index])) {
      return { ok: false, error: `Line ${index + 1}: YAML doesn't allow tab characters for indentation. Use spaces.` };
    }
  }
  const topLevel: Array<{ key: string; line: number }> = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (isBlank(line) || indentOf(line) > 0) {
      continue;
    }
    const match = stripComment(line).match(/^(["']?[\w-]+["']?):(\s.*)?$/);
    if (!match) {
      return { ok: false, error: `Line ${index + 1}: '${line.trim()}' isn't a key. Lines at the left edge must look like name:, on: or jobs:.` };
    }
    topLevel.push({ key: unquote(match[1]), line: index });
  }
  const keys = topLevel.map((item) => item.key);
  if (!keys.includes("on")) {
    return { ok: false, error: "The workflow has no on: section, so GitHub doesn't know when to run it. Keep the on: push: branches: [ main ] trigger." };
  }
  const jobsEntry = topLevel.find((item) => item.key === "jobs");
  if (!jobsEntry) {
    return { ok: false, error: "The workflow has no jobs: section. Every workflow needs at least one job." };
  }
  const name = topLevel.find((item) => item.key === "name");
  const workflowName = name ? unquote(stripComment(lines[name.line]).replace(/^name:/, "")) || null : null;

  // Trigger branches, from on: push: branches:
  const onEntry = topLevel.find((item) => item.key === "on")!;
  const onEnd = topLevel.find((item) => item.line > onEntry.line)?.line ?? lines.length;
  const branches: string[] = [];
  for (let index = onEntry.line + 1; index < onEnd; index += 1) {
    const line = stripComment(lines[index]);
    const match = line.match(/^\s*branches:\s*(.*)$/);
    if (!match) {
      continue;
    }
    if (match[1].trim()) {
      branches.push(...parseList(match[1]));
    }
    const base = indentOf(line);
    for (let next = index + 1; next < onEnd; next += 1) {
      const item = stripComment(lines[next]);
      if (isBlank(item)) {
        continue;
      }
      if (indentOf(item) <= base) {
        break;
      }
      const trimmed = item.trim();
      branches.push(...(trimmed.startsWith("-") ? [unquote(trimmed.slice(1))] : parseList(trimmed)));
    }
  }

  // Jobs
  const jobsEnd = topLevel.find((item) => item.line > jobsEntry.line)?.line ?? lines.length;
  const body: number[] = [];
  for (let index = jobsEntry.line + 1; index < jobsEnd; index += 1) {
    if (!isBlank(lines[index])) {
      body.push(index);
    }
  }
  if (body.length === 0) {
    return { ok: false, error: "jobs: is empty. Add at least one job, like build-and-deploy:." };
  }
  const jobIndent = indentOf(lines[body[0]]);
  const jobStarts: Array<{ name: string; line: number }> = [];
  for (const index of body) {
    const line = stripComment(lines[index]);
    const indent = indentOf(line);
    if (indent < jobIndent) {
      return { ok: false, error: `Line ${index + 1}: the indentation doesn't line up with the other jobs. Each job name starts ${jobIndent} spaces in.` };
    }
    if (indent > jobIndent) {
      continue;
    }
    const trimmed = line.trim();
    const jobMatch = trimmed.match(/^([A-Za-z_][A-Za-z0-9_-]*):$/);
    if (!jobMatch) {
      const keyMatch = trimmed.match(/^([A-Za-z_][\w-]*):\s*(.+)$/);
      return {
        ok: false,
        error: keyMatch
          ? `Line ${index + 1}: '${trimmed}' is at the job level, so YAML reads it as a job named '${keyMatch[1]}'. Indent it under a job (at the same indentation as runs-on:).`
          : `Line ${index + 1}: '${trimmed}' isn't a valid job. A job is a name ending in a colon, like test:, with its settings indented under it.`,
      };
    }
    if (jobStarts.some((item) => item.name === jobMatch[1])) {
      return { ok: false, error: `Line ${index + 1}: the job '${jobMatch[1]}' is defined twice. Each job needs a unique name.` };
    }
    jobStarts.push({ name: jobMatch[1], line: index });
  }

  const jobs: ParsedJob[] = [];
  for (let jobIndex = 0; jobIndex < jobStarts.length; jobIndex += 1) {
    const start = jobStarts[jobIndex];
    const end = jobStarts[jobIndex + 1]?.line ?? jobsEnd;
    const jobLines = body.filter((index) => index > start.line && index < end);
    if (jobLines.length === 0) {
      return { ok: false, error: `Job '${start.name}' is empty. Add runs-on: and steps: under it.` };
    }
    const keyIndent = indentOf(lines[jobLines[0]]);
    const settings: Array<{ key: string; value: string; line: number; children: number[] }> = [];
    for (const index of jobLines) {
      const line = stripComment(lines[index]);
      const indent = indentOf(line);
      if (indent < keyIndent) {
        return { ok: false, error: `Line ${index + 1}: the indentation doesn't line up with the other settings of job '${start.name}'.` };
      }
      if (indent > keyIndent) {
        if (settings.length === 0) {
          return { ok: false, error: `Line ${index + 1}: unexpected indentation in job '${start.name}'.` };
        }
        settings[settings.length - 1].children.push(index);
        continue;
      }
      const trimmed = line.trim();
      const match = trimmed.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
      if (!match) {
        return {
          ok: false,
          error: trimmed.startsWith("-")
            ? `Line ${index + 1}: '${trimmed}' is a list item at the job level. Steps go under steps:, indented further.`
            : `Line ${index + 1}: '${trimmed}' isn't a key. Job settings look like runs-on: ubuntu-latest.`,
        };
      }
      settings.push({ key: match[1], value: match[2], line: index, children: [] });
    }
    const runsOn = settings.find((item) => item.key === "runs-on");
    if (!runsOn || !runsOn.value.trim()) {
      return { ok: false, error: `Job '${start.name}' has no runs-on. Every job needs a runner, for example runs-on: ubuntu-latest.` };
    }
    const needsSetting = settings.find((item) => item.key === "needs");
    let needs: string[] = [];
    if (needsSetting) {
      needs = needsSetting.value.trim()
        ? parseList(needsSetting.value)
        : needsSetting.children.map((index) => lines[index].trim()).filter((item) => item.startsWith("-")).map((item) => unquote(item.slice(1)));
      if (needs.length === 0) {
        return { ok: false, error: `Line ${needsSetting.line + 1}: needs: is empty. Name the job this one waits for, like needs: test.` };
      }
    }
    const stepsSetting = settings.find((item) => item.key === "steps");
    if (!stepsSetting || stepsSetting.children.length === 0) {
      return { ok: false, error: `Job '${start.name}' has no steps. Add steps: with at least one - uses: or - run: item.` };
    }
    const stepIndent = indentOf(lines[stepsSetting.children[0]]);
    const stepGroups: string[][] = [];
    for (const index of stepsSetting.children) {
      const line = stripComment(lines[index]);
      const indent = indentOf(line);
      if (indent < stepIndent) {
        return { ok: false, error: `Line ${index + 1}: the indentation doesn't line up with the other steps of job '${start.name}'.` };
      }
      if (indent === stepIndent) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("-")) {
          return {
            ok: false,
            error: `Line ${index + 1}: '${trimmed}' is inside steps:, where every item must start with "- ". If this is a job setting like needs:, move it up to the same indentation as runs-on:.`,
          };
        }
        stepGroups.push([lines[index]]);
      } else {
        stepGroups[stepGroups.length - 1].push(lines[index]);
      }
    }
    jobs.push({ name: start.name, runsOn: runsOn.value.trim(), needs, steps: stepGroups.map(parseStep) });
  }

  for (const job of jobs) {
    for (const need of job.needs) {
      if (need === job.name) {
        return { ok: false, error: `The workflow is not valid. Job '${job.name}' can't depend on itself.` };
      }
      if (!jobs.some((item) => item.name === need)) {
        return { ok: false, error: `The workflow is not valid. Job '${job.name}' depends on unknown job '${need}'.` };
      }
    }
  }
  if (orderJobs(jobs) === null) {
    return { ok: false, error: "The workflow is not valid. The needs: of your jobs form a cycle, so no job could ever start." };
  }
  return { ok: true, workflow: { name: workflowName, branches, idTokenWrite: /id-token:\s*write/.test(text), jobs } };
}

/** Jobs in an order that respects needs:, or null for a cycle. */
function orderJobs(jobs: ParsedJob[]): ParsedJob[] | null {
  const done: ParsedJob[] = [];
  const left = [...jobs];
  while (left.length > 0) {
    const ready = left.findIndex((job) => job.needs.every((need) => done.some((item) => item.name === need)));
    if (ready === -1) {
      return null;
    }
    done.push(left.splice(ready, 1)[0]);
  }
  return done;
}

export function workflowYaml(appName: string, cd: Pick<ContinuousDeployment, "branch" | "dockerfile" | "auth" | "image">, loginServer: string, registryName: string): string {
  const prefix = secretPrefix(appName);
  const image = `${loginServer}/${cd.image}:\${{ github.sha }}`;
  const login =
    cd.auth === "identity"
      ? [
          "      - name: Azure Login",
          "        uses: azure/login@v2",
          "        with:",
          `          client-id: \${{ secrets.${prefix}_AZURE_CLIENT_ID }}`,
          `          tenant-id: \${{ secrets.${prefix}_AZURE_TENANT_ID }}`,
          `          subscription-id: \${{ secrets.${prefix}_AZURE_SUBSCRIPTION_ID }}`,
        ]
      : ["      - name: Azure Login", "        uses: azure/login@v2", "        with:", `          creds: \${{ secrets.${prefix}_AZURE_CREDENTIALS }}`];
  const permissions =
    cd.auth === "identity"
      ? [
          "    permissions:",
          "      id-token: write # Required to request the OpenID Connect (OIDC) token",
          "      contents: read # Required to check out the repository",
          "",
        ]
      : [];
  return [
    `name: Trigger auto deployment for ${appName}`,
    "",
    "# When this action will be executed",
    "on:",
    "  # Automatically trigger it when changes are pushed to the branch",
    "  push:",
    "    branches:",
    `      [ ${cd.branch} ]`,
    "",
    "  # Allow manual trigger",
    "  workflow_dispatch:",
    "",
    "jobs:",
    "  build-and-deploy:",
    "    runs-on: ubuntu-latest",
    ...permissions,
    "    steps:",
    "      - name: Checkout to the branch",
    "        uses: actions/checkout@v4",
    "",
    ...login,
    "",
    "      - name: Build and push container image to registry",
    "        run: |",
    `          az acr login --name ${registryName}`,
    `          docker build -f ${cd.dockerfile} -t ${image} .`,
    `          docker push ${image}`,
    "",
    "      - name: Deploy to container app",
    "        uses: azure/container-apps-deploy-action@v2",
    "        with:",
    `          containerAppName: ${appName}`,
    `          resourceGroup: ${RESOURCE_GROUP}`,
    `          imageToDeploy: ${image}`,
    "",
  ].join("\n");
}

/** What the lab asks the learner to add, shown as a live checklist next to the editor. */
export interface GateCheck {
  label: string;
  ok: boolean;
}

export function deployJobOf(workflow: ParsedWorkflow): ParsedJob | undefined {
  return workflow.jobs.find((job) => job.steps.some((step) => step.deploy));
}

export function gateChecks(text: string): { parse: ParseResult; checks: GateCheck[] } {
  const parse = parseWorkflow(text);
  const workflow = parse.ok ? parse.workflow : null;
  const test = workflow?.jobs.find((job) => job.name === "test");
  const deploy = workflow ? deployJobOf(workflow) : undefined;
  return {
    parse,
    checks: [
      { label: "The workflow structure is valid", ok: Boolean(workflow) },
      { label: "A job named test with runs-on:", ok: Boolean(test?.runsOn) },
      { label: "test checks out the code (actions/checkout)", ok: Boolean(test?.steps.some((step) => step.checkout)) },
      { label: "test installs dependencies (npm ci)", ok: Boolean(test?.steps.some((step) => step.install)) },
      { label: "test runs npm test", ok: Boolean(test?.steps.some((step) => step.test)) },
      { label: "build-and-deploy has needs: test", ok: Boolean(deploy && deploy.name !== "test" && deploy.needs.includes("test")) },
    ],
  };
}

/* ---------------------------------------------------------------------- */
/* Running the workflow                                                   */
/* ---------------------------------------------------------------------- */

const repoFileExists = (path: string) => REPO_FILES.includes(path.replace(/^\.\//, ""));

interface RunContext {
  state: CicdState;
  app: ContainerApp;
  commit: Commit;
  workflow: ParsedWorkflow;
  now: string;
  pushedImage: string | null;
  deployed: Revision | null;
  testsFailed: boolean;
}

function runJob(job: ParsedJob, ctx: RunContext): JobRun {
  const cd = ctx.app.cd!;
  const registry = findRegistry(ctx.state, cd.registry);
  const steps: StepRun[] = [{ name: "Set up job", status: "success", log: ["Current runner version: '2.321.0'", `Runner Image: ${job.runsOn}`, "Prepare workflow directory", "Complete job name: " + job.name] }];
  let checkedOut = false;
  let installed = false;
  let loggedIn = false;
  let failed = false;
  let seconds = 4;
  for (const step of job.steps) {
    if (failed) {
      steps.push({ name: step.name, status: "skipped", log: [] });
      continue;
    }
    const lines: string[] = [];
    let ok = true;
    const stop = (...messages: string[]) => {
      lines.push(...messages);
      ok = false;
    };
    if (step.checkout) {
      checkedOut = true;
      seconds += 2;
      lines.push(`Syncing repository: ${cd.org}/${cd.repo}`, `Fetching the repository`, `Checking out the ref refs/heads/${ctx.commit.branch}`, `HEAD is now at ${shortSha(ctx.commit.sha)} ${ctx.commit.message}`);
    }
    if (step.setupNode) {
      seconds += 3;
      lines.push("Attempting to download 20.x...", "Acquiring 20.18.1 - x64 from the cache", "Successfully set up Node.js 20.18.1");
    }
    if (ok && step.install) {
      seconds += 9;
      if (!checkedOut) {
        stop("npm ERR! code ENOENT", "npm ERR! syscall open", "npm ERR! path /home/runner/work/booking-web/booking-web/package.json", "npm ERR! enoent Could not read package.json: the job didn't check out the code.", "Error: Process completed with exit code 254.");
      } else {
        installed = true;
        lines.push("added 412 packages, and audited 413 packages in 9s", "found 0 vulnerabilities");
      }
    }
    if (ok && step.test) {
      seconds += 21;
      if (!checkedOut) {
        stop("npm ERR! enoent Could not read package.json: the job didn't check out the code.", "Error: Process completed with exit code 254.");
      } else if (!installed) {
        stop("> booking-web@1.4.0 test", "> jest", "", "sh: 1: jest: not found", "Each job starts on a fresh runner, so run npm ci before npm test.", "Error: Process completed with exit code 127.");
      } else if (!ctx.commit.testsPass) {
        ctx.testsFailed = true;
        stop(
          "> booking-web@1.4.0 test",
          "> jest",
          "",
          "PASS test/health.test.js",
          "PASS test/bookings.test.js",
          "FAIL test/date-picker.test.js",
          "  ● date picker › keeps the selected day in the booking's time zone",
          "",
          '    Expected: "2025-03-14"',
          '    Received: "2025-03-13"',
          "",
          `Tests:       1 failed, ${TEST_COUNT - 1} passed, ${TEST_COUNT} total`,
          "Error: Process completed with exit code 1.",
        );
      } else {
        lines.push("> booking-web@1.4.0 test", "> jest", "", "PASS test/health.test.js", "PASS test/bookings.test.js", "PASS test/date-picker.test.js", "", `Tests:       ${TEST_COUNT} passed, ${TEST_COUNT} total`);
      }
    }
    if (ok && step.login) {
      seconds += 3;
      if (step.oidcLogin && !ctx.workflow.idTokenWrite) {
        stop("Error: Please make sure to give write permissions to id-token in the workflow.", "Error: Login failed with Error: Unable to get ACTIONS_ID_TOKEN_REQUEST_URL env variable. Add permissions: id-token: write to the job.");
      } else {
        loggedIn = true;
        lines.push(
          ...(step.oidcLogin
            ? ["Running Azure CLI Login with OpenID Connect (federated credential).", `Federated token details: subject ${federatedSubject(cd)}`]
            : ["Running Azure CLI Login with a service principal secret."]),
          `Subscription is set successfully: ${SUBSCRIPTION_ID}`,
          "Login successful.",
        );
      }
    }
    if (ok && step.build) {
      seconds += 48;
      const dockerfile = step.dockerfile ?? "Dockerfile";
      if (!loggedIn) {
        stop("ERROR: Please run 'az login' to setup account.", "Error: Process completed with exit code 1.");
      } else if (!checkedOut || !repoFileExists(dockerfile)) {
        stop(
          `Login Succeeded`,
          `ERROR: failed to solve: failed to read dockerfile: open ${dockerfile.replace(/^\.\//, "")}: no such file or directory`,
          checkedOut ? `The repository has these files at the root: ${REPO_FILES.join(", ")}.` : "The job didn't check out the code.",
          "Error: Process completed with exit code 1.",
        );
      } else if (!registry) {
        stop(`ERROR: The resource with name '${cd.registry}' and type 'Microsoft.ContainerRegistry/registries' could not be found.`, "Error: Process completed with exit code 1.");
      } else {
        const image = `${registry.loginServer}/${cd.image}:${ctx.commit.sha}`;
        ctx.pushedImage = image;
        lines.push(
          "Login Succeeded",
          "#1 [internal] load build definition from Dockerfile",
          "#5 [2/5] WORKDIR /app",
          "#7 [4/5] RUN npm ci --omit=dev",
          `#10 naming to ${image} done`,
          `The push refers to repository [${registry.loginServer}/${cd.image}]`,
          `${ctx.commit.sha}: digest: ${digestFor(image).slice(0, 19)}... size: 1786`,
        );
      }
    }
    if (ok && step.deploy) {
      seconds += 35;
      if (!loggedIn) {
        stop("ERROR: Please run 'az login' to setup account.", "Error: Process completed with exit code 1.");
      } else if (!ctx.pushedImage) {
        stop(`MANIFEST_UNKNOWN: manifest tagged by "${ctx.commit.sha}" is not found. Build and push the image before deploying it.`, "Error: Process completed with exit code 1.");
      } else {
        const counter = ctx.state.counter + 1;
        const revision: Revision = {
          name: newRevisionName(ctx.app.name, counter),
          image: ctx.pushedImage,
          createdAt: ctx.now,
          active: true,
          traffic: 100,
          scale: ctx.app.scale,
          createdBy: "",
          failingTests: !ctx.commit.testsPass,
        };
        ctx.deployed = revision;
        ctx.state = { ...ctx.state, counter };
        lines.push(
          `Updating the container app ${ctx.app.name} in resource group ${RESOURCE_GROUP}...`,
          `Image: ${ctx.pushedImage}`,
          `Created revision ${revision.name} (single revision mode: it receives 100% of traffic).`,
          `Your container app ${ctx.app.name} has been updated. ${appUrl(ctx.state, ctx.app)}`,
        );
      }
    }
    if (ok && !step.checkout && !step.setupNode && !step.install && !step.test && !step.login && !step.build && !step.deploy) {
      seconds += 1;
      lines.push(step.text.trim().split("\n")[0].trim(), "Done.");
    }
    steps.push({ name: step.name, status: ok ? "success" : "failure", log: lines });
    if (!ok) {
      failed = true;
    }
  }
  steps.push({ name: "Complete job", status: "success", log: ["Cleaning up orphan processes"] });
  return { name: job.name, needs: job.needs, status: failed ? "failure" : "success", seconds, steps };
}

/** Runs the saved workflow for a commit, if the workflow listens to its branch. */
function triggerWorkflow(state: CicdState, commit: Commit, now: string): CicdState {
  const app = state.apps.find((item) => item.cd);
  if (!app || !state.workflow) {
    return state;
  }
  const parsed = parseWorkflow(state.workflow.text);
  if (!parsed.ok) {
    return state;
  }
  const branches = parsed.workflow.branches.length > 0 ? parsed.workflow.branches : [app.cd!.branch];
  if (!branches.includes(commit.branch)) {
    return state;
  }
  const ctx: RunContext = { state, app, commit, workflow: parsed.workflow, now, pushedImage: null, deployed: null, testsFailed: false };
  const jobs: JobRun[] = [];
  for (const job of orderJobs(parsed.workflow.jobs) ?? []) {
    const blocked = job.needs.some((need) => jobs.find((item) => item.name === need)?.status !== "success");
    if (blocked) {
      jobs.push({ name: job.name, needs: job.needs, status: "skipped", seconds: 0, steps: [] });
      continue;
    }
    jobs.push(runJob(job, ctx));
  }
  const number = state.runs.length + 1;
  let next = ctx.state;
  if (ctx.pushedImage) {
    const registry = findRegistry(next, app.cd!.registry)!;
    const tag: ImageTag = { tag: commit.sha, digest: digestFor(ctx.pushedImage), pushedAt: now, pushedBy: `Workflow run #${number}` };
    const repoName = app.cd!.image;
    const repositories = registry.repositories.some((repo) => repo.name === repoName)
      ? registry.repositories.map((repo) => (repo.name === repoName ? { ...repo, tags: [...repo.tags, tag] } : repo))
      : [...registry.repositories, { name: repoName, tags: [tag] }];
    next = { ...next, registries: next.registries.map((item) => (item === registry ? { ...item, repositories } : item)) };
  }
  if (ctx.deployed) {
    const revision = { ...ctx.deployed, createdBy: `Workflow run #${number}` };
    next = updateApp(next, app.name, (item) => ({
      ...item,
      container: { ...item.container, image: revision.image },
      revisions: [...item.revisions.map((rev) => ({ ...rev, active: false, traffic: 0 })), revision],
    }));
    next = { ...next, activity: log(next, `Create or Update Container App (workflow run #${number})`, app.name, now) };
  }
  const run: WorkflowRun = {
    number,
    title: commit.message,
    sha: commit.sha,
    branch: commit.branch,
    event: "push",
    status: jobs.some((job) => job.status === "failure") ? "failure" : "success",
    createdAt: now,
    jobs,
    testsFailed: ctx.testsFailed,
    deployedRevision: ctx.deployed?.name ?? null,
    deployedImage: ctx.deployed?.image ?? null,
  };
  return { ...next, runs: [...next.runs, run] };
}

function addCommit(state: CicdState, message: string, branch: string, testsPass: boolean, now: string): { state: CicdState; commit: Commit } {
  const commit: Commit = { sha: hexFrom(`${message}#${state.commits.length}#${branch}`, 40), message, branch, testsPass, time: now };
  return { state: { ...state, commits: [...state.commits, commit] }, commit };
}

/* ---------------------------------------------------------------------- */
/* Continuous deployment                                                  */
/* ---------------------------------------------------------------------- */

export function signInToGitHub(state: CicdState): CicdState {
  return { ...state, githubAccount: GITHUB_ACCOUNT };
}

export interface CdInput {
  org: string;
  repo: string;
  branch: string;
  registry: string;
  image: string;
  dockerfile: string;
  auth: CdAuth;
}

export const defaultCdInput = (state: CicdState): CdInput => ({
  org: "",
  repo: "",
  branch: "",
  registry: state.registries[0]?.name ?? "",
  image: GITHUB_REPO,
  dockerfile: "./Dockerfile",
  auth: "identity",
});

export interface CdErrors {
  github: string | null;
  org: string | null;
  repo: string | null;
  branch: string | null;
  registry: string | null;
  image: string | null;
  dockerfile: string | null;
}

export function validateCd(state: CicdState, input: CdInput): CdErrors {
  return {
    github: state.githubAccount ? null : "Sign in to GitHub (simulated) so Azure can add the workflow file and secrets to the repository.",
    org: input.org ? null : "Select an organization.",
    repo: input.repo ? null : "Select a repository.",
    branch: input.branch ? null : "Select a branch.",
    registry: findRegistry(state, input.registry) ? null : "Select a registry.",
    image: /^[a-z0-9]+([._/-][a-z0-9]+)*$/.test(input.image.trim()) ? null : "Image names use lower case letters, numbers, and . _ - / between them.",
    dockerfile: input.dockerfile.trim() ? null : "Enter the path of the Dockerfile in the repository.",
  };
}

export function connectContinuousDeployment(state: CicdState, appName: string, input: CdInput, now: string): SimResult {
  const app = findApp(state, appName);
  if (!app) {
    return fail(`Container app '${appName}' was not found.`);
  }
  if (app.cd) {
    return fail(`${appName} already has continuous deployment. Disconnect it first.`);
  }
  if (state.apps.some((item) => item.cd)) {
    return fail(`${GITHUB_ORG}/${GITHUB_REPO} already deploys to another container app.`);
  }
  const errors = validateCd(state, input);
  const first = Object.values(errors).find(Boolean);
  if (first) {
    return fail(first);
  }
  const registry = findRegistry(state, input.registry)!;
  const prefix = secretPrefix(appName);
  const cd: ContinuousDeployment = {
    org: input.org,
    repo: input.repo,
    branch: input.branch,
    registry: registry.name,
    image: input.image.trim(),
    dockerfile: input.dockerfile.trim(),
    auth: input.auth,
    principalName: input.auth === "identity" ? `id-${appName}` : `sp-${appName}-github`,
    workflowPath: workflowPathFor(appName),
    secrets: input.auth === "identity" ? [`${prefix}_AZURE_CLIENT_ID`, `${prefix}_AZURE_TENANT_ID`, `${prefix}_AZURE_SUBSCRIPTION_ID`] : [`${prefix}_AZURE_CREDENTIALS`],
    connectedAt: now,
  };
  let next = updateApp(state, appName, (item) => ({ ...item, cd }));
  next = {
    ...next,
    workflow: { path: cd.workflowPath, text: workflowYaml(appName, cd, registry.loginServer, registry.name) },
    activity: [
      ...log(state, "Create or Update Container App source control", appName, now),
      {
        operation: input.auth === "identity" ? `Create user-assigned identity ${cd.principalName} with a federated credential` : `Create service principal ${cd.principalName} with a client secret`,
        resource: RESOURCE_GROUP,
        time: now,
      },
      { operation: `Create role assignment: AcrPush for ${cd.principalName}`, resource: registry.name, time: now },
    ],
  };
  const pushed = addCommit(next, `Add the ${appName} auto-deploy workflow`, cd.branch, next.testsPass, now);
  return { ok: true, state: triggerWorkflow(pushed.state, pushed.commit, now) };
}

export function disconnectContinuousDeployment(state: CicdState, appName: string, now: string): SimResult {
  const app = findApp(state, appName);
  if (!app?.cd) {
    return fail(`${appName} doesn't have continuous deployment.`);
  }
  const next = updateApp(state, appName, (item) => ({ ...item, cd: null }));
  return { ok: true, state: { ...next, workflow: null, activity: log(state, "Delete Container App source control", appName, now) } };
}

export function commitWorkflow(state: CicdState, text: string, message: string, now: string): SimResult {
  const app = state.apps.find((item) => item.cd);
  if (!app || !state.workflow) {
    return fail("Set up continuous deployment first. It creates the workflow file.");
  }
  const parsed = parseWorkflow(text);
  if (!parsed.ok) {
    return fail(parsed.error);
  }
  const next = { ...state, workflow: { ...state.workflow, text } };
  const pushed = addCommit(next, message.trim() || `Update ${app.name}-AutoDeployTrigger.yml`, app.cd!.branch, state.testsPass, now);
  return { ok: true, state: triggerWorkflow(pushed.state, pushed.commit, now) };
}

export type CodeChange = "break" | "fix";
export const CODE_CHANGES: Array<{ value: CodeChange; message: string; label: string; detail: string }> = [
  {
    value: "break",
    message: "Add the booking date picker",
    label: "Add the booking date picker",
    detail: "Changes src/date-picker.js. It has a time zone bug, so one test in test/date-picker.test.js fails.",
  },
  {
    value: "fix",
    message: "Fix the date picker time zone bug",
    label: "Fix the date picker time zone bug",
    detail: `Changes src/date-picker.js so the selected day stays in the booking's time zone. All ${TEST_COUNT} tests pass.`,
  },
];

export function pushCommit(state: CicdState, change: CodeChange, now: string): SimResult {
  if (change === "fix" && state.testsPass) {
    return fail("There's nothing to fix: every test already passes. Push the date picker change first.");
  }
  const option = CODE_CHANGES.find((item) => item.value === change)!;
  const testsPass = change === "fix";
  const pushed = addCommit({ ...state, testsPass }, option.message, "main", testsPass, now);
  return { ok: true, state: triggerWorkflow(pushed.state, pushed.commit, now) };
}

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

const labRegistry = (state: CicdState) => state.registries.find((item) => !item.adminUserEnabled) ?? state.registries[0];

function appProblem(state: CicdState, app: ContainerApp): string | null {
  const registry = findRegistryByServer(state, app.container.registryServer);
  const current = activeRevision(app);
  if (app.quickstart || !registry) {
    return `${app.name} runs the quickstart image. Delete it and create it again with "Use quickstart image" unchecked, the image ${SEED_IMAGE}:${SEED_TAG} from your registry.`;
  }
  if (app.container.auth !== "identity") {
    return `${app.name} pulls from ${registry.name} with the admin user's password, stored as a secret. Delete the app and create it again with Managed identity, so it pulls with its own identity and the AcrPull role.`;
  }
  if (!app.ingress.enabled) {
    return `Ingress is off, so nobody can reach ${app.name}. Open Ingress, enable it, accept traffic from anywhere and set the target port to ${APP_PORT}.`;
  }
  if (app.ingress.traffic !== "anywhere") {
    return `Ingress only accepts traffic from inside the Container Apps environment. Booking customers come from the internet, so choose "Accepting traffic from anywhere" on the Ingress page.`;
  }
  const health = current ? revisionHealth(app, current) : null;
  if (health?.message) {
    return `Revision ${current!.name} is failing: ${health.message} Open Ingress and set the target port to ${APP_PORT}, the port booking-web listens on.`;
  }
  if (app.scale.min !== 1 || app.scale.max !== 3) {
    return `${app.name} scales from ${app.scale.min} to ${app.scale.max} replicas. On the Scale page set min replicas to 1 (one replica always warm, so the first booking doesn't wait for a cold start) and max replicas to 3 (caps the cost).`;
  }
  return null;
}

const goodApp = (state: CicdState, app: ContainerApp) => appProblem(state, app) === null;
const labApp = (state: CicdState) => state.apps.find((app) => app.cd) ?? state.apps.find((app) => goodApp(state, app)) ?? state.apps[0];

function cdDone(state: CicdState): boolean {
  const app = state.apps.find((item) => item.cd);
  return Boolean(app?.cd && app.cd.branch === "main" && state.runs.some((run) => run.branch === "main" && run.status === "success" && run.deployedRevision));
}

function gateDone(state: CicdState): boolean {
  if (!state.workflow || !state.apps.some((app) => app.cd)) {
    return false;
  }
  return gateChecks(state.workflow.text).checks.every((check) => check.ok);
}

const gatedRun = (run: WorkflowRun) => run.testsFailed && !run.deployedRevision;

function shipDone(state: CicdState): boolean {
  const app = state.apps.find((item) => item.cd);
  if (!app) {
    return false;
  }
  const gated = state.runs.find(gatedRun);
  if (!gated) {
    return false;
  }
  const current = activeRevision(app);
  if (!current || current.traffic !== 100 || current.failingTests || revisionHealth(app, current).status !== "Running") {
    return false;
  }
  return state.runs.some((run) => run.number > gated.number && run.status === "success" && run.deployedImage === current.image);
}

function failedStep(run: WorkflowRun): { job: string; step: string; line: string } | null {
  for (const job of run.jobs) {
    const step = job.steps.find((item) => item.status === "failure");
    if (step) {
      const line = step.log.find((item) => /error|fail|not found|ENOENT/i.test(item)) ?? step.log[0] ?? "";
      return { job: job.name, step: step.name, line };
    }
  }
  return null;
}

export function containerCicdAzureTasks(state: CicdState): LabTask[] {
  // 1. Registry
  const registry = labRegistry(state);
  const registryDone = state.registries.some((item) => !item.adminUserEnabled);
  const registryHint =
    registry && !registryDone
      ? `The admin user is enabled on ${dyn(registry.name)}. It's one shared username and password with full push and pull rights. Turn it off in Settings > Access keys: the app will pull with its managed identity instead.`
      : null;

  // 2. Container app
  const app = labApp(state);
  const appDone = state.apps.some((item) => goodApp(state, item));
  const appHint = app && !appDone ? appProblem(state, app) : null;

  // 3. Continuous deployment
  const cdApp = state.apps.find((item) => item.cd);
  const connected = cdDone(state);
  let cdHint: string | null = null;
  if (!connected && cdApp?.cd) {
    const last = state.runs[state.runs.length - 1];
    const failure = last ? failedStep(last) : null;
    if (cdApp.cd.branch !== "main") {
      cdHint = `The workflow deploys pushes to ${dyn(cdApp.cd.branch)}, but the team ships from main. Disconnect and set it up again with the branch main.`;
    } else if (last && failure) {
      cdHint = `Run #${dyn(last.number)} failed at "${dyn(failure.step)}" in ${dyn(failure.job)}: ${dyn(failure.line)} Fix it with Edit workflow and commit, or Disconnect and set it up again.`;
    }
  }

  // 4. Test gate
  const gate = gateDone(state);
  let gateHint: string | null = null;
  if (!gate && state.workflow && cdApp) {
    const { parse, checks } = gateChecks(state.workflow.text);
    const workflow = parse.ok ? parse.workflow : null;
    const test = workflow?.jobs.find((job) => job.name === "test");
    const deploy = workflow ? deployJobOf(workflow) : undefined;
    if (!workflow) {
      gateHint = null;
    } else if (!deploy) {
      gateHint = "The saved workflow has no deploy step any more. Keep the build-and-deploy job with its Azure Login, build and Deploy to container app steps.";
    } else if (!test) {
      gateHint = `The saved workflow only has ${dyn(workflow.jobs.map((job) => job.name).join(", "))}. Edit the workflow and add a job named test (runs-on: ubuntu-latest) that checks out the code and runs npm ci and npm test.`;
    } else if (!checks[2].ok) {
      gateHint = "The test job starts on a fresh runner with no code on it. Add - uses: actions/checkout@v4 as its first step.";
    } else if (!checks[3].ok) {
      gateHint = "The test job never installs the dependencies, so jest isn't there. Add a step that runs npm ci before npm test.";
    } else if (!checks[4].ok) {
      gateHint = "The test job doesn't run the tests yet. Add a step with run: npm test.";
    } else if (deploy.name === "test") {
      gateHint = "The deploy steps are inside the test job. Keep them in their own build-and-deploy job that needs test.";
    } else {
      gateHint = `test and ${dyn(deploy.name)} start at the same time, so a failing test wouldn't stop the deploy. Add needs: test under ${dyn(deploy.name)}: at the same indentation as runs-on:, then commit.`;
    }
  }

  // 5. Ship a change
  const shipped = shipDone(state);
  let shipHint: string | null = null;
  if (!shipped && cdApp) {
    const bypass = [...state.runs].reverse().find((run) => run.testsFailed && run.deployedRevision);
    const gated = [...state.runs].reverse().find(gatedRun);
    const current = activeRevision(cdApp);
    if (bypass && (!gated || bypass.number > gated.number)) {
      shipHint = `Run #${dyn(bypass.number)} deployed ${dyn(bypass.deployedRevision)} even though a test failed, because the deploy job doesn't wait for test. Add needs: test (task 4), then push the fix.`;
    } else if (gated) {
      const later = state.runs.filter((run) => run.number > gated.number);
      const lastLater = later[later.length - 1];
      const failure = lastLater ? failedStep(lastLater) : null;
      if (lastLater && failure) {
        shipHint = `Run #${dyn(lastLater.number)} failed at "${dyn(failure.step)}": ${dyn(failure.line)}`;
      } else if (current && revisionHealth(cdApp, current).message) {
        shipHint = `Revision ${dyn(current.name)} is failing: ${dyn(revisionHealth(cdApp, current).message)}`;
      } else {
        shipHint = `Run #${dyn(gated.number)} stopped at the test job and skipped build-and-deploy, so ${dyn(current?.name ?? "the current revision")} still serves 100% of traffic. Now push the fix.`;
      }
    } else if (!state.testsPass) {
      shipHint = "The date picker change is pushed, but no run stopped at a failing test. Check that the workflow runs on main and has the test job.";
    }
  }

  return [
    {
      id: "create-registry",
      title: "Create the container registry",
      detail: `In Container registries choose + Create. Use ${RESOURCE_GROUP}, a globally unique alphanumeric name like crbookingweb plus your initials, East US and the Basic or Standard plan. Then check Settings > Access keys: the admin user must stay off. The Repositories page shows ${SEED_IMAGE}:${SEED_TAG}, which the team already pushed.`,
      done: registryDone,
      hint: registryHint,
    },
    {
      id: "create-container-app",
      title: "Create the container app",
      detail: `In Container Apps choose + Create: name ca-booking-web in ${RESOURCE_GROUP}, a new Consumption environment cae-booking. On Container, uncheck "Use quickstart image" and pick ${SEED_IMAGE}:${SEED_TAG} from your registry with Managed identity. On Ingress, accept traffic from anywhere on target port ${APP_PORT}. After it's created, set Scale to min 1 and max 3 replicas.`,
      done: appDone,
      hint: appHint,
    },
    {
      id: "connect-workflow",
      title: "Set up continuous deployment",
      detail: `On the container app open Settings > Continuous deployment. Sign in to GitHub (simulated), pick ${GITHUB_ORG}/${GITHUB_REPO} on main, Dockerfile ./Dockerfile, your registry, and User-assigned identity so the workflow signs in with OpenID Connect and no stored secret (a service principal secret also works, but it expires and must be rotated). Start it and check that the first run succeeds.`,
      done: connected,
      hint: cdHint,
    },
    {
      id: "add-tests",
      title: "Make tests gate the deployment",
      detail: "On Continuous deployment choose Edit workflow. Add a job named test that runs on ubuntu-latest, checks out the code and runs npm ci and npm test. Add needs: test to build-and-deploy, then Commit changes (simulated).",
      done: gate,
      hint: gateHint,
    },
    {
      id: "ship-change",
      title: "Ship a change through the pipeline",
      detail: "Push a commit (simulated) with the date picker change: its test fails, so build-and-deploy is skipped and the current revision keeps serving. Then push the fix and check Revisions and replicas: a new revision gets 100% of traffic.",
      done: shipped,
      hint: shipHint,
    },
  ];
}

export function containerCicdAzureResources(state: CicdState): ProjectResource[] {
  const registry = labRegistry(state);
  const app = labApp(state);
  const env = app ? findEnvironment(state, app.environment) : undefined;
  const cd = app?.cd;
  const current = app ? activeRevision(app) : undefined;
  const parsed = state.workflow ? parseWorkflow(state.workflow.text) : null;
  const workflow = parsed?.ok ? parsed.workflow : null;
  const gated = state.runs.find(gatedRun);
  const fixed = gated ? state.runs.find((run) => run.number > gated.number && run.status === "success" && run.deployedRevision) : undefined;
  return [
    {
      label: "Container registry",
      value: registry ? `${registry.loginServer} (${registry.sku}, admin user ${registry.adminUserEnabled ? "enabled" : "disabled"})` : "Not created",
    },
    {
      label: "Container app",
      value: app
        ? `${app.name} in ${env ? `${env.name} (${environmentTypeLabel(env.type)})` : app.environment}, ${app.ingress.enabled ? `${app.ingress.traffic === "anywhere" ? "external" : "internal"} ingress on port ${app.ingress.targetPort}` : "no ingress"}, ${app.scale.min} to ${app.scale.max} replicas: ${appUrl(state, app)}`
        : "Not created",
    },
    {
      label: "Identity and access",
      value: app
        ? `${app.container.auth === "identity" ? "Pulls images with its system-assigned managed identity (AcrPull)" : app.container.auth === "admin" ? "Pulls images with the registry admin user" : "Public quickstart image"}${cd ? `; the workflow signs in with ${cd.auth === "identity" ? `OpenID Connect as user-assigned identity ${cd.principalName} (AcrPush)` : `a service principal secret as ${cd.principalName} (AcrPush)`}` : ""}`
        : "Not configured",
    },
    {
      label: "Workflow",
      value:
        cd && workflow
          ? `${cd.workflowPath} on push to ${workflow.branches.join(", ") || cd.branch}: ${workflow.jobs.map((job) => (job.needs.length > 0 ? `${job.name} (needs ${job.needs.join(", ")})` : job.name)).join(" → ")}`
          : "Not set up",
    },
    {
      label: "Latest revision",
      value: current ? `${current.name}, image ${imageRepository(current.image)}:${displayTag(imageTag(current.image))}, ${current.traffic}% traffic` : "None",
    },
    {
      label: "Pipeline result",
      value: gated
        ? fixed
          ? `Run #${gated.number} failed at the test job and skipped the deploy; run #${fixed.number} shipped the fix as ${fixed.deployedRevision}`
          : `Run #${gated.number} failed at the test job and skipped the deploy`
        : `${state.runs.length} workflow run${state.runs.length === 1 ? "" : "s"}`,
    },
  ];
}
