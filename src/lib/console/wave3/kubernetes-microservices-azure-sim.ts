import { dyn } from "../../labs/guide-text";
/**
 * Simulator for Lab 14 on Azure: catalog and checkout move to AKS with the
 * Istio add-on, Application Gateway for Containers, network policies, an HPA
 * and a guarded canary. Every action is a pure function that returns the new
 * state or a teaching error.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

/* ---------------------------------------------------------------------- */
/* Constants                                                              */
/* ---------------------------------------------------------------------- */

export const SUBSCRIPTION = "Sandbox subscription";
export const LOCATION = "eastus";
export const LOCATION_LABEL = "East US";
export const RESOURCE_GROUP = "rg-aks-shop";
export const RESOURCE_GROUPS = [RESOURCE_GROUP, "rg-shared-services"];
export const CLUSTER_NAME = "aks-shop";
export const KUBERNETES_VERSION = "1.32";
export const KUBERNETES_VERSIONS = ["1.32", "1.31", "1.30"];
export const NODE_SIZE = "Standard_D2s_v5";
export const NODE_SIZES = [
  { value: "Standard_D2s_v5", label: "Standard_D2s_v5 (2 vCPUs, 8 GiB memory)" },
  { value: "Standard_D4ds_v5", label: "Standard_D4ds_v5 (4 vCPUs, 16 GiB memory)" },
  { value: "Standard_B2s", label: "Standard_B2s (2 vCPUs, 4 GiB memory, burstable)" },
];
export const NAMESPACE = "shop";
export const VNET_NAME = "vnet-aks-shop";
export const AKS_SUBNET = "aks-subnet";
export const AGC_SUBNET = "subnet-agc";
export const SUBNETS = [
  { value: AGC_SUBNET, label: "subnet-agc (10.225.0.0/24, delegated to Microsoft.ServiceNetworking/trafficControllers)" },
  { value: AKS_SUBNET, label: "aks-subnet (10.224.0.0/16, AKS nodes)" },
];
export const ISTIO_REVISIONS = ["asm-1-25", "asm-1-24"];
export const ISTIO_INGRESS_NAMESPACE = "aks-istio-ingress";
export const ISTIO_EXTERNAL_GATEWAY = "aks-istio-ingressgateway-external";
export const ISTIO_BACKEND = `${ISTIO_INGRESS_NAMESPACE}/${ISTIO_EXTERNAL_GATEWAY}`;
export const GATEWAY_NAME = "shop-gateway";
export const STABLE_TAG = "v1";
export const GOOD_TAG = "v2";
export const BROKEN_TAG = "v3-broken";
export const ERROR_BUDGET_PERCENT = 2;
export const SEEDED_IMAGES: Record<"catalog" | "checkout", string[]> = {
  catalog: ["v1"],
  checkout: ["v1", "v2", "v3-broken"],
};

export type SimResult = { ok: true; state: AksShopState } | { ok: false; error: string };
const ok = (state: AksShopState): SimResult => ({ ok: true, state });
const fail = (error: string): SimResult => ({ ok: false, error });

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

export type ClusterPreset = "production" | "devtest";
export type PricingTier = "Free" | "Standard";
export type ClusterIdentity = "system-assigned" | "service-principal";
export type NetworkPlugin = "azure-cni-overlay" | "azure-cni-node-subnet" | "kubenet";
export type NetworkPolicyEngine = "none" | "azure" | "calico";
export type AcrSku = "Basic" | "Standard" | "Premium";

export const NETWORK_PLUGIN_LABELS: Record<NetworkPlugin, string> = {
  "azure-cni-overlay": "Azure CNI Overlay",
  "azure-cni-node-subnet": "Azure CNI Node Subnet",
  kubenet: "Kubenet",
};
export const NETWORK_POLICY_LABELS: Record<NetworkPolicyEngine, string> = {
  none: "None",
  azure: "Azure",
  calico: "Calico",
};
export const IDENTITY_LABELS: Record<ClusterIdentity, string> = {
  "system-assigned": "System-assigned managed identity",
  "service-principal": "Service principal",
};

export interface AcrRepository {
  name: string;
  tags: string[];
}

export interface RoleAssignment {
  role: "AcrPull";
  principal: string;
  principalType: "Managed identity" | "Service principal";
  scope: string;
}

export interface AcrRegistry {
  name: string;
  resourceGroup: string;
  location: string;
  sku: AcrSku;
  adminUser: boolean;
  loginServer: string;
  repositories: AcrRepository[];
  roleAssignments: RoleAssignment[];
  createdAt: string;
}

export interface NodePool {
  name: string;
  mode: "System";
  vmSize: string;
  nodeCount: number;
  zones: string[];
}

export interface IstioConfig {
  revision: string;
  externalIngress: boolean;
  internalIngress: boolean;
  injectedNamespaces: string[];
}

export interface AksCluster {
  name: string;
  resourceGroup: string;
  location: string;
  version: string;
  preset: ClusterPreset;
  tier: PricingTier;
  identity: ClusterIdentity;
  kubeletIdentity: string;
  networkPlugin: NetworkPlugin;
  networkPolicy: NetworkPolicyEngine;
  nodePool: NodePool;
  monitoring: boolean;
  attachedRegistry: string | null;
  fqdn: string;
  status: "Succeeded";
  istio: IstioConfig | null;
  createdAt: string;
}

export interface Workload {
  name: string;
  app: "catalog" | "checkout";
  namespace: string;
  version: string;
  replicas: number;
  readyReplicas: number;
  image: string;
  readinessPath: string | null;
  livenessPath: string | null;
  cpuRequest: string | null;
  memoryRequest: string | null;
  cpuLimit: string | null;
  memoryLimit: string | null;
  sidecar: boolean;
  createdAt: string;
}

export interface KubeService {
  name: string;
  namespace: string;
  type: "ClusterIP" | "LoadBalancer";
  clusterIP: string;
  port: number;
}

export interface RouteWeight {
  subset: string;
  weight: number;
}

export interface MeshResources {
  gateway: { name: string; selector: string; hosts: string[] };
  virtualService: { name: string; host: string; gateways: string[]; routes: RouteWeight[] };
  destinationRule: { name: string; host: string; subsets: string[] };
  yaml: string;
  appliedAt: string;
}

export interface AppGatewayForContainers {
  name: string;
  resourceGroup: string;
  location: string;
  frontendName: string;
  fqdn: string;
  associationName: string;
  subnet: string;
  backend: string;
  createdAt: string;
}

export interface FrontendTest {
  at: string;
  requests: Array<{ path: string; status: number; servedBy: string }>;
}

export type NetworkPolicyKind = "default-deny" | "allow-ingress-checkout" | "allow-checkout-catalog";

export interface NetworkPolicy {
  name: string;
  namespace: string;
  kind: NetworkPolicyKind;
  yaml: string;
  createdAt: string;
}

export interface Hpa {
  name: string;
  target: string;
  minReplicas: number;
  maxReplicas: number;
  targetCpu: number;
  currentReplicas: number;
  currentCpu: number;
}

export interface LoadTestRun {
  at: string;
  observedCpu: number;
  beforeReplicas: number;
  afterReplicas: number;
  passed: boolean;
}

export interface PolicyCheck {
  from: string;
  to: string;
  expected: "allowed" | "denied";
  actual: "allowed" | "denied";
  explanation: string;
}

export interface PolicyTestRun {
  at: string;
  checks: PolicyCheck[];
  passed: boolean;
}

export type CanaryEventKind = "shift" | "analysis-passed" | "analysis-failed" | "auto-rollback" | "promote";

export interface CanaryEvent {
  kind: CanaryEventKind;
  at: string;
  stableTag: string;
  candidateTag: string;
  stableWeight: number;
  candidateWeight: number;
  errorRate?: number;
  note: string;
}

export interface CanaryAnalysis {
  at: string;
  candidateTag: string;
  requests: number;
  errorRate: number;
  p95LatencyMs: number;
  passed: boolean;
}

export interface CanaryRelease {
  stableTag: string;
  candidateTag: string | null;
  stableWeight: number;
  candidateWeight: number;
  lastAnalysis: CanaryAnalysis | null;
  observedBrokenRollback: boolean;
  history: CanaryEvent[];
}

export interface AksShopState {
  resourceGroups: string[];
  registries: AcrRegistry[];
  clusters: AksCluster[];
  workloads: Workload[];
  services: KubeService[];
  lastManifest: string | null;
  mesh: MeshResources | null;
  gateways: AppGatewayForContainers[];
  frontendTests: FrontendTest[];
  networkPolicies: NetworkPolicy[];
  hpa: Hpa | null;
  loadTests: LoadTestRun[];
  policyTests: PolicyTestRun[];
  canary: CanaryRelease;
}

/* ---------------------------------------------------------------------- */
/* Helpers                                                                */
/* ---------------------------------------------------------------------- */

function hashHex(seed: string, length: number): string {
  let out = "";
  let hash = 2166136261;
  let round = 0;
  while (out.length < length) {
    for (const char of `${seed}:${round}`) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    out += hash.toString(16).padStart(8, "0");
    round += 1;
  }
  return out.slice(0, length);
}

export const loginServerFor = (name: string) => `${name.toLowerCase()}.azurecr.io`;
export const clusterFqdn = (name: string, resourceGroup: string) =>
  `${name}-${resourceGroup.replace(/^rg-/, "").slice(0, 10)}-${hashHex(`fqdn:${name}`, 6)}.hcp.${LOCATION}.azmk8s.io`;
export const agcFqdn = (name: string) => `${hashHex(`agc:${name}`, 16)}.fz${parseInt(hashHex(`zone:${name}`, 2), 16) % 90 + 10}.alb.azure.com`;
export const frontendUrl = (gateway: AppGatewayForContainers) => `http://${gateway.fqdn}`;
export const resourceId = (resourceGroup: string, provider: string, name: string) =>
  `/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/${resourceGroup}/providers/${provider}/${name}`;

export const findRegistry = (state: AksShopState, name: string) => state.registries.find((registry) => registry.name === name);
export const findCluster = (state: AksShopState, name: string) => state.clusters.find((cluster) => cluster.name === name);
export const findWorkload = (state: AksShopState, name: string) => state.workloads.find((workload) => workload.name === name);
export const findGateway = (state: AksShopState, name: string) => state.gateways.find((gateway) => gateway.name === name);
export const hasPolicy = (state: AksShopState, kind: NetworkPolicyKind) => state.networkPolicies.some((policy) => policy.kind === kind);
export const isAzureCni = (plugin: NetworkPlugin) => plugin !== "kubenet";

/** The cluster's attached registry, if any. */
export function attachedRegistry(state: AksShopState, cluster: AksCluster | undefined): AcrRegistry | undefined {
  return cluster?.attachedRegistry ? findRegistry(state, cluster.attachedRegistry) : undefined;
}

export function registryTags(registry: AcrRegistry | undefined, repository: string): string[] {
  return registry?.repositories.find((repo) => repo.name === repository)?.tags ?? [];
}

export function createInitialKubernetesMicroservicesAzureState(): AksShopState {
  return {
    resourceGroups: [...RESOURCE_GROUPS],
    registries: [],
    clusters: [],
    workloads: [],
    services: [],
    lastManifest: null,
    mesh: null,
    gateways: [],
    frontendTests: [],
    networkPolicies: [],
    hpa: null,
    loadTests: [],
    policyTests: [],
    canary: {
      stableTag: STABLE_TAG,
      candidateTag: null,
      stableWeight: 100,
      candidateWeight: 0,
      lastAnalysis: null,
      observedBrokenRollback: false,
      history: [],
    },
  };
}

/* ---------------------------------------------------------------------- */
/* Container registry                                                     */
/* ---------------------------------------------------------------------- */

export interface CreateRegistryInput {
  resourceGroup: string;
  name: string;
  location: string;
  sku: AcrSku;
}

export const defaultRegistryInput = (): CreateRegistryInput => ({ resourceGroup: "", name: "", location: LOCATION, sku: "Standard" });

export function validateRegistryName(state: AksShopState, name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a registry name.";
  if (!/^[a-zA-Z0-9]+$/.test(trimmed)) {
    return "Registry names can only contain letters and numbers. Hyphens and dots are not allowed, for example acrshopyourname.";
  }
  if (trimmed.length < 5 || trimmed.length > 50) return "The registry name must be 5 to 50 characters long.";
  if (state.registries.some((registry) => registry.name.toLowerCase() === trimmed.toLowerCase())) {
    return `The registry name ${trimmed} is already in use. Registry names are global because they become ${loginServerFor(trimmed)}.`;
  }
  return null;
}

export function createRegistry(state: AksShopState, input: CreateRegistryInput, now: string): SimResult {
  if (!input.resourceGroup) return fail("Select a resource group for the registry.");
  if (!state.resourceGroups.includes(input.resourceGroup)) return fail(`Resource group ${input.resourceGroup} does not exist.`);
  const nameError = validateRegistryName(state, input.name);
  if (nameError) return fail(nameError);
  const name = input.name.trim();
  const registry: AcrRegistry = {
    name,
    resourceGroup: input.resourceGroup,
    location: input.location,
    sku: input.sku,
    adminUser: false,
    loginServer: loginServerFor(name),
    // The lab's build pipeline has already pushed these images (simulated).
    repositories: Object.entries(SEEDED_IMAGES).map(([repo, tags]) => ({ name: repo, tags: [...tags] })),
    roleAssignments: [],
    createdAt: now,
  };
  return ok({ ...state, registries: [...state.registries, registry] });
}

export function setAdminUser(state: AksShopState, name: string, enabled: boolean): SimResult {
  const registry = findRegistry(state, name);
  if (!registry) return fail(`Registry ${name} was not found.`);
  return ok({ ...state, registries: state.registries.map((item) => (item.name === name ? { ...item, adminUser: enabled } : item)) });
}

/* ---------------------------------------------------------------------- */
/* AKS cluster                                                            */
/* ---------------------------------------------------------------------- */

export interface CreateClusterInput {
  resourceGroup: string;
  preset: ClusterPreset;
  name: string;
  location: string;
  zones: boolean;
  tier: PricingTier;
  version: string;
  vmSize: string;
  nodeCount: number;
  identity: ClusterIdentity;
  networkPlugin: NetworkPlugin;
  networkPolicy: NetworkPolicyEngine;
  registry: string;
  monitoring: boolean;
}

export const PRESET_DEFAULTS: Record<ClusterPreset, Pick<CreateClusterInput, "zones" | "tier" | "nodeCount" | "monitoring" | "vmSize">> = {
  production: { zones: true, tier: "Standard", nodeCount: 2, monitoring: true, vmSize: "Standard_D4ds_v5" },
  devtest: { zones: false, tier: "Free", nodeCount: 1, monitoring: false, vmSize: "Standard_B2s" },
};

export const defaultClusterInput = (): CreateClusterInput => ({
  resourceGroup: "",
  preset: "production",
  name: "",
  location: LOCATION,
  version: KUBERNETES_VERSION,
  identity: "system-assigned",
  networkPlugin: "azure-cni-overlay",
  networkPolicy: "none",
  registry: "",
  ...PRESET_DEFAULTS.production,
});

export function validateClusterName(state: AksShopState, name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a Kubernetes cluster name.";
  if (trimmed.length > 63) return "The cluster name can be at most 63 characters.";
  if (!/^[a-zA-Z0-9]([a-zA-Z0-9_-]*[a-zA-Z0-9])?$/.test(trimmed)) {
    return "Use letters, numbers, hyphens and underscores, starting and ending with a letter or number.";
  }
  if (findCluster(state, trimmed)) return `A cluster named ${trimmed} already exists.`;
  return null;
}

/** Errors per wizard tab, as [tab label, error]. Empty when the input is valid. */
export function validateCreateCluster(state: AksShopState, input: CreateClusterInput): Array<[string, string]> {
  const errors: Array<[string, string]> = [];
  if (!input.resourceGroup) errors.push(["Basics", "Select a resource group."]);
  const nameError = validateClusterName(state, input.name);
  if (nameError) errors.push(["Basics", nameError]);
  if (!Number.isInteger(input.nodeCount) || input.nodeCount < 1 || input.nodeCount > 100) {
    errors.push(["Node pools", "The node count must be a whole number from 1 to 100."]);
  }
  if (input.networkPlugin === "kubenet" && input.networkPolicy === "azure") {
    errors.push([
      "Networking",
      "Azure Network Policy Manager needs Azure CNI, because it enforces rules on pod IPs from the virtual network. Choose Azure CNI, or use Calico with kubenet.",
    ]);
  }
  if (input.registry && !findRegistry(state, input.registry)) errors.push(["Integrations", `Registry ${input.registry} was not found.`]);
  return errors;
}

export function createCluster(state: AksShopState, input: CreateClusterInput, now: string): SimResult {
  const errors = validateCreateCluster(state, input);
  if (errors.length > 0) return fail(errors[0][1]);
  const name = input.name.trim();
  const kubeletIdentity = `${name}-agentpool`;
  const registry = input.registry ? findRegistry(state, input.registry) : undefined;
  const cluster: AksCluster = {
    name,
    resourceGroup: input.resourceGroup,
    location: input.location,
    version: input.version,
    preset: input.preset,
    tier: input.tier,
    identity: input.identity,
    kubeletIdentity,
    networkPlugin: input.networkPlugin,
    networkPolicy: input.networkPolicy,
    nodePool: {
      name: "agentpool",
      mode: "System",
      vmSize: input.vmSize,
      nodeCount: input.nodeCount,
      zones: input.zones ? ["1", "2", "3"] : [],
    },
    monitoring: input.monitoring,
    attachedRegistry: registry?.name ?? null,
    fqdn: clusterFqdn(name, input.resourceGroup),
    status: "Succeeded",
    istio: null,
    createdAt: now,
  };
  const registries = registry
    ? state.registries.map((item) =>
        item.name === registry.name
          ? {
              ...item,
              roleAssignments: [
                ...item.roleAssignments.filter((assignment) => assignment.principal !== kubeletIdentity),
                {
                  role: "AcrPull" as const,
                  principal: input.identity === "system-assigned" ? kubeletIdentity : `${name}-sp`,
                  principalType: input.identity === "system-assigned" ? ("Managed identity" as const) : ("Service principal" as const),
                  scope: `/resourceGroups/${item.resourceGroup}/providers/Microsoft.ContainerRegistry/registries/${item.name}`,
                },
              ],
            }
          : item,
      )
    : state.registries;
  return ok({ ...state, clusters: [...state.clusters, cluster], registries });
}

/** Deletes a cluster and everything that ran on it, so the learner can recreate it. */
export function deleteCluster(state: AksShopState, name: string): SimResult {
  const cluster = findCluster(state, name);
  if (!cluster) return fail(`Cluster ${name} was not found.`);
  const fresh = createInitialKubernetesMicroservicesAzureState();
  return ok({
    ...state,
    clusters: state.clusters.filter((item) => item.name !== name),
    registries: state.registries.map((registry) => ({
      ...registry,
      roleAssignments: registry.roleAssignments.filter(
        (assignment) => assignment.principal !== cluster.kubeletIdentity && assignment.principal !== `${name}-sp`,
      ),
    })),
    workloads: [],
    services: [],
    lastManifest: null,
    mesh: null,
    frontendTests: [],
    networkPolicies: [],
    hpa: null,
    loadTests: [],
    policyTests: [],
    canary: fresh.canary,
  });
}

export function scaleNodePool(state: AksShopState, name: string, nodeCount: number): SimResult {
  const cluster = findCluster(state, name);
  if (!cluster) return fail(`Cluster ${name} was not found.`);
  if (!Number.isInteger(nodeCount) || nodeCount < 1 || nodeCount > 100) return fail("The node count must be a whole number from 1 to 100.");
  return ok({
    ...state,
    clusters: state.clusters.map((item) => (item.name === name ? { ...item, nodePool: { ...item.nodePool, nodeCount } } : item)),
  });
}

/* ---------------------------------------------------------------------- */
/* Kubernetes manifests                                                   */
/* ---------------------------------------------------------------------- */

function deploymentYaml(app: "catalog" | "checkout", image: string): string {
  return `apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${app}
  namespace: ${NAMESPACE}
spec:
  replicas: 2
  selector:
    matchLabels:
      app: ${app}
  template:
    metadata:
      labels:
        app: ${app}
        version: v1
    spec:
      containers:
        - name: ${app}
          image: ${image}
          ports:
            - containerPort: 8080
          readinessProbe:
            httpGet:
              path: /healthz
              port: 8080
          livenessProbe:
            httpGet:
              path: /healthz
              port: 8080
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: 500m
              memory: 256Mi`;
}

function serviceYaml(app: "catalog" | "checkout"): string {
  return `apiVersion: v1
kind: Service
metadata:
  name: ${app}
  namespace: ${NAMESPACE}
spec:
  selector:
    app: ${app}
  ports:
    - name: http
      port: 8080
      targetPort: 8080`;
}

/** The starter manifest, pointing at the registry attached to the cluster. */
export function manifestTemplate(loginServer: string): string {
  return [
    `apiVersion: v1
kind: Namespace
metadata:
  name: ${NAMESPACE}`,
    deploymentYaml("catalog", `${loginServer}/catalog:v1`),
    serviceYaml("catalog"),
    deploymentYaml("checkout", `${loginServer}/checkout:v1`),
    serviceYaml("checkout"),
  ].join("\n---\n") + "\n";
}

const documents = (yaml: string) =>
  yaml
    .split(/^---\s*$/m)
    .map((doc) => doc.trim())
    .filter(Boolean);

function findDocument(yaml: string, kind: string, name: string): string | undefined {
  return documents(yaml).find(
    (doc) => new RegExp(`^kind:\\s*${kind}\\s*$`, "m").test(doc) && new RegExp(`metadata:[\\s\\S]*?name:\\s*["']?${name}["']?\\s*$`, "m").test(doc),
  );
}

/** The value of `key` inside the YAML block `section:`, using indentation to find the block. */
function valueAfter(text: string, section: string, key: string): string | null {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => new RegExp(`^\\s*${section}:\\s*$`).test(line));
  if (start < 0) return null;
  const indent = lines[start].search(/\S/);
  for (const line of lines.slice(start + 1)) {
    if (line.trim() && line.search(/\S/) <= indent) break;
    const match = line.match(new RegExp(`^\\s*${key}:\\s*["']?([^\\s"']+)`));
    if (match) return match[1];
  }
  return null;
}

type DeploymentCheck = { ok: true; workload: Workload } | { ok: false; error: string };

function checkDeployment(
  state: AksShopState,
  yaml: string,
  app: "catalog" | "checkout",
  registry: AcrRegistry,
  now: string,
): DeploymentCheck {
  const no = (error: string): DeploymentCheck => ({ ok: false, error });
  const doc = findDocument(yaml, "Deployment", app);
  if (!doc) return no(`Add a Deployment named ${app} in the ${NAMESPACE} namespace.`);
  if (!new RegExp(`namespace:\\s*${NAMESPACE}\\b`).test(doc)) return no(`Put the ${app} Deployment in the ${NAMESPACE} namespace.`);
  const replicas = Number(doc.match(/replicas:\s*(\d+)/)?.[1] ?? "0");
  if (replicas !== 2) {
    return no(`Set replicas: 2 on the ${app} Deployment. With one pod, a node upgrade or a crash takes ${app} offline.`);
  }
  const image = doc.match(/image:\s*["']?([^\s"']+)/)?.[1] ?? null;
  const expected = `${registry.loginServer}/${app}:v1`;
  if (!image) return no(`Add an image to the ${app} container, for example ${expected}.`);
  const lastSegment = image.slice(image.lastIndexOf("/") + 1);
  if (!lastSegment.includes(":")) {
    return no(`Pin a tag on the ${app} image, for example ${expected}. Without a tag Kubernetes pulls :latest, which can change under you.`);
  }
  if (!image.startsWith(`${registry.loginServer}/`)) {
    return no(`The ${app} image must come from ${registry.loginServer}, the registry attached to the cluster. The kubelet identity only has AcrPull there.`);
  }
  const repository = image.slice(registry.loginServer.length + 1, image.lastIndexOf(":"));
  const tag = image.slice(image.lastIndexOf(":") + 1);
  if (repository !== app) return no(`The ${app} Deployment must use the ${app} repository: ${expected}.`);
  if (!registryTags(registry, app).includes(tag)) {
    return no(`Pods would fail with ErrImagePull: ${app}:${tag} is not in ${registry.name}. The available tags are ${registryTags(registry, app).join(", ")}.`);
  }
  if (tag !== STABLE_TAG) {
    return no(`Deploy ${app}:v1 as the stable version. Newer checkout tags are released as a canary in the last task.`);
  }
  const version = doc.match(/version:\s*["']?([^\s"']+)/)?.[1] ?? null;
  if (version !== STABLE_TAG) {
    return no(`Add the pod label version: v1 to the ${app} template. The Istio DestinationRule selects its v1 subset by that label.`);
  }
  const readiness = /readinessProbe:[\s\S]*?path:\s*\/healthz\b/.test(doc);
  const liveness = /livenessProbe:[\s\S]*?path:\s*\/healthz\b/.test(doc);
  if (!readiness || !liveness) {
    return no(
      `The ${app} container needs a readinessProbe and a livenessProbe with httpGet path /healthz on port 8080. Readiness keeps traffic away until the pod is ready; liveness restarts a stuck pod.`,
    );
  }
  const resources = doc.match(/resources:[\s\S]*$/)?.[0] ?? "";
  const cpuRequest = valueAfter(resources, "requests", "cpu");
  const cpuLimit = valueAfter(resources, "limits", "cpu");
  if (!cpuRequest || !cpuLimit) {
    return no(`Set resources.requests.cpu and resources.limits.cpu on ${app}. The scheduler places pods by requests, and the HPA measures CPU as a percentage of the request.`);
  }
  const memoryRequest = valueAfter(resources, "requests", "memory");
  const memoryLimit = valueAfter(resources, "limits", "memory");
  const sidecar = Boolean(findCluster(state, CLUSTER_NAME)?.istio?.injectedNamespaces.includes(NAMESPACE));
  return {
    ok: true,
    workload: {
      name: app,
      app,
      namespace: NAMESPACE,
      version: STABLE_TAG,
      replicas: 2,
      readyReplicas: 2,
      image,
      readinessPath: "/healthz",
      livenessPath: "/healthz",
      cpuRequest,
      memoryRequest,
      cpuLimit,
      memoryLimit,
      sidecar,
      createdAt: now,
    },
  };
}

export function applyManifest(state: AksShopState, clusterName: string, yaml: string, now: string): SimResult {
  const cluster = findCluster(state, clusterName);
  if (!cluster) return fail(`Cluster ${clusterName} was not found.`);
  if (!yaml.trim()) return fail("Paste a Kubernetes manifest or choose Insert manifest template.");
  if (/image:\s*["']?[^\s"']*:latest\b/.test(yaml)) {
    return fail("The :latest tag is not allowed. Pin a registry tag such as :v1 so every pod runs the same build and you can roll back.");
  }
  const registry = attachedRegistry(state, cluster);
  if (!registry) {
    return fail(
      `Pods would fail with ImagePullBackOff: ${cluster.name} has no container registry attached, so its kubelet identity has no AcrPull role. Recreate the cluster with your registry selected on the Integrations tab.`,
    );
  }
  if (!findDocument(yaml, "Namespace", NAMESPACE)) return fail(`Add a Namespace named ${NAMESPACE} for the workloads and network policies.`);
  const catalog = checkDeployment(state, yaml, "catalog", registry, now);
  if (!catalog.ok) return fail(catalog.error);
  const checkout = checkDeployment(state, yaml, "checkout", registry, now);
  if (!checkout.ok) return fail(checkout.error);
  for (const app of ["catalog", "checkout"] as const) {
    const service = findDocument(yaml, "Service", app);
    if (!service || !/port:\s*8080\b/.test(service)) {
      return fail(`Add a Service named ${app} in the ${NAMESPACE} namespace on port 8080, so other pods can reach ${app}.${NAMESPACE}.svc.cluster.local.`);
    }
  }
  const services: KubeService[] = (["catalog", "checkout"] as const).map((app, index) => ({
    name: app,
    namespace: NAMESPACE,
    type: "ClusterIP",
    clusterIP: `10.0.${index + 1}0.${index + 12}`,
    port: 8080,
  }));
  return ok({
    ...state,
    workloads: [...state.workloads.filter((item) => item.name !== "catalog" && item.name !== "checkout"), catalog.workload, checkout.workload],
    services: [...state.services.filter((item) => item.name !== "catalog" && item.name !== "checkout"), ...services],
    lastManifest: yaml,
  });
}

/* ---------------------------------------------------------------------- */
/* Istio service mesh                                                     */
/* ---------------------------------------------------------------------- */

export interface ConfigureMeshInput {
  enabled: boolean;
  revision: string;
  externalIngress: boolean;
  internalIngress: boolean;
  injectShop: boolean;
}

export function configureMesh(state: AksShopState, clusterName: string, input: ConfigureMeshInput): SimResult {
  const cluster = findCluster(state, clusterName);
  if (!cluster) return fail(`Cluster ${clusterName} was not found.`);
  if (!input.enabled) {
    if (input.externalIngress || input.injectShop) return fail("Turn on the Istio-based service mesh add-on before you add ingress gateways or sidecar injection.");
    return fail("The Istio add-on is off. Turn it on to manage traffic between catalog and checkout.");
  }
  if (!ISTIO_REVISIONS.includes(input.revision)) return fail(`Choose a supported revision: ${ISTIO_REVISIONS.join(" or ")}.`);
  const istio: IstioConfig = {
    revision: input.revision,
    externalIngress: input.externalIngress,
    internalIngress: input.internalIngress,
    injectedNamespaces: input.injectShop ? [NAMESPACE] : [],
  };
  return ok({
    ...state,
    clusters: state.clusters.map((item) => (item.name === clusterName ? { ...item, istio } : item)),
    // Labeling the namespace and restarting the Deployments injects the sidecars.
    workloads: state.workloads.map((workload) => ({ ...workload, sidecar: input.injectShop })),
  });
}

export function istioTemplate(): string {
  return `apiVersion: networking.istio.io/v1
kind: Gateway
metadata:
  name: ${GATEWAY_NAME}
  namespace: ${NAMESPACE}
spec:
  selector:
    istio: ${ISTIO_EXTERNAL_GATEWAY}
  servers:
    - port:
        number: 80
        name: http
        protocol: HTTP
      hosts:
        - "*"
---
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: checkout
  namespace: ${NAMESPACE}
spec:
  hosts:
    - "*"
  gateways:
    - ${GATEWAY_NAME}
  http:
    - route:
        - destination:
            host: checkout
            subset: v1
          weight: 100
        - destination:
            host: checkout
            subset: v2
          weight: 0
---
apiVersion: networking.istio.io/v1
kind: DestinationRule
metadata:
  name: checkout
  namespace: ${NAMESPACE}
spec:
  host: checkout
  subsets:
    - name: v1
      labels:
        version: v1
    - name: v2
      labels:
        version: v2
`;
}

function parseRoutes(doc: string): RouteWeight[] | string {
  const segments = doc.split(/-\s*destination:/).slice(1);
  if (segments.length === 0) return "The VirtualService needs an http route with at least one destination.";
  const routes: RouteWeight[] = [];
  for (const segment of segments) {
    const host = segment.match(/host:\s*["']?([^\s"']+)/)?.[1];
    const subset = segment.match(/subset:\s*["']?([^\s"']+)/)?.[1];
    const weightText = segment.match(/weight:\s*(\d+)/)?.[1];
    if (host !== "checkout" && host !== `checkout.${NAMESPACE}.svc.cluster.local`) {
      return "Each VirtualService destination must use host: checkout, the Kubernetes Service in the shop namespace.";
    }
    if (!subset) return "Give every destination a subset (v1 or v2) so Istio knows which version gets the traffic.";
    routes.push({ subset, weight: weightText === undefined ? (segments.length === 1 ? 100 : 0) : Number(weightText) });
  }
  return routes;
}

export function applyIstioResources(state: AksShopState, clusterName: string, yaml: string, now: string): SimResult {
  const cluster = findCluster(state, clusterName);
  if (!cluster) return fail(`Cluster ${clusterName} was not found.`);
  if (!cluster.istio) return fail("Choose Configure mesh and turn on the Istio add-on first. The Gateway and VirtualService kinds don't exist until it is installed.");
  if (!cluster.istio.externalIngress) {
    return fail("Turn on the external ingress gateway in Configure mesh. The Gateway resource binds to that gateway's pods.");
  }
  if (!findWorkload(state, "checkout")) return fail("Deploy the checkout workload before routing traffic to it.");
  if (!yaml.trim()) return fail("Paste the Istio resources or choose Insert Istio template.");
  const docs = documents(yaml);
  if (docs.some((doc) => /^kind:\s*(Gateway|VirtualService|DestinationRule)\s*$/m.test(doc) && !/apiVersion:\s*networking\.istio\.io\//.test(doc))) {
    return fail("Istio traffic resources use apiVersion: networking.istio.io/v1.");
  }
  const gateway = findDocument(yaml, "Gateway", GATEWAY_NAME);
  if (!gateway) return fail(`Add a Gateway named ${GATEWAY_NAME} in the ${NAMESPACE} namespace.`);
  if (!new RegExp(`istio:\\s*${ISTIO_EXTERNAL_GATEWAY}\\b`).test(gateway)) {
    return fail(`The Gateway selector must be istio: ${ISTIO_EXTERNAL_GATEWAY}, the label on the add-on's external ingress pods. Any other selector binds to nothing.`);
  }
  if (!/number:\s*80\b/.test(gateway) || !/protocol:\s*HTTP\b/.test(gateway)) {
    return fail("Expose port 80 with protocol HTTP on the Gateway. Application Gateway for Containers forwards plain HTTP to the ingress gateway.");
  }
  const virtualService = findDocument(yaml, "VirtualService", "checkout");
  if (!virtualService) return fail("Add a VirtualService named checkout.");
  if (!new RegExp(`gateways:\\s*\\n\\s*-\\s*["']?${GATEWAY_NAME}\\b`).test(virtualService)) {
    return fail(`List ${GATEWAY_NAME} under the VirtualService gateways, so it applies to traffic arriving through the ingress gateway.`);
  }
  const routes = parseRoutes(virtualService);
  if (typeof routes === "string") return fail(routes);
  const total = routes.reduce((sum, route) => sum + route.weight, 0);
  if (total !== 100) return fail(`The route weights add up to ${total}. Istio route weights must add up to 100.`);
  const destinationRule = findDocument(yaml, "DestinationRule", "checkout");
  if (!destinationRule) return fail("Add a DestinationRule named checkout that defines the v1 and v2 subsets.");
  if (!/^\s*host:\s*["']?checkout\b/m.test(destinationRule)) return fail("Set host: checkout on the DestinationRule.");
  const subsets = [...destinationRule.matchAll(/-\s*name:\s*["']?([^\s"']+)["']?\s*\n\s*labels:\s*\n\s*version:\s*["']?([^\s"']+)/g)];
  for (const tag of [STABLE_TAG, GOOD_TAG]) {
    if (!subsets.some((match) => match[1] === tag && match[2] === tag)) {
      return fail(`Define subset ${tag} with labels version: ${tag} in the DestinationRule. Subsets map route names to pod labels.`);
    }
  }
  const subsetNames = subsets.map((match) => match[1]);
  const unknown = routes.find((route) => !subsetNames.includes(route.subset));
  if (unknown) {
    return fail(`The VirtualService routes to subset ${unknown.subset}, which the DestinationRule doesn't define. Requests would fail with 503 no healthy upstream.`);
  }
  const stable = routes.find((route) => route.subset === STABLE_TAG);
  if (!stable || stable.weight !== 100) {
    return fail("Start with 100% of checkout traffic on subset v1. The v2 canary gets its share in the canary release task.");
  }
  const mesh: MeshResources = {
    gateway: { name: GATEWAY_NAME, selector: ISTIO_EXTERNAL_GATEWAY, hosts: ["*"] },
    virtualService: { name: "checkout", host: "checkout", gateways: [GATEWAY_NAME], routes },
    destinationRule: { name: "checkout", host: "checkout", subsets: subsetNames },
    yaml,
    appliedAt: now,
  };
  return ok({ ...state, mesh });
}

/* ---------------------------------------------------------------------- */
/* Application Gateway for Containers                                     */
/* ---------------------------------------------------------------------- */

export interface CreateAgcInput {
  resourceGroup: string;
  name: string;
  frontendName: string;
  subnet: string;
  backend: string;
}

export const defaultAgcInput = (): CreateAgcInput => ({ resourceGroup: "", name: "", frontendName: "", subnet: AGC_SUBNET, backend: "" });

export function validateCreateAgc(state: AksShopState, input: CreateAgcInput): Array<[string, string]> {
  const errors: Array<[string, string]> = [];
  if (!input.resourceGroup) errors.push(["Basics", "Select a resource group."]);
  const name = input.name.trim();
  if (!name) errors.push(["Basics", "Enter a name."]);
  else if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,78}[a-zA-Z0-9_]?$/.test(name)) errors.push(["Basics", "Use up to 80 letters, numbers, periods, hyphens and underscores."]);
  else if (findGateway(state, name)) errors.push(["Basics", `${name} already exists.`]);
  if (!input.frontendName.trim()) errors.push(["Frontends", "Add a frontend. It gives the gateway its public URL."]);
  if (input.subnet !== AGC_SUBNET) {
    errors.push([
      "Association",
      "The association subnet must be delegated to Microsoft.ServiceNetworking/trafficControllers and can't hold AKS nodes. Choose subnet-agc.",
    ]);
  }
  if (!input.backend) errors.push(["Association", "Choose the backend that receives traffic from the frontend."]);
  return errors;
}

export function createAgc(state: AksShopState, input: CreateAgcInput, now: string): SimResult {
  const errors = validateCreateAgc(state, input);
  if (errors.length > 0) return fail(errors[0][1]);
  if (input.backend === ISTIO_BACKEND) {
    const cluster = findCluster(state, CLUSTER_NAME);
    if (!cluster?.istio?.externalIngress) {
      return fail(`The backend ${ISTIO_BACKEND} doesn't exist yet. On ${CLUSTER_NAME}, open Service mesh and turn on the external ingress gateway.`);
    }
  }
  const name = input.name.trim();
  const gateway: AppGatewayForContainers = {
    name,
    resourceGroup: input.resourceGroup,
    location: LOCATION,
    frontendName: input.frontendName.trim(),
    fqdn: agcFqdn(name),
    associationName: `as-${name}`,
    subnet: input.subnet,
    backend: input.backend,
    createdAt: now,
  };
  return ok({ ...state, gateways: [...state.gateways, gateway] });
}

/** Sends ten simulated requests to the frontend, split by the current weights. */
export function testFrontend(state: AksShopState, gatewayName: string, now: string): SimResult {
  const gateway = findGateway(state, gatewayName);
  if (!gateway) return fail(`${gatewayName} was not found.`);
  if (gateway.backend !== ISTIO_BACKEND) return fail(`${gateway.name} doesn't forward to the Istio ingress gateway, so requests can't reach checkout.`);
  if (!state.mesh) return fail("The ingress gateway returned 404: apply the Gateway and VirtualService on Service mesh first.");
  const candidate = state.canary.candidateTag;
  const canaryCount = Math.round(state.canary.candidateWeight / 10);
  const requests = Array.from({ length: 10 }, (_, index) => {
    const toCanary = candidate !== null && index >= 10 - canaryCount;
    const tag = toCanary ? (candidate as string) : state.canary.stableTag;
    const status = toCanary && tag === BROKEN_TAG && index % 2 === 0 ? 500 : 200;
    return { path: "/checkout", status, servedBy: `checkout ${tag}` };
  });
  return ok({ ...state, frontendTests: [{ at: now, requests }, ...state.frontendTests] });
}

/* ---------------------------------------------------------------------- */
/* Network policies, HPA and tests                                        */
/* ---------------------------------------------------------------------- */

export const NETWORK_POLICY_TEMPLATES: Record<NetworkPolicyKind, { name: string; label: string; yaml: string }> = {
  "default-deny": {
    name: "default-deny-ingress",
    label: "Default deny: block all ingress in shop",
    yaml: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny-ingress
  namespace: shop
spec:
  podSelector: {}
  policyTypes:
    - Ingress
`,
  },
  "allow-ingress-checkout": {
    name: "allow-ingress-to-checkout",
    label: "Allow Istio ingress to checkout:8080",
    yaml: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-ingress-to-checkout
  namespace: shop
spec:
  podSelector:
    matchLabels:
      app: checkout
  policyTypes:
    - Ingress
  ingress:
    - from:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: ${ISTIO_INGRESS_NAMESPACE}
      ports:
        - protocol: TCP
          port: 8080
`,
  },
  "allow-checkout-catalog": {
    name: "allow-checkout-to-catalog",
    label: "Allow checkout to catalog:8080",
    yaml: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-checkout-to-catalog
  namespace: shop
spec:
  podSelector:
    matchLabels:
      app: catalog
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: checkout
      ports:
        - protocol: TCP
          port: 8080
`,
  },
};

export interface ApplyPolicyInput {
  kind: NetworkPolicyKind;
  yaml: string;
}

export function applyNetworkPolicy(state: AksShopState, clusterName: string, input: ApplyPolicyInput, now: string): SimResult {
  const cluster = findCluster(state, clusterName);
  if (!cluster) return fail(`Cluster ${clusterName} was not found.`);
  if (cluster.networkPolicy === "none") {
    return fail(
      `${cluster.name} was created with Network policy: None. Kubernetes would store the policy, but nothing enforces it. Recreate the cluster with the Azure or Calico network policy engine.`,
    );
  }
  if (!findWorkload(state, "checkout")) return fail("Deploy the shop workloads before you restrict their traffic.");
  const yaml = input.yaml.trim();
  if (!yaml) return fail("Paste a network policy or choose a policy template.");
  if (!/kind:\s*NetworkPolicy\b/.test(yaml)) return fail("The manifest must have kind: NetworkPolicy.");
  if (!new RegExp(`namespace:\\s*${NAMESPACE}\\b`).test(yaml)) return fail(`Put the network policy in the ${NAMESPACE} namespace.`);
  const template = NETWORK_POLICY_TEMPLATES[input.kind];
  if (hasPolicy(state, input.kind)) return fail(`${template.name} is already applied.`);
  if (input.kind === "default-deny") {
    if (!/podSelector:\s*\{\s*\}/.test(yaml) || !/policyTypes:[\s\S]*?Ingress/.test(yaml) || /^\s*ingress:/m.test(yaml)) {
      return fail("A default-deny policy selects every pod with podSelector: {} and policyTypes: [Ingress], and has no ingress rules.");
    }
  } else if (input.kind === "allow-ingress-checkout") {
    if (!/app:\s*checkout\b/.test(yaml) || !/namespaceSelector:/.test(yaml) || !new RegExp(ISTIO_INGRESS_NAMESPACE).test(yaml) || !/port:\s*8080\b/.test(yaml)) {
      return fail(`This policy must select app: checkout, allow the ${ISTIO_INGRESS_NAMESPACE} namespace, and permit TCP port 8080.`);
    }
  } else if (!/app:\s*catalog\b/.test(yaml) || !/podSelector:[\s\S]*podSelector:/.test(yaml) || !/app:\s*checkout\b/.test(yaml) || !/port:\s*8080\b/.test(yaml)) {
    return fail("This policy must select app: catalog, allow pods with app: checkout, and permit TCP port 8080.");
  }
  const policy: NetworkPolicy = { name: template.name, namespace: NAMESPACE, kind: input.kind, yaml, createdAt: now };
  return ok({ ...state, networkPolicies: [...state.networkPolicies, policy] });
}

export interface HpaInput {
  minReplicas: number;
  maxReplicas: number;
  targetCpu: number;
}

export function saveHpa(state: AksShopState, input: HpaInput): SimResult {
  const checkout = findWorkload(state, "checkout");
  if (!checkout) return fail("Deploy checkout before you create its autoscaler.");
  if (!checkout.cpuRequest) return fail("The HPA measures CPU as a percentage of the request. Set resources.requests.cpu on checkout first.");
  if (!Number.isInteger(input.minReplicas) || input.minReplicas < 1) return fail("Minimum replicas must be a whole number of at least 1.");
  if (!Number.isInteger(input.maxReplicas) || input.maxReplicas < input.minReplicas || input.maxReplicas > 100) {
    return fail("Maximum replicas must be a whole number, at least the minimum and at most 100.");
  }
  if (!Number.isInteger(input.targetCpu) || input.targetCpu < 1 || input.targetCpu > 100) {
    return fail("Target CPU utilization must be a whole number from 1 to 100 percent.");
  }
  const current = Math.max(input.minReplicas, Math.min(input.maxReplicas, state.hpa?.currentReplicas ?? checkout.replicas));
  const hpa: Hpa = {
    name: "checkout",
    target: "Deployment/checkout",
    minReplicas: input.minReplicas,
    maxReplicas: input.maxReplicas,
    targetCpu: input.targetCpu,
    currentReplicas: current,
    currentCpu: state.hpa?.currentCpu ?? 18,
  };
  return ok({ ...state, hpa, loadTests: [] });
}

export function runLoadTest(state: AksShopState, now: string): SimResult {
  const hpa = state.hpa;
  if (!hpa) return fail("Create the checkout Horizontal Pod Autoscaler first, otherwise checkout stays at 2 pods under load.");
  if (state.gateways.length === 0) return fail("The load test sends traffic to the Application Gateway for Containers frontend. Create it first.");
  const observedCpu = 92;
  const before = hpa.minReplicas;
  const after = Math.min(hpa.maxReplicas, Math.max(before + 1, Math.ceil((before * observedCpu) / hpa.targetCpu)));
  const run: LoadTestRun = { at: now, observedCpu, beforeReplicas: before, afterReplicas: after, passed: after > before };
  return ok({
    ...state,
    hpa: { ...hpa, currentReplicas: after, currentCpu: Math.round((observedCpu * before) / after) },
    workloads: state.workloads.map((workload) => (workload.name === "checkout" ? { ...workload, replicas: after, readyReplicas: after } : workload)),
    loadTests: [run, ...state.loadTests],
  });
}

export function runPolicyTest(state: AksShopState, now: string): SimResult {
  if (!findWorkload(state, "checkout") || !findWorkload(state, "catalog")) return fail("Deploy catalog and checkout before testing their network paths.");
  const deny = hasPolicy(state, "default-deny");
  const ingress = hasPolicy(state, "allow-ingress-checkout");
  const catalog = hasPolicy(state, "allow-checkout-catalog");
  const result = (allowed: boolean) => (allowed ? "allowed" : "denied") as "allowed" | "denied";
  const checks: PolicyCheck[] = [
    {
      from: ISTIO_INGRESS_NAMESPACE,
      to: "checkout:8080",
      expected: "allowed",
      actual: result(!deny || ingress),
      explanation: ingress ? "allow-ingress-to-checkout admits the ingress gateway namespace on TCP 8080." : "Add the policy that allows the Istio ingress namespace to reach checkout.",
    },
    {
      from: "checkout",
      to: "catalog:8080",
      expected: "allowed",
      actual: result(!deny || catalog),
      explanation: catalog ? "allow-checkout-to-catalog admits checkout pods on TCP 8080." : "Add the policy that allows checkout pods to reach catalog.",
    },
    {
      from: "catalog",
      to: "checkout:8080",
      expected: "denied",
      actual: result(!deny),
      explanation: deny ? "default-deny-ingress blocks it. Only the ingress gateway may call checkout." : "Without a default deny, every pod can reach checkout.",
    },
    {
      from: ISTIO_INGRESS_NAMESPACE,
      to: "catalog:8080",
      expected: "denied",
      actual: result(!deny),
      explanation: deny ? "Catalog only admits checkout, so the edge can't skip checkout." : "Without a default deny, the edge can call catalog directly.",
    },
  ];
  const run: PolicyTestRun = { at: now, checks, passed: checks.every((check) => check.actual === check.expected) };
  return ok({ ...state, policyTests: [run, ...state.policyTests] });
}

/* ---------------------------------------------------------------------- */
/* Canary release                                                         */
/* ---------------------------------------------------------------------- */

export const candidateTags = (state: AksShopState) => {
  const cluster = findCluster(state, CLUSTER_NAME);
  return registryTags(attachedRegistry(state, cluster), "checkout").filter((tag) => tag !== state.canary.stableTag);
};

export interface ShiftTrafficInput {
  candidateTag: string;
  stableWeight: number;
  candidateWeight: number;
}

function setRoutes(mesh: MeshResources, stableTag: string, stableWeight: number, candidateTag: string | null, candidateWeight: number): MeshResources {
  const routes: RouteWeight[] = [{ subset: stableTag, weight: stableWeight }];
  if (candidateTag) routes.push({ subset: candidateTag, weight: candidateWeight });
  const subsets = [...new Set([...mesh.destinationRule.subsets, stableTag, ...(candidateTag ? [candidateTag] : [])])];
  return { ...mesh, virtualService: { ...mesh.virtualService, routes }, destinationRule: { ...mesh.destinationRule, subsets } };
}

export function shiftTraffic(state: AksShopState, input: ShiftTrafficInput, now: string): SimResult {
  const checkout = findWorkload(state, "checkout");
  if (!checkout) return fail("Deploy checkout before you shift traffic.");
  if (!state.mesh) return fail("Apply the Istio Gateway, VirtualService and DestinationRule on Service mesh first. Traffic weights live in the VirtualService.");
  const canary = state.canary;
  const tag = input.candidateTag;
  if (!tag) return fail("Choose the candidate image.");
  if (tag === canary.stableTag) return fail(`checkout:${tag} is already the stable version. Choose a newer tag as the candidate.`);
  if (!candidateTags(state).includes(tag)) return fail(`checkout:${tag} is not in the attached registry.`);
  if (canary.candidateTag && canary.candidateWeight > 0 && canary.candidateTag !== tag) {
    return fail(`checkout:${canary.candidateTag} is still receiving traffic. Promote it or let the analysis roll it back before you start another canary.`);
  }
  if (!Number.isInteger(input.stableWeight) || !Number.isInteger(input.candidateWeight) || input.stableWeight + input.candidateWeight !== 100) {
    return fail("The stable and canary weights must be whole numbers that add up to 100.");
  }
  if (input.candidateWeight < 1 || input.candidateWeight > 50) {
    return fail("Give the canary between 1% and 50% of traffic. Start small, like 10%, so a bad build only reaches a few shoppers. Use Promote for 100%.");
  }
  const registry = attachedRegistry(state, findCluster(state, CLUSTER_NAME))!;
  const name = `checkout-${tag}`;
  const candidate: Workload = {
    ...checkout,
    name,
    version: tag,
    replicas: 2,
    readyReplicas: 2,
    image: `${registry.loginServer}/checkout:${tag}`,
    createdAt: now,
  };
  const event: CanaryEvent = {
    kind: "shift",
    at: now,
    stableTag: canary.stableTag,
    candidateTag: tag,
    stableWeight: input.stableWeight,
    candidateWeight: input.candidateWeight,
    note: `Deployed ${name} and set the checkout VirtualService to ${input.stableWeight}% ${canary.stableTag}, ${input.candidateWeight}% ${tag}.`,
  };
  return ok({
    ...state,
    workloads: [...state.workloads.filter((item) => item.name !== name), candidate],
    mesh: setRoutes(state.mesh, canary.stableTag, input.stableWeight, tag, input.candidateWeight),
    canary: {
      ...canary,
      candidateTag: tag,
      stableWeight: input.stableWeight,
      candidateWeight: input.candidateWeight,
      lastAnalysis: null,
      history: [event, ...canary.history],
    },
  });
}

/** Runs the metric check. A failing candidate is rolled back automatically. */
export function runCanaryAnalysis(state: AksShopState, now: string): SimResult {
  const canary = state.canary;
  if (!canary.candidateTag || canary.candidateWeight === 0 || !state.mesh) {
    return fail("Shift a small share of traffic to a candidate first. The analysis compares the canary's errors with the 2% budget.");
  }
  const tag = canary.candidateTag;
  const broken = tag === BROKEN_TAG;
  const analysis: CanaryAnalysis = {
    at: now,
    candidateTag: tag,
    requests: 1200,
    errorRate: broken ? 7.8 : 0.3,
    p95LatencyMs: broken ? 1840 : 212,
    passed: !broken,
  };
  const base = { stableTag: canary.stableTag, candidateTag: tag, stableWeight: canary.stableWeight, candidateWeight: canary.candidateWeight };
  if (!broken) {
    const event: CanaryEvent = {
      ...base,
      kind: "analysis-passed",
      at: now,
      note: `Error rate ${analysis.errorRate}% is within the ${ERROR_BUDGET_PERCENT}% budget. ${tag} is ready to promote.`,
    };
    return ok({ ...state, canary: { ...canary, lastAnalysis: analysis, history: [event, ...canary.history] } });
  }
  const failed: CanaryEvent = {
    ...base,
    kind: "analysis-failed",
    at: now,
    errorRate: analysis.errorRate,
    note: `Error rate ${analysis.errorRate}% broke the ${ERROR_BUDGET_PERCENT}% budget (p95 ${analysis.p95LatencyMs} ms).`,
  };
  const rollback: CanaryEvent = {
    kind: "auto-rollback",
    at: now,
    stableTag: canary.stableTag,
    candidateTag: tag,
    stableWeight: 100,
    candidateWeight: 0,
    note: `Automatic rollback: the VirtualService sends 100% to ${canary.stableTag} again and checkout-${tag} was scaled to 0.`,
  };
  return ok({
    ...state,
    workloads: state.workloads.filter((item) => item.name !== `checkout-${tag}`),
    mesh: setRoutes(state.mesh, canary.stableTag, 100, null, 0),
    canary: {
      ...canary,
      candidateTag: null,
      stableWeight: 100,
      candidateWeight: 0,
      lastAnalysis: analysis,
      observedBrokenRollback: true,
      history: [rollback, failed, ...canary.history],
    },
  });
}

export function promoteCanary(state: AksShopState, now: string): SimResult {
  const canary = state.canary;
  if (!canary.candidateTag || canary.candidateWeight === 0 || !state.mesh) return fail("Shift traffic to a candidate and run the analysis before promoting.");
  const analysis = canary.lastAnalysis;
  if (!analysis || analysis.candidateTag !== canary.candidateTag || !analysis.passed) {
    return fail(`Run the canary analysis on ${canary.candidateTag} first. Only a candidate within the ${ERROR_BUDGET_PERCENT}% error budget can be promoted.`);
  }
  const tag = canary.candidateTag;
  const previous = canary.stableTag;
  const event: CanaryEvent = {
    kind: "promote",
    at: now,
    stableTag: tag,
    candidateTag: tag,
    stableWeight: 100,
    candidateWeight: 0,
    note: `Promoted checkout:${tag} to 100% of traffic. ${previous} stays deployed at 0% for a quick rollback.`,
  };
  return ok({
    ...state,
    mesh: setRoutes(state.mesh, tag, 100, previous, 0),
    canary: { ...canary, stableTag: tag, candidateTag: null, stableWeight: 100, candidateWeight: 0, history: [event, ...canary.history] },
  });
}

/* ---------------------------------------------------------------------- */
/* Tasks                                                                  */
/* ---------------------------------------------------------------------- */

function clusterHint(state: AksShopState): string | null {
  const registry = state.registries[0];
  if (!registry) {
    return `Open Container registries first and create a registry in ${dyn(RESOURCE_GROUP)}. The lab's pipeline pushes the catalog and checkout images into it (simulated).`;
  }
  if (registry.adminUser) {
    return `Turn off the admin user on ${dyn(registry.name)} (Access keys). The cluster pulls with its managed identity, so a shared admin password is not needed.`;
  }
  const cluster = findCluster(state, CLUSTER_NAME) ?? state.clusters[0];
  if (!cluster) return `Open Kubernetes services and choose + Create. Name the cluster ${dyn(CLUSTER_NAME)} in ${dyn(RESOURCE_GROUP)}.`;
  if (cluster.name !== CLUSTER_NAME || cluster.resourceGroup !== RESOURCE_GROUP) {
    return `Name the cluster ${dyn(CLUSTER_NAME)} in ${dyn(RESOURCE_GROUP)}. Delete ${dyn(cluster.name)} and create it again.`;
  }
  if (cluster.version !== KUBERNETES_VERSION) return `Use Kubernetes ${dyn(KUBERNETES_VERSION)}. Delete the cluster and create it again.`;
  if (cluster.nodePool.vmSize !== NODE_SIZE) return `Use ${dyn(NODE_SIZE)} nodes. The node size can't change on an existing pool, so delete the cluster and create it again.`;
  if (cluster.nodePool.nodeCount === 1) {
    return "One node is a single point of failure: when it reboots for an upgrade, every pod goes down. On Node pools, scale agentpool to 3 nodes.";
  }
  if (cluster.nodePool.nodeCount !== 3) return "On Node pools, scale agentpool to 3 nodes.";
  if (!isAzureCni(cluster.networkPlugin)) return "Use Azure CNI so pods get routable IPs that network policies and the gateway can use. Delete the cluster and create it again.";
  if (cluster.networkPolicy === "none") {
    return "Network policy is None, so policies would be ignored. Delete the cluster and create it again with the Azure or Calico network policy.";
  }
  if (cluster.identity !== "system-assigned") return "Use a system-assigned managed identity, so there is no secret to rotate. Delete the cluster and create it again.";
  if (!cluster.monitoring) return "Turn on Container insights (Azure Monitor) on the Monitoring tab. Delete the cluster and create it again.";
  if (!cluster.attachedRegistry) return "Attach your registry on the Integrations tab so the kubelet identity gets AcrPull. Delete the cluster and create it again.";
  return null;
}

function deployHint(state: AksShopState): string | null {
  if (clusterHint(state)) return "Finish creating the AKS cluster first.";
  const catalog = findWorkload(state, "catalog");
  const checkout = findWorkload(state, "checkout");
  if (!catalog || !checkout) return `On ${dyn(CLUSTER_NAME)}, open Kubernetes resources, choose Apply manifest and start from the manifest template.`;
  if (state.services.length < 2) return "Add the catalog and checkout Services on port 8080.";
  return null;
}

function meshHint(state: AksShopState): string | null {
  if (deployHint(state)) return "Deploy catalog and checkout first.";
  const istio = findCluster(state, CLUSTER_NAME)?.istio;
  if (!istio) return "Open Service mesh and choose Configure mesh to turn on the Istio add-on.";
  if (!istio.externalIngress) return "In Configure mesh, turn on the external ingress gateway.";
  if (!istio.injectedNamespaces.includes(NAMESPACE)) return "In Configure mesh, turn on sidecar injection for the shop namespace so catalog and checkout join the mesh.";
  if (!state.mesh) return "On Service mesh, choose Apply Istio resources and apply the Gateway, VirtualService and DestinationRule.";
  const gateway = state.gateways.find((item) => item.backend === ISTIO_BACKEND);
  if (!gateway) return "Open Application gateways, create an Application Gateway for Containers with a frontend, and point it at the Istio external ingress gateway.";
  return null;
}

function secureHint(state: AksShopState): string | null {
  if (meshHint(state)) return "Finish the mesh and ingress path first.";
  if (!hasPolicy(state, "default-deny")) return "On Network policies, choose Apply policy and apply the default-deny template.";
  if (!hasPolicy(state, "allow-ingress-checkout")) return "Apply the policy that allows the Istio ingress namespace to reach checkout on 8080.";
  if (!hasPolicy(state, "allow-checkout-catalog")) return "Apply the policy that allows checkout to reach catalog on 8080.";
  const hpa = state.hpa;
  if (!hpa) return "On Kubernetes resources, choose Create autoscaler for checkout.";
  if (hpa.minReplicas !== 2 || hpa.maxReplicas !== 10 || hpa.targetCpu !== 60) return "Set the checkout HPA to min 2, max 10 replicas and a 60% CPU target.";
  if (!state.loadTests[0]?.passed) return "Run Load test (simulated) on Kubernetes resources and watch checkout scale out.";
  if (!state.policyTests[0]?.passed) return "On Network policies, run Policy test (simulated) to prove only the intended paths are open.";
  return null;
}

function canaryHint(state: AksShopState): string | null {
  if (secureHint(state)) return "Finish the network policies and HPA first.";
  const canary = state.canary;
  if (!canary.observedBrokenRollback) {
    return "On Canary releases, choose Shift traffic with checkout:v3-broken at 10%, then run the analysis and watch the automatic rollback.";
  }
  if (canary.stableTag !== GOOD_TAG || canary.stableWeight !== 100) {
    return "Now shift 10% to checkout:v2, run the analysis, and choose Promote to send 100% to v2.";
  }
  return null;
}

export function kubernetesMicroservicesAzureTasks(state: AksShopState): LabTask[] {
  const cluster = clusterHint(state);
  const deploy = deployHint(state);
  const mesh = meshHint(state);
  const secure = secureHint(state);
  const canary = canaryHint(state);
  return [
    {
      id: "create-cluster",
      title: "Create the AKS cluster",
      detail: `First create a container registry in ${RESOURCE_GROUP} with the admin user off. Then in Kubernetes services choose + Create: ${CLUSTER_NAME} in ${RESOURCE_GROUP}, Kubernetes ${KUBERNETES_VERSION}, 3 nodes of ${NODE_SIZE}, Azure CNI with the Azure or Calico network policy, a system-assigned managed identity, Container insights on, and your registry attached.`,
      done: cluster === null,
      hint: cluster,
    },
    {
      id: "deploy-services",
      title: "Deploy the microservices",
      detail: `On ${CLUSTER_NAME}, open Kubernetes resources and choose Apply manifest. Deploy namespace shop with catalog and checkout: 2 replicas each, :v1 images from your registry (no :latest), readiness and liveness probes on /healthz, CPU and memory requests and limits, and a Service on 8080 for each. The cluster pulls with AcrPull on its managed identity.`,
      done: deploy === null,
      hint: deploy,
    },
    {
      id: "configure-mesh",
      title: "Enable the Istio mesh and ingress",
      detail: `On Service mesh, choose Configure mesh: turn on the Istio add-on, the external ingress gateway and sidecar injection for shop. Apply the Istio resources: Gateway ${GATEWAY_NAME}, a checkout VirtualService with 100% on v1, and a DestinationRule with subsets v1 and v2. Then create an Application Gateway for Containers whose frontend forwards to the Istio external ingress.`,
      done: mesh === null,
      hint: mesh,
    },
    {
      id: "secure-scale",
      title: "Secure east-west traffic and scale",
      detail: "On Network policies, choose Apply policy three times: default deny, Istio ingress to checkout:8080, and checkout to catalog:8080. On Kubernetes resources, create the checkout autoscaler with min 2, max 10 and 60% CPU. Run Load test (simulated) and Policy test (simulated).",
      done: secure === null,
      hint: secure,
    },
    {
      id: "canary-release",
      title: "Release a canary safely",
      detail: "On Canary releases, choose Shift traffic and send 10% to checkout:v3-broken (90/10). Run the analysis and watch the automatic rollback to v1. Then shift 10% to checkout:v2, run the analysis and Promote it to 100%.",
      done: canary === null,
      hint: canary,
    },
  ];
}

export function kubernetesMicroservicesAzureResources(state: AksShopState): ProjectResource[] {
  const cluster = findCluster(state, CLUSTER_NAME);
  const registry = attachedRegistry(state, cluster) ?? state.registries[0];
  const catalog = findWorkload(state, "catalog");
  const checkout = findWorkload(state, "checkout");
  const gateway = state.gateways.find((item) => item.backend === ISTIO_BACKEND);
  const hpa = state.hpa;
  const rollback = state.canary.history.find((event) => event.kind === "auto-rollback");
  const failed = state.canary.history.find((event) => event.kind === "analysis-failed");
  const pull = registry?.roleAssignments.find((assignment) => assignment.role === "AcrPull");
  return [
    {
      label: "AKS cluster",
      value: cluster
        ? `${cluster.name} (${cluster.resourceGroup}, Kubernetes ${cluster.version}, ${cluster.nodePool.nodeCount} x ${cluster.nodePool.vmSize}, ${NETWORK_PLUGIN_LABELS[cluster.networkPlugin]}, ${NETWORK_POLICY_LABELS[cluster.networkPolicy]} network policy, ${IDENTITY_LABELS[cluster.identity]}, Container insights ${cluster.monitoring ? "on" : "off"})`
        : "Not created",
    },
    {
      label: "Container registry",
      value: registry
        ? `${registry.loginServer} (${registry.sku}, admin user ${registry.adminUser ? "on" : "off"}${pull ? `, AcrPull for ${pull.principal}` : ""}); catalog: ${registryTags(registry, "catalog").join(", ")}; checkout: ${registryTags(registry, "checkout").join(", ")}`
        : "Not created",
    },
    {
      label: "Workloads",
      value:
        catalog && checkout
          ? `namespace shop: catalog ${catalog.readyReplicas}/${catalog.replicas} + Service, checkout ${checkout.readyReplicas}/${checkout.replicas} + Service (probes /healthz, requests ${checkout.cpuRequest}${checkout.memoryRequest ? `/${checkout.memoryRequest}` : ""}, limits ${checkout.cpuLimit}${checkout.memoryLimit ? `/${checkout.memoryLimit}` : ""}, sidecars ${checkout.sidecar ? "injected" : "off"})`
          : "No workloads applied",
    },
    {
      label: "Istio mesh and ingress",
      value:
        cluster?.istio && state.mesh
          ? `Istio add-on ${cluster.istio.revision}, external ingress gateway; Gateway ${state.mesh.gateway.name}, VirtualService checkout (${state.mesh.virtualService.routes.map((route) => `${route.subset} ${route.weight}%`).join(", ")}), DestinationRule subsets ${state.mesh.destinationRule.subsets.join(", ")}${gateway ? `; ${gateway.name} frontend ${gateway.frontendName} at ${frontendUrl(gateway)}` : ""}`
          : "Not configured",
    },
    {
      label: "Network policies and HPA",
      value: `${state.networkPolicies.length} policies (${state.networkPolicies.map((policy) => policy.name).join(", ") || "none"}); ${hpa ? `checkout HPA ${hpa.minReplicas}-${hpa.maxReplicas} at ${hpa.targetCpu}% CPU, ${hpa.currentReplicas} replicas after load test` : "no HPA"}; policy test ${state.policyTests[0]?.passed ? "passed" : "not passed"}`,
    },
    {
      label: "Canary release",
      value: `stable checkout:${state.canary.stableTag} at ${state.canary.stableWeight}%${rollback && failed ? `; automatic rollback: ${failed.candidateTag} at ${failed.candidateWeight}% had ${failed.errorRate}% errors, returned to ${rollback.stableTag}` : "; no rollback observed"}`,
    },
  ];
}
