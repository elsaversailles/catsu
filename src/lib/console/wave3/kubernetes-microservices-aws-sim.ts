import { dyn } from "../../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Amazon EKS, Amazon ECR, AWS App
 * Mesh, Elastic Load Balancing and Amazon VPC that the Kubernetes
 * microservices lab uses.
 *
 * The learner creates the shop EKS cluster, builds the catalog and checkout
 * images into ECR, applies Kubernetes manifests, wires an App Mesh ingress
 * path, locks down pod traffic with network policies, scales checkout with an
 * HPA, and finally proves a broken canary rolls back before promoting v2.
 * Every action is an explicit call, so tests and the console stay
 * deterministic.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const REGION = "us-east-1";
export const REGION_LABEL = "US East (N. Virginia)";
export const ECR_HOST = `${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com`;
export const CLUSTER_NAME = "shop";
export const KUBERNETES_VERSION = "1.32";
export const NAMESPACE = "shop";
export const MESH_NAME = "shop-mesh";
export const CATALOG_IMAGE = `${ECR_HOST}/catalog:v1`;
export const CHECKOUT_IMAGE = `${ECR_HOST}/checkout:v1`;
export const CATALOG_SERVICE_DNS = "catalog.shop.svc.cluster.local";
export const CHECKOUT_SERVICE_DNS = "checkout.shop.svc.cluster.local";
export const GATEWAY_NAME = "ingress-gw";
export const BROKEN_TAG = "v3-broken";
export const GOOD_TAG = "v2";
export const STABLE_TAG = "v1";
export const ERROR_BUDGET_PERCENT = 2;

export const VPC_ID = "vpc-0a1b2c3d4e5f6001";
export const PRIVATE_SUBNETS = [
  { id: "subnet-0a1b2c3d4e5f61001", az: "us-east-1a", cidr: "10.0.1.0/24", name: "shop-private-a" },
  { id: "subnet-0a1b2c3d4e5f61002", az: "us-east-1b", cidr: "10.0.2.0/24", name: "shop-private-b" },
] as const;
export const PUBLIC_SUBNETS = [
  { id: "subnet-0a1b2c3d4e5f62001", az: "us-east-1a", cidr: "10.0.101.0/24", name: "shop-public-a" },
  { id: "subnet-0a1b2c3d4e5f62002", az: "us-east-1b", cidr: "10.0.102.0/24", name: "shop-public-b" },
] as const;
export const ALL_SUBNETS = [...PRIVATE_SUBNETS, ...PUBLIC_SUBNETS];
export const PRIVATE_SUBNET_IDS = PRIVATE_SUBNETS.map((subnet) => subnet.id);

export const CLUSTER_ROLES = [
  {
    name: "eksClusterRole",
    arn: `arn:aws:iam::${ACCOUNT_ID}:role/eksClusterRole`,
    policies: ["AmazonEKSClusterPolicy"],
  },
  {
    name: "eksLegacyRole",
    arn: `arn:aws:iam::${ACCOUNT_ID}:role/eksLegacyRole`,
    policies: [],
  },
] as const;

export const KUBERNETES_VERSIONS = ["1.32", "1.31", "1.30"];

export type SimResult = { ok: true; state: KubeState } | { ok: false; error: string };
const ok = (state: KubeState): SimResult => ({ ok: true, state });
const fail = (error: string): SimResult => ({ ok: false, error });

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

export type EndpointAccess = "public-private" | "public" | "private";

export interface EksCluster {
  name: string;
  version: string;
  roleName: string;
  roleArn: string;
  /** True when AmazonEKSClusterPolicy is attached, directly or via Attach policy. */
  roleHasPolicy: boolean;
  vpcId: string;
  subnetIds: string[];
  endpointAccess: EndpointAccess;
  loggingApi: boolean;
  loggingAudit: boolean;
  status: "ACTIVE" | "CREATING";
  oidcProvider: string;
  createdAt: string;
}

export interface EcrImage {
  tag: string;
  digest: string;
  pushedAt: string;
  sizeMb: number;
  scanned: boolean;
}

export interface EcrRepository {
  name: string;
  scanOnPush: boolean;
  images: EcrImage[];
  createdAt: string;
}

export interface K8sDeployment {
  name: "catalog" | "checkout";
  namespace: string;
  replicas: number;
  readyReplicas: number;
  image: string;
  containerPort: number;
  readinessPath: string | null;
  livenessPath: string | null;
  cpuRequest: string | null;
  cpuLimit: string | null;
  createdAt: string;
}

export interface K8sService {
  name: "catalog" | "checkout";
  namespace: string;
  port: number;
  targetPort: number;
  clusterIP: string;
  createdAt: string;
}

export interface Mesh {
  name: string;
  createdAt: string;
}

export interface VirtualNode {
  meshName: string;
  name: string;
  dns: string;
  port: number;
  healthCheckPath: string;
  backends: string[];
  createdAt: string;
}

export type VirtualServiceProvider = "virtualNode" | "virtualRouter";

export interface VirtualService {
  meshName: string;
  name: string;
  providerType: VirtualServiceProvider;
  providerName: string;
  createdAt: string;
}

export interface VirtualRouteTarget {
  virtualNode: string;
  weight: number;
}

export interface VirtualRoute {
  name: string;
  matchPrefix: string;
  targets: VirtualRouteTarget[];
}

export interface VirtualRouter {
  meshName: string;
  name: string;
  routes: VirtualRoute[];
  createdAt: string;
}

export interface GatewayRoute {
  name: string;
  matchPrefix: string;
  targetVirtualService: string;
}

export interface VirtualGateway {
  meshName: string;
  name: string;
  namespace: string;
  listenerPort: number;
  scheme: "internet-facing" | "internal";
  gatewayRoutes: GatewayRoute[];
  createdAt: string;
}

export interface Alb {
  name: string;
  dnsName: string;
  scheme: "internet-facing" | "internal";
  targetGateway: string;
}

export type NetworkPolicyKind = "default-deny" | "allow-gateway-checkout" | "allow-checkout-catalog";

export interface NetworkPolicy {
  name: string;
  namespace: string;
  kind: NetworkPolicyKind;
  yaml: string;
  createdAt: string;
}

export interface Hpa {
  name: string;
  namespace: string;
  targetDeployment: string;
  minReplicas: number;
  maxReplicas: number;
  targetCpuUtilization: number;
  currentReplicas: number;
  currentCpuUtilization: number;
  createdAt: string;
}

export interface TrafficTestRun {
  at: string;
  beforeReplicas: number;
  afterReplicas: number;
  observedCpu: number;
  passed: boolean;
}

export interface PolicyTestCheck {
  from: string;
  to: string;
  expected: "allowed" | "denied";
  actual: "allowed" | "denied";
  explanation: string;
}

export interface PolicyTestRun {
  at: string;
  checks: PolicyTestCheck[];
  passed: boolean;
}

export type CanaryEventKind = "shift" | "load-test-passed" | "load-test-failed" | "rollback" | "promote";

export interface CanaryEvent {
  kind: CanaryEventKind;
  at: string;
  stableTag: string;
  candidateTag: string;
  stableWeight: number;
  candidateWeight: number;
  errorRate?: number;
  successRate?: number;
  note: string;
}

export interface CanaryLoadTest {
  at: string;
  candidateTag: string;
  requests: number;
  errorRate: number;
  successRate: number;
  passed: boolean;
}

export interface CanaryRelease {
  stableTag: string;
  candidateTag: string;
  stableWeight: number;
  candidateWeight: number;
  lastLoadTest: CanaryLoadTest | null;
  rollbackAvailable: boolean;
  /** True after a broken v3-broken canary was rolled back to v1. */
  observedBrokenRollback: boolean;
  history: CanaryEvent[];
}

export interface Vpc {
  id: string;
  name: string;
  cidr: string;
  subnets: Array<{ id: string; name: string; az: string; cidr: string; public: boolean }>;
}

export interface KubeState {
  clusters: EksCluster[];
  repositories: EcrRepository[];
  namespaces: string[];
  deployments: K8sDeployment[];
  services: K8sService[];
  meshes: Mesh[];
  virtualNodes: VirtualNode[];
  virtualServices: VirtualService[];
  virtualRouters: VirtualRouter[];
  virtualGateways: VirtualGateway[];
  loadBalancers: Alb[];
  networkPolicies: NetworkPolicy[];
  hpas: Hpa[];
  trafficTests: TrafficTestRun[];
  policyTests: PolicyTestRun[];
  canary: CanaryRelease;
  vpcs: Vpc[];
  lastManifest: string;
}

/* ---------------------------------------------------------------------- */
/* Deterministic ids                                                      */
/* ---------------------------------------------------------------------- */

function hashHex(seed: string, length: number): string {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619) >>> 0;
  }
  let out = "";
  for (let index = 0; out.length < length; index += 1) {
    hash = Math.imul(hash ^ (index + 0x9e), 16777619) >>> 0;
    hash = (hash ^ (hash >>> 13)) >>> 0;
    out += "0123456789abcdef"[hash % 16];
  }
  return out;
}

export const repositoryUri = (name: string) => `${ECR_HOST}/${name}`;
export const repositoryArn = (name: string) => `arn:aws:ecr:${REGION}:${ACCOUNT_ID}:repository/${name}`;
export const clusterArn = (name: string) => `arn:aws:eks:${REGION}:${ACCOUNT_ID}:cluster/${name}`;
export const oidcIssuer = (name: string) => `https://oidc.eks.${REGION}.amazonaws.com/id/${hashHex(`oidc:${name}`, 32).toUpperCase()}`;
export const albDnsName = (name: string) => `k8s-shop-${name}-${hashHex(`alb:${name}`, 10)}.${REGION}.elb.amazonaws.com`;

export function createInitialKubernetesMicroservicesAwsState(): KubeState {
  return {
    clusters: [],
    repositories: [],
    namespaces: [],
    deployments: [],
    services: [],
    meshes: [],
    virtualNodes: [],
    virtualServices: [],
    virtualRouters: [],
    virtualGateways: [],
    loadBalancers: [],
    networkPolicies: [],
    hpas: [],
    trafficTests: [],
    policyTests: [],
    canary: {
      stableTag: STABLE_TAG,
      candidateTag: GOOD_TAG,
      stableWeight: 100,
      candidateWeight: 0,
      lastLoadTest: null,
      rollbackAvailable: false,
      observedBrokenRollback: false,
      history: [],
    },
    vpcs: [
      {
        id: VPC_ID,
        name: "shop-vpc",
        cidr: "10.0.0.0/16",
        subnets: ALL_SUBNETS.map((subnet) => ({
          id: subnet.id,
          name: subnet.name,
          az: subnet.az,
          cidr: subnet.cidr,
          public: (PUBLIC_SUBNETS as readonly { id: string }[]).some((entry) => entry.id === subnet.id),
        })),
      },
    ],
    lastManifest: "",
  };
}

export const findCluster = (state: KubeState, name: string) => state.clusters.find((cluster) => cluster.name === name);
export const findRepository = (state: KubeState, name: string) => state.repositories.find((repo) => repo.name === name);
export const findDeployment = (state: KubeState, name: string) => state.deployments.find((deployment) => deployment.name === name);
export const findService = (state: KubeState, name: string) => state.services.find((service) => service.name === name);
export const findMesh = (state: KubeState, name: string) => state.meshes.find((mesh) => mesh.name === name);
export const findVirtualNode = (state: KubeState, name: string) => state.virtualNodes.find((node) => node.name === name);
export const findVirtualService = (state: KubeState, name: string) => state.virtualServices.find((service) => service.name === name);
export const findVirtualRouter = (state: KubeState, name: string) => state.virtualRouters.find((router) => router.name === name);
export const findVirtualGateway = (state: KubeState, name: string) => state.virtualGateways.find((gateway) => gateway.name === name);
export const findHpa = (state: KubeState, name: string) => state.hpas.find((hpa) => hpa.name === name);
export const hasPolicy = (state: KubeState, kind: NetworkPolicyKind) => state.networkPolicies.some((policy) => policy.kind === kind);
export const imageTags = (state: KubeState, repository: string) => findRepository(state, repository)?.images.map((image) => image.tag) ?? [];
export const hasImage = (state: KubeState, repository: string, tag: string) => imageTags(state, repository).includes(tag);

/* ---------------------------------------------------------------------- */
/* EKS cluster                                                            */
/* ---------------------------------------------------------------------- */

export interface CreateClusterInput {
  name: string;
  version: string;
  roleName: string;
  vpcId: string;
  subnetIds: string[];
  endpointAccess: EndpointAccess;
  loggingApi: boolean;
  loggingAudit: boolean;
}

export function createCluster(state: KubeState, input: CreateClusterInput, now: string): SimResult {
  const name = input.name.trim();
  if (!name) return fail("Enter a cluster name.");
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(name)) {
    return fail("The cluster name must start with a letter or number and contain only letters, numbers, hyphens and underscores.");
  }
  if (findCluster(state, name)) return fail(`A cluster named ${name} already exists in ${REGION}.`);
  if (!KUBERNETES_VERSIONS.includes(input.version)) return fail("Choose a supported Kubernetes version.");
  const role = CLUSTER_ROLES.find((entry) => entry.name === input.roleName);
  if (!role) return fail("Choose a cluster IAM role. EKS needs it to manage the control plane.");
  const vpc = state.vpcs.find((entry) => entry.id === input.vpcId);
  if (!vpc) return fail("Choose a VPC with at least two private subnets.");
  const privateSelected = input.subnetIds.filter((id) => vpc.subnets.some((subnet) => subnet.id === id && !subnet.public));
  if (privateSelected.length < 2) {
    return fail("Select at least two private subnets in different Availability Zones for the cluster's data plane.");
  }
  if (input.subnetIds.some((id) => !vpc.subnets.some((subnet) => subnet.id === id))) {
    return fail("One of the selected subnets does not belong to the selected VPC.");
  }
  const cluster: EksCluster = {
    name,
    version: input.version,
    roleName: role.name,
    roleArn: role.arn,
    roleHasPolicy: (role.policies as readonly string[]).includes("AmazonEKSClusterPolicy"),
    vpcId: input.vpcId,
    subnetIds: [...input.subnetIds],
    endpointAccess: input.endpointAccess,
    loggingApi: input.loggingApi,
    loggingAudit: input.loggingAudit,
    status: "CREATING",
    oidcProvider: oidcIssuer(name),
    createdAt: now,
  };
  return ok({ ...state, clusters: [...state.clusters, cluster] });
}

export function updateClusterLogging(state: KubeState, name: string, input: { api: boolean; audit: boolean }): SimResult {
  const cluster = findCluster(state, name);
  if (!cluster) return fail(`Cluster ${name} does not exist.`);
  return ok({
    ...state,
    clusters: state.clusters.map((entry) => (entry.name === name ? { ...entry, loggingApi: input.api, loggingAudit: input.audit } : entry)),
  });
}

export function updateClusterEndpoint(state: KubeState, name: string, endpointAccess: EndpointAccess): SimResult {
  const cluster = findCluster(state, name);
  if (!cluster) return fail(`Cluster ${name} does not exist.`);
  return ok({
    ...state,
    clusters: state.clusters.map((entry) => (entry.name === name ? { ...entry, endpointAccess } : entry)),
  });
}

/** Refresh on the cluster list: a cluster that was Creating is now Active. */
export function refreshClusters(state: KubeState): SimResult {
  if (!state.clusters.length) return fail("There are no clusters to refresh yet. Choose Create cluster first.");
  return ok({ ...state, clusters: state.clusters.map((entry) => ({ ...entry, status: "ACTIVE" as const })) });
}
/** Attaches AmazonEKSClusterPolicy to the selected cluster role. */
export function attachClusterPolicy(state: KubeState, name: string): SimResult {
  const cluster = findCluster(state, name);
  if (!cluster) return fail(`Cluster ${name} does not exist.`);
  if (cluster.roleHasPolicy) return fail(`${cluster.roleName} already has AmazonEKSClusterPolicy attached.`);
  return ok({
    ...state,
    clusters: state.clusters.map((entry) => (entry.name === name ? { ...entry, roleHasPolicy: true } : entry)),
  });
}

export const publicAccessOf = (cluster: EksCluster) => cluster.endpointAccess !== "private";
export const privateAccessOf = (cluster: EksCluster) => cluster.endpointAccess !== "public";
export const endpointLabel = (cluster: EksCluster) =>
  cluster.endpointAccess === "public-private" ? "Public and private" : cluster.endpointAccess === "private" ? "Private" : "Public";

/* ---------------------------------------------------------------------- */
/* ECR                                                                    */
/* ---------------------------------------------------------------------- */

const REPO_NAME = /^(?:[a-z0-9]+(?:[._-][a-z0-9]+)*\/)*[a-z0-9]+(?:[._-][a-z0-9]+)*$/;

export interface CreateRepositoryInput {
  name: string;
  scanOnPush: boolean;
}

export function createEcrRepository(state: KubeState, input: CreateRepositoryInput, now: string): SimResult {
  const name = input.name.trim();
  if (!name) return fail("Enter a repository name.");
  if (!REPO_NAME.test(name)) {
    return fail("The repository name can only contain lowercase letters, numbers, hyphens (-), underscores (.), periods and forward slashes (/), and must start with a letter or number.");
  }
  if (findRepository(state, name)) return fail(`A repository with name '${name}' already exists in the registry with id '${ACCOUNT_ID}'.`);
  return ok({
    ...state,
    repositories: [...state.repositories, { name, scanOnPush: input.scanOnPush, images: [], createdAt: now }],
  });
}

export function setRepositoryScanOnPush(state: KubeState, name: string, scanOnPush: boolean): SimResult {
  if (!findRepository(state, name)) return fail(`The repository with name '${name}' does not exist in the registry with id '${ACCOUNT_ID}'.`);
  return ok({
    ...state,
    repositories: state.repositories.map((repo) => (repo.name === name ? { ...repo, scanOnPush } : repo)),
  });
}

/** The simulated docker build and push. Checkout gets every release the canary needs. */
export function buildAndPushImages(state: KubeState, repository: string, now: string): SimResult {
  const repo = findRepository(state, repository);
  if (!repo) return fail(`Create the ${repository} repository before building its image.`);
  const tags = repository === "checkout" ? [STABLE_TAG, GOOD_TAG, BROKEN_TAG] : [STABLE_TAG];
  const images = tags.map((tag) => {
    const seed = `${repository}:${tag}:${now}`;
    return {
      tag,
      digest: `sha256:${hashHex(seed, 64)}`,
      pushedAt: now,
      sizeMb: 42 + (Number.parseInt(hashHex(seed, 3), 16) % 2500) / 100,
      scanned: repo.scanOnPush,
    };
  });
  return ok({
    ...state,
    repositories: state.repositories.map((entry) =>
      entry.name === repository
        ? {
            ...entry,
            images: [
              ...entry.images.filter((image) => !tags.includes(image.tag)),
              ...images,
            ],
          }
        : entry,
    ),
  });
}

/* ---------------------------------------------------------------------- */
/* Kubernetes manifests                                                   */
/* ---------------------------------------------------------------------- */

export function manifestTemplate(): string {
  return `apiVersion: v1
kind: Namespace
metadata:
  name: ${NAMESPACE}
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: catalog
  namespace: ${NAMESPACE}
spec:
  replicas: 2
  selector:
    matchLabels:
      app: catalog
  template:
    metadata:
      labels:
        app: catalog
    spec:
      containers:
        - name: catalog
          image: ${CATALOG_IMAGE}
          ports:
            - containerPort: 8080
---
apiVersion: v1
kind: Service
metadata:
  name: catalog
  namespace: ${NAMESPACE}
spec:
  selector:
    app: catalog
  ports:
    - port: 8080
      targetPort: 8080
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: checkout
  namespace: ${NAMESPACE}
spec:
  replicas: 2
  selector:
    matchLabels:
      app: checkout
  template:
    metadata:
      labels:
        app: checkout
    spec:
      containers:
        - name: checkout
          image: ${CHECKOUT_IMAGE}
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
            limits:
              cpu: 500m
---
apiVersion: v1
kind: Service
metadata:
  name: checkout
  namespace: ${NAMESPACE}
spec:
  selector:
    app: checkout
  ports:
    - port: 8080
      targetPort: 8080
`;
}

const documents = (yaml: string) => yaml.split(/^---\s*$/m).map((doc) => doc.trim()).filter(Boolean);

function findDocument(yaml: string, kind: string, name: string): string | undefined {
  return documents(yaml).find((doc) => new RegExp(`kind:\\s*${kind}\\b`).test(doc) && new RegExp(`metadata:[\\s\\S]*?name:\\s*${name}\\b`).test(doc));
}

function imageOf(doc: string): string | null {
  return doc.match(/image:\s*["']?([^\s"']+)/)?.[1] ?? null;
}

function checkDeployment(
  state: KubeState,
  yaml: string,
  name: "catalog" | "checkout",
  expectedImage: string,
): { ok: true; deployment: K8sDeployment } | { ok: false; error: string } {
  const failDeployment = (error: string): { ok: false; error: string } => ({ ok: false, error });
  const doc = findDocument(yaml, "Deployment", name);
  if (!doc) return failDeployment(`Add a Deployment named ${name} in the ${NAMESPACE} namespace.`);
  if (!new RegExp(`namespace:\\s*${NAMESPACE}\\b`).test(doc)) {
    return failDeployment(`Put the ${name} Deployment in the ${NAMESPACE} namespace.`);
  }
  const replicas = Number(doc.match(/replicas:\s*(\d+)/)?.[1] ?? "0");
  if (replicas !== 2) return failDeployment(`Set spec.replicas to 2 for the ${name} Deployment so one pod can keep serving during a rollout.`);
  const image = imageOf(doc);
  if (!image || image.includes(":latest")) {
    return failDeployment(`Use a pinned image tag for ${name}, for example ${expectedImage}. The :latest tag cannot be rolled back safely.`);
  }
  if (!image.startsWith(`${repositoryUri(name)}:`)) {
    return failDeployment(`The ${name} image must come from its ECR repository: ${expectedImage}.`);
  }
  const tag = image.slice(image.lastIndexOf(":") + 1);
  if (!hasImage(state, name, tag)) {
    return failDeployment(`Image ${image} has not been pushed. Create the ${name} ECR repository and choose Build & push (simulated) first.`);
  }
  return {
    ok: true,
    deployment: {
      name,
      namespace: NAMESPACE,
      replicas: 2,
      readyReplicas: 2,
      image,
      containerPort: 8080,
      readinessPath: null,
      livenessPath: null,
      cpuRequest: null,
      cpuLimit: null,
      createdAt: "",
    },
  };
}

export function applyManifest(state: KubeState, yaml: string, now: string): SimResult {
  const cluster = findCluster(state, CLUSTER_NAME);
  if (!cluster) return fail(`Create the ${CLUSTER_NAME} EKS cluster before applying workloads.`);
  if (cluster.status !== "ACTIVE") return fail(`The ${CLUSTER_NAME} cluster is still Creating. Choose Refresh until its status is Active, then apply the manifest.`);
  if (!yaml.trim()) return fail("Paste a Kubernetes manifest or choose Insert manifest template.");
  if (/image:\s*["']?[^\s"']*:latest\b/.test(yaml)) {
    return fail("The :latest image tag is not allowed here. Pin an ECR tag such as :v1 so the rollout is reproducible and can be rolled back.");
  }
  if (!findDocument(yaml, "Namespace", NAMESPACE)) {
    return fail(`Add a Namespace named ${NAMESPACE} so the workloads and network policies have a home.`);
  }
  const catalog = checkDeployment(state, yaml, "catalog", CATALOG_IMAGE);
  if (!catalog.ok) return catalog;
  const checkout = checkDeployment(state, yaml, "checkout", CHECKOUT_IMAGE);
  if (!checkout.ok) return checkout;
  const checkoutDoc = findDocument(yaml, "Deployment", "checkout")!;
  const hasReadiness = /readinessProbe:/.test(checkoutDoc) && /readinessProbe:[\s\S]*?path:\s*\/healthz\b/.test(checkoutDoc);
  const hasLiveness = /livenessProbe:/.test(checkoutDoc) && /livenessProbe:[\s\S]*?path:\s*\/healthz\b/.test(checkoutDoc);
  if (!hasReadiness || !hasLiveness) {
    return fail("The checkout Deployment needs readinessProbe and livenessProbe with httpGet path /healthz on port 8080. The template includes both.");
  }
  if (!/resources:[\s\S]*?requests:[\s\S]*?cpu:\s*100m\b/.test(checkoutDoc) || !/resources:[\s\S]*?limits:[\s\S]*?cpu:\s*500m\b/.test(checkoutDoc)) {
    return fail("Set checkout resources.requests.cpu to 100m and resources.limits.cpu to 500m so the scheduler and HPA have a CPU baseline.");
  }
  const catalogService = findDocument(yaml, "Service", "catalog");
  if (!catalogService || !/port:\s*8080\b/.test(catalogService)) {
    return fail("Add a Service named catalog in the shop namespace, exposing port 8080.");
  }
  const checkoutService = findDocument(yaml, "Service", "checkout");
  if (!checkoutService || !/port:\s*8080\b/.test(checkoutService)) {
    return fail("Add a Service named checkout in the shop namespace, exposing port 8080.");
  }
  const catalogDeployment: K8sDeployment = { ...catalog.deployment, createdAt: now };
  const checkoutDeployment: K8sDeployment = {
    ...checkout.deployment,
    readinessPath: "/healthz",
    livenessPath: "/healthz",
    cpuRequest: "100m",
    cpuLimit: "500m",
    createdAt: now,
  };
  const serviceFor = (name: "catalog" | "checkout"): K8sService => ({
    name,
    namespace: NAMESPACE,
    port: 8080,
    targetPort: 8080,
    clusterIP: `172.20.${name === "catalog" ? "10" : "20"}.10`,
    createdAt: now,
  });
  return ok({
    ...state,
    namespaces: [...new Set([...state.namespaces, NAMESPACE])],
    deployments: [
      ...state.deployments.filter((deployment) => deployment.name !== "catalog" && deployment.name !== "checkout"),
      catalogDeployment,
      checkoutDeployment,
    ],
    services: [
      ...state.services.filter((service) => service.name !== "catalog" && service.name !== "checkout"),
      serviceFor("catalog"),
      serviceFor("checkout"),
    ],
    lastManifest: yaml,
  });
}

/* ---------------------------------------------------------------------- */
/* App Mesh and ingress                                                   */
/* ---------------------------------------------------------------------- */

export function createMesh(state: KubeState, name: string, now: string): SimResult {
  const trimmed = name.trim();
  if (!trimmed) return fail("Enter a mesh name.");
  if (findMesh(state, trimmed)) return fail(`A mesh named ${trimmed} already exists.`);
  return ok({ ...state, meshes: [...state.meshes, { name: trimmed, createdAt: now }] });
}

export interface VirtualNodeInput {
  meshName: string;
  name: string;
  dns: string;
  port: number;
  healthCheckPath: string;
  backends: string[];
}

export function createVirtualNode(state: KubeState, input: VirtualNodeInput, now: string): SimResult {
  if (!findMesh(state, input.meshName)) return fail("Choose a mesh for the virtual node.");
  const name = input.name.trim();
  if (!name) return fail("Enter a virtual node name.");
  if (findVirtualNode(state, name)) return fail(`A virtual node named ${name} already exists.`);
  if (!input.dns.trim()) return fail("Enter the service discovery DNS name for the virtual node.");
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) return fail("The listener port must be between 1 and 65535.");
  if (!input.healthCheckPath.trim()) return fail("Enter the health check path, such as /healthz.");
  return ok({
    ...state,
    virtualNodes: [
      ...state.virtualNodes,
      {
        meshName: input.meshName,
        name,
        dns: input.dns.trim(),
        port: input.port,
        healthCheckPath: input.healthCheckPath.trim(),
        backends: [...input.backends],
        createdAt: now,
      },
    ],
  });
}

export interface VirtualServiceInput {
  meshName: string;
  name: string;
  providerType: VirtualServiceProvider;
  providerName: string;
}

export function createVirtualService(state: KubeState, input: VirtualServiceInput, now: string): SimResult {
  if (!findMesh(state, input.meshName)) return fail("Choose a mesh for the virtual service.");
  const name = input.name.trim();
  if (!name) return fail("Enter the virtual service name, such as catalog.shop.svc.cluster.local.");
  if (findVirtualService(state, name)) return fail(`A virtual service named ${name} already exists.`);
  if (!input.providerName.trim()) return fail("Enter the virtual node or virtual router that provides this service.");
  return ok({
    ...state,
    virtualServices: [...state.virtualServices, { meshName: input.meshName, name, providerType: input.providerType, providerName: input.providerName.trim(), createdAt: now }],
  });
}

export interface VirtualRouterInput {
  meshName: string;
  name: string;
  routeName: string;
  matchPrefix: string;
  targetVirtualNode: string;
  weight: number;
}

export function createVirtualRouter(state: KubeState, input: VirtualRouterInput, now: string): SimResult {
  if (!findMesh(state, input.meshName)) return fail("Choose a mesh for the virtual router.");
  const name = input.name.trim();
  if (!name) return fail("Enter a virtual router name.");
  if (findVirtualRouter(state, name)) return fail(`A virtual router named ${name} already exists.`);
  if (!input.routeName.trim()) return fail("Enter a route name.");
  if (!input.targetVirtualNode.trim()) return fail("Choose the virtual node that receives the route's traffic.");
  if (!Number.isInteger(input.weight) || input.weight < 1 || input.weight > 100) return fail("The route weight must be between 1 and 100.");
  const route: VirtualRoute = {
    name: input.routeName.trim(),
    matchPrefix: input.matchPrefix.trim() || "/",
    targets: [{ virtualNode: input.targetVirtualNode.trim(), weight: input.weight }],
  };
  return ok({
    ...state,
    virtualRouters: [...state.virtualRouters, { meshName: input.meshName, name, routes: [route], createdAt: now }],
  });
}

export interface VirtualGatewayInput {
  meshName: string;
  name: string;
  namespace: string;
  listenerPort: number;
  scheme: "internet-facing" | "internal";
  gatewayRouteName: string;
  matchPrefix: string;
  targetVirtualService: string;
}

export function createVirtualGateway(state: KubeState, input: VirtualGatewayInput, now: string): SimResult {
  if (!findMesh(state, input.meshName)) return fail("Create the mesh before adding a virtual gateway.");
  const name = input.name.trim();
  if (!name) return fail("Enter a virtual gateway name.");
  if (findVirtualGateway(state, name)) return fail(`A virtual gateway named ${name} already exists.`);
  if (!input.gatewayRouteName.trim()) return fail("Enter a gateway route name.");
  if (!input.targetVirtualService.trim()) return fail("Choose the virtual service that the gateway route exposes.");
  const gateway: VirtualGateway = {
    meshName: input.meshName,
    name,
    namespace: input.namespace.trim() || NAMESPACE,
    listenerPort: input.listenerPort,
    scheme: input.scheme,
    gatewayRoutes: [
      {
        name: input.gatewayRouteName.trim(),
        matchPrefix: input.matchPrefix.trim() || "/",
        targetVirtualService: input.targetVirtualService.trim(),
      },
    ],
    createdAt: now,
  };
  const alb: Alb = {
    name: `${name}-alb`,
    dnsName: albDnsName(name),
    scheme: input.scheme,
    targetGateway: name,
  };
  return ok({
    ...state,
    virtualGateways: [...state.virtualGateways, gateway],
    loadBalancers: [...state.loadBalancers.filter((entry) => entry.targetGateway !== name), alb],
  });
}

/* ---------------------------------------------------------------------- */
/* Network policies, HPA and tests                                        */
/* ---------------------------------------------------------------------- */

export const NETWORK_POLICY_TEMPLATES: Record<NetworkPolicyKind, { name: string; yaml: string }> = {
  "default-deny": {
    name: "default-deny-ingress",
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
  "allow-gateway-checkout": {
    name: "allow-gateway-to-checkout",
    yaml: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-gateway-to-checkout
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
              kubernetes.io/metadata.name: gateway
      ports:
        - protocol: TCP
          port: 8080
`,
  },
  "allow-checkout-catalog": {
    name: "allow-checkout-to-catalog",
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

export interface ApplyNetworkPolicyInput {
  kind: NetworkPolicyKind;
  yaml: string;
}

export function applyNetworkPolicy(state: KubeState, input: ApplyNetworkPolicyInput, now: string): SimResult {
  const yaml = input.yaml.trim();
  if (!yaml) return fail("Paste a network policy or choose a policy template.");
  if (!/kind:\s*NetworkPolicy\b/.test(yaml)) return fail("The manifest must have kind: NetworkPolicy.");
  if (!new RegExp(`namespace:\\s*${NAMESPACE}\\b`).test(yaml)) return fail(`Put the network policy in the ${NAMESPACE} namespace.`);
  if (hasPolicy(state, input.kind)) return fail(`The ${NETWORK_POLICY_TEMPLATES[input.kind].name} policy is already applied.`);
  if (input.kind === "default-deny") {
    if (!/podSelector:\s*\{\s*\}/.test(yaml) || !/policyTypes:[\s\S]*?Ingress/.test(yaml) || /^\s*ingress:\s*$/m.test(yaml)) {
      return fail("A default-deny policy selects every pod with podSelector: {} and policyTypes: [Ingress], with no allow rules.");
    }
  } else if (input.kind === "allow-gateway-checkout") {
    if (!/app:\s*checkout\b/.test(yaml) || !/namespaceSelector:/.test(yaml) || !/gateway\b/.test(yaml) || !/port:\s*8080\b/.test(yaml)) {
      return fail("The gateway allow policy must select app: checkout, allow the gateway namespace, and permit TCP port 8080.");
    }
  } else if (!/app:\s*catalog\b/.test(yaml) || !/podSelector:/.test(yaml) || !/app:\s*checkout\b/.test(yaml) || !/port:\s*8080\b/.test(yaml)) {
    return fail("The checkout-to-catalog allow policy must select app: catalog, allow pods with app: checkout, and permit TCP port 8080.");
  }
  const policy: NetworkPolicy = {
    name: NETWORK_POLICY_TEMPLATES[input.kind].name,
    namespace: NAMESPACE,
    kind: input.kind,
    yaml,
    createdAt: now,
  };
  return ok({ ...state, networkPolicies: [...state.networkPolicies, policy] });
}

export interface HpaInput {
  minReplicas: number;
  maxReplicas: number;
  targetCpuUtilization: number;
}

export function createOrUpdateHpa(state: KubeState, input: HpaInput, now: string): SimResult {
  if (!findDeployment(state, "checkout")) return fail("Apply the checkout Deployment before creating its autoscaler.");
  if (!Number.isInteger(input.minReplicas) || input.minReplicas < 1) return fail("Minimum replicas must be at least 1.");
  if (!Number.isInteger(input.maxReplicas) || input.maxReplicas < input.minReplicas || input.maxReplicas > 100) {
    return fail("Maximum replicas must be greater than or equal to minimum replicas.");
  }
  if (!Number.isInteger(input.targetCpuUtilization) || input.targetCpuUtilization < 1 || input.targetCpuUtilization > 100) {
    return fail("Target CPU utilization must be between 1 and 100 percent.");
  }
  const existing = findHpa(state, "checkout");
  const hpa: Hpa = {
    name: "checkout",
    namespace: NAMESPACE,
    targetDeployment: "checkout",
    minReplicas: input.minReplicas,
    maxReplicas: input.maxReplicas,
    targetCpuUtilization: input.targetCpuUtilization,
    currentReplicas: existing?.currentReplicas ?? 2,
    currentCpuUtilization: existing?.currentCpuUtilization ?? 22,
    createdAt: existing?.createdAt ?? now,
  };
  return ok({ ...state, hpas: [...state.hpas.filter((entry) => entry.name !== "checkout"), hpa] });
}

export function runTrafficTest(state: KubeState, now: string): SimResult {
  const hpa = findHpa(state, "checkout");
  if (!hpa) return fail("Create the checkout Horizontal Pod Autoscaler first.");
  const observedCpu = 92;
  const before = hpa.currentReplicas;
  const after = Math.min(hpa.maxReplicas, Math.max(before + 1, Math.ceil((before * observedCpu) / hpa.targetCpuUtilization)));
  const run: TrafficTestRun = {
    at: now,
    beforeReplicas: before,
    afterReplicas: after,
    observedCpu,
    passed: after > before,
  };
  return ok({
    ...state,
    hpas: state.hpas.map((entry) =>
      entry.name === "checkout"
        ? { ...entry, currentReplicas: after, currentCpuUtilization: Math.round((observedCpu * before) / after) }
        : entry,
    ),
    trafficTests: [run, ...state.trafficTests],
  });
}

export function runPolicyTest(state: KubeState, now: string): SimResult {
  const defaultDeny = hasPolicy(state, "default-deny");
  const gatewayAllow = hasPolicy(state, "allow-gateway-checkout");
  const catalogAllow = hasPolicy(state, "allow-checkout-catalog");
  const gatewayAllowed = defaultDeny && gatewayAllow;
  const catalogAllowed = defaultDeny && catalogAllow;
  const directDenied = defaultDeny;
  const checks: PolicyTestCheck[] = [
    {
      from: "gateway namespace",
      to: "checkout:8080",
      expected: "allowed",
      actual: gatewayAllowed ? "allowed" : "denied",
      explanation: gatewayAllow ? "allow-gateway-to-checkout permits the gateway namespace on TCP 8080." : "Add the gateway namespace to checkout allow policy.",
    },
    {
      from: "checkout",
      to: "catalog:8080",
      expected: "allowed",
      actual: catalogAllowed ? "allowed" : "denied",
      explanation: catalogAllow ? "allow-checkout-to-catalog permits checkout pods on TCP 8080." : "Add an ingress rule on catalog that allows checkout pods.",
    },
    {
      from: "catalog",
      to: "checkout:8080",
      expected: "denied",
      actual: directDenied ? "denied" : "allowed",
      explanation: directDenied
        ? "default-deny-ingress blocks catalog, and only the gateway namespace is allowed to checkout."
        : "Only the gateway namespace may reach checkout. Keep a default deny in the shop namespace.",
    },
  ];
  const run: PolicyTestRun = { at: now, checks, passed: checks.every((check) => check.actual === check.expected) };
  return ok({ ...state, policyTests: [run, ...state.policyTests] });
}

/* ---------------------------------------------------------------------- */
/* Canary release                                                         */
/* ---------------------------------------------------------------------- */

export function selectCanaryCandidate(state: KubeState, tag: string): SimResult {
  if (state.canary.candidateWeight > 0) return fail("Finish the current canary with Promote or Rollback before choosing another candidate.");
  if (!hasImage(state, "checkout", tag)) return fail(`Push checkout:${tag} with Build & push (simulated) first.`);
  if (tag === state.canary.stableTag) return fail(`The candidate must differ from stable checkout:${state.canary.stableTag}.`);
  return ok({ ...state, canary: { ...state.canary, candidateTag: tag, lastLoadTest: null, rollbackAvailable: false } });
}

export interface ShiftWeightsInput {
  stableWeight: number;
  candidateWeight: number;
}

export function shiftCanaryTraffic(state: KubeState, input: ShiftWeightsInput, now: string): SimResult {
  if (!findDeployment(state, "checkout")) return fail("Apply the checkout Deployment before shifting traffic.");
  if (!hasImage(state, "checkout", state.canary.candidateTag)) return fail("Build and push the candidate image before shifting traffic.");
  if (state.canary.candidateTag === state.canary.stableTag) return fail("Choose a candidate image that differs from the stable version.");
  if (!Number.isInteger(input.stableWeight) || !Number.isInteger(input.candidateWeight) || input.stableWeight + input.candidateWeight !== 100) {
    return fail("Stable and candidate weights must be whole numbers that add up to 100.");
  }
  if (input.stableWeight < 1 || input.stableWeight > 99 || input.candidateWeight < 1 || input.candidateWeight > 99) {
    return fail("A canary shift uses weights between 1 and 99 for both versions. Use Promote to send 100% to the candidate.");
  }
  const canary: CanaryRelease = {
    ...state.canary,
    stableWeight: input.stableWeight,
    candidateWeight: input.candidateWeight,
    lastLoadTest: null,
    rollbackAvailable: false,
    history: [
      {
        kind: "shift",
        at: now,
        stableTag: state.canary.stableTag,
        candidateTag: state.canary.candidateTag,
        stableWeight: input.stableWeight,
        candidateWeight: input.candidateWeight,
        note: `Shifted ${input.candidateWeight}% of checkout traffic to ${state.canary.candidateTag}.`,
      },
      ...state.canary.history,
    ],
  };
  return ok({ ...state, canary });
}

export function runCanaryLoadTest(state: KubeState, now: string): SimResult {
  const canary = state.canary;
  if (canary.candidateWeight === 0) return fail("Shift a small share of traffic to the candidate before running the load test.");
  const broken = canary.candidateTag === BROKEN_TAG;
  const errorRate = broken ? 8.6 : 0.2;
  const successRate = 100 - errorRate;
  const loadTest: CanaryLoadTest = { at: now, candidateTag: canary.candidateTag, requests: 1000, errorRate, successRate, passed: errorRate <= ERROR_BUDGET_PERCENT };
  const event: CanaryEvent = {
    kind: broken ? "load-test-failed" : "load-test-passed",
    at: now,
    stableTag: canary.stableTag,
    candidateTag: canary.candidateTag,
    stableWeight: canary.stableWeight,
    candidateWeight: canary.candidateWeight,
    errorRate,
    successRate,
    note: broken
      ? `Error rate ${errorRate}% is above the ${ERROR_BUDGET_PERCENT}% budget.`
      : `Error rate ${errorRate}% is within the ${ERROR_BUDGET_PERCENT}% budget.`,
  };
  if (!loadTest.passed) {
    const rollback: CanaryEvent = {
      kind: "rollback",
      at: now,
      stableTag: canary.stableTag,
      candidateTag: canary.candidateTag,
      stableWeight: 100,
      candidateWeight: canary.candidateWeight,
      errorRate,
      successRate,
      note: `Automatic rollback: ${canary.candidateTag} broke the ${ERROR_BUDGET_PERCENT}% error budget, so checkout:${canary.stableTag} is back to 100%.`,
    };
    return ok({
      ...state,
      canary: {
        ...canary,
        stableWeight: 100,
        candidateWeight: 0,
        lastLoadTest: loadTest,
        rollbackAvailable: false,
        observedBrokenRollback: canary.observedBrokenRollback || broken,
        history: [rollback, event, ...canary.history],
      },
    });
  }
  return ok({
    ...state,
    canary: {
      ...canary,
      lastLoadTest: loadTest,
      rollbackAvailable: true,
      history: [event, ...canary.history],
    },
  });
}

export function rollbackCanary(state: KubeState, now: string): SimResult {
  const canary = state.canary;
  if (canary.candidateWeight === 0) {
    return fail("No canary is taking traffic, so there is nothing to roll back. A candidate that breaks the error budget is rolled back automatically by the load test.");
  }
  const event: CanaryEvent = {
    kind: "rollback",
    at: now,
    stableTag: canary.stableTag,
    candidateTag: canary.candidateTag,
    stableWeight: 100,
    candidateWeight: canary.candidateWeight,
    errorRate: canary.lastLoadTest?.errorRate,
    successRate: canary.lastLoadTest?.successRate,
    note: `Manual rollback of ${canary.candidateTag}. checkout:${canary.stableTag} is back to 100%.`,
  };
  return ok({
    ...state,
    canary: {
      ...canary,
      stableWeight: 100,
      candidateWeight: 0,
      lastLoadTest: null,
      rollbackAvailable: false,
      history: [event, ...canary.history],
    },
  });
}

export function promoteCanary(state: KubeState, now: string): SimResult {
  const canary = state.canary;
  if (canary.candidateWeight === 0) return fail("Shift traffic to the candidate and run the load test before promoting it.");
  if (!canary.lastLoadTest || !canary.lastLoadTest.passed || canary.lastLoadTest.candidateTag !== canary.candidateTag) {
    return fail("Run a load test that passes the 2% error budget before promoting the candidate.");
  }
  const promotedTag = canary.candidateTag;
  const event: CanaryEvent = {
    kind: "promote",
    at: now,
    stableTag: promotedTag,
    candidateTag: promotedTag,
    stableWeight: 100,
    candidateWeight: 0,
    note: `Promoted checkout:${promotedTag} to 100% of traffic.`,
  };
  return ok({
    ...state,
    canary: {
      ...canary,
      stableTag: promotedTag,
      stableWeight: 100,
      candidateWeight: 0,
      rollbackAvailable: false,
      history: [event, ...canary.history],
    },
  });
}

/** One-click setup of the broken-candidate experiment. */
export function tryBrokenCanary(state: KubeState, now: string): SimResult {
  if (!hasImage(state, "checkout", BROKEN_TAG)) return fail("Push checkout:v3-broken with Build & push (simulated) first.");
  if (state.canary.candidateWeight > 0) return fail("Finish the current canary with Promote or Rollback first.");
  const canary: CanaryRelease = {
    ...state.canary,
    stableTag: STABLE_TAG,
    candidateTag: BROKEN_TAG,
    stableWeight: 90,
    candidateWeight: 10,
    lastLoadTest: null,
    rollbackAvailable: false,
    history: [
      {
        kind: "shift",
        at: now,
        stableTag: STABLE_TAG,
        candidateTag: BROKEN_TAG,
        stableWeight: 90,
        candidateWeight: 10,
        note: "Shortcut: shifted 10% of checkout traffic to the deliberately broken v3-broken image.",
      },
      ...state.canary.history,
    ],
  };
  return ok({ ...state, canary });
}

/* ---------------------------------------------------------------------- */
/* Task evaluation                                                        */
/* ---------------------------------------------------------------------- */

function clusterHint(state: KubeState): string | null {
  const cluster = findCluster(state, CLUSTER_NAME) ?? state.clusters[0];
  if (!cluster) return "Open Amazon EKS, choose Clusters, then Create cluster. Name it shop, use Kubernetes 1.32 and the eksClusterRole IAM role.";
  if (cluster.name !== CLUSTER_NAME) return `Name the cluster ${dyn(CLUSTER_NAME)}, not ${dyn(cluster.name)}.`;
  if (cluster.status !== "ACTIVE") return "The cluster is Creating. Choose Refresh on the cluster page until its status is Active.";
  if (cluster.version !== KUBERNETES_VERSION) return `Create the cluster with Kubernetes ${dyn(KUBERNETES_VERSION)}, not ${dyn(cluster.version)}.`;
  if (!cluster.roleHasPolicy) {
    return `The IAM role ${dyn(cluster.roleName)} is missing AmazonEKSClusterPolicy. Attach the policy, or recreate the cluster with eksClusterRole.`;
  }
  if (!cluster.loggingApi || !cluster.loggingAudit) return "Turn on API and audit control plane logging in the cluster's Logging section.";
  if (!privateAccessOf(cluster)) {
    return "The API server endpoint is public only. Edit networking and enable private access so the worker nodes can reach the control plane privately.";
  }
  return null;
}

function deploymentHint(state: KubeState): string | null {
  if (!findCluster(state, CLUSTER_NAME)) return "Create the shop EKS cluster first.";
  const catalogRepo = findRepository(state, "catalog");
  const checkoutRepo = findRepository(state, "checkout");
  if (!catalogRepo || !checkoutRepo) return "In ECR, create the catalog and checkout repositories with Scan on push turned on.";
  if (!catalogRepo.scanOnPush || !checkoutRepo.scanOnPush) return "Turn on Scan on push for both ECR repositories so every image is checked for vulnerabilities.";
  if (!hasImage(state, "catalog", STABLE_TAG) || !hasImage(state, "checkout", STABLE_TAG)) {
    return "Open each ECR repository and choose Build & push (simulated). Checkout gets v1, v2 and v3-broken.";
  }
  if (!hasImage(state, "checkout", GOOD_TAG) || !hasImage(state, "checkout", BROKEN_TAG)) {
    return "Run Build & push (simulated) on checkout again so v2 and v3-broken are available for the canary.";
  }
  const catalog = findDeployment(state, "catalog");
  const checkout = findDeployment(state, "checkout");
  if (!catalog || !checkout) return "Open the shop cluster's Workloads page and choose Apply manifest. Start from the manifest template.";
  if (catalog.image !== CATALOG_IMAGE || checkout.image !== CHECKOUT_IMAGE) return "Use catalog:v1 and checkout:v1 from your ECR repositories in the Deployments.";
  if (catalog.readyReplicas !== 2 || checkout.readyReplicas !== 2 || catalog.replicas !== 2 || checkout.replicas !== 2) {
    return "Both Deployments need 2 ready replicas.";
  }
  if (!findService(state, "catalog") || !findService(state, "checkout")) return "Add a Service for catalog and checkout, each exposing port 8080.";
  if (checkout.readinessPath !== "/healthz" || checkout.livenessPath !== "/healthz") {
    return "Add readiness and liveness probes on /healthz to the checkout container.";
  }
  if (checkout.cpuRequest !== "100m" || checkout.cpuLimit !== "500m") {
    return "Set checkout resources requests to cpu 100m and limits to cpu 500m.";
  }
  return null;
}

function meshHint(state: KubeState): string | null {
  if (deploymentHint(state)) return "Deploy the catalog and checkout workloads first.";
  if (!findMesh(state, MESH_NAME)) return "Open Configuration > Meshes and create a mesh named shop-mesh.";
  const catalogNode = findVirtualNode(state, "catalog-vn");
  const checkoutNode = findVirtualNode(state, "checkout-vn");
  if (!catalogNode || !checkoutNode) return "Create virtual nodes catalog-vn and checkout-vn with DNS service discovery, listener port 8080 and /healthz health checks.";
  if (catalogNode.dns !== CATALOG_SERVICE_DNS || checkoutNode.dns !== CHECKOUT_SERVICE_DNS) {
    return "Use the cluster DNS names catalog.shop.svc.cluster.local and checkout.shop.svc.cluster.local on the virtual nodes.";
  }
  if (catalogNode.port !== 8080 || checkoutNode.port !== 8080 || catalogNode.healthCheckPath !== "/healthz" || checkoutNode.healthCheckPath !== "/healthz") {
    return "Both virtual nodes need listener port 8080 and a health check path of /healthz.";
  }
  if (!checkoutNode.backends.includes(CATALOG_SERVICE_DNS)) {
    return "Add catalog.shop.svc.cluster.local as a backend of checkout-vn so checkout can call catalog through the mesh.";
  }
  const catalogService = findVirtualService(state, CATALOG_SERVICE_DNS);
  const checkoutService = findVirtualService(state, CHECKOUT_SERVICE_DNS);
  if (!catalogService || !checkoutService) return "Create the virtual services catalog.shop.svc.cluster.local and checkout.shop.svc.cluster.local.";
  if (catalogService.providerType !== "virtualNode" || catalogService.providerName !== "catalog-vn") {
    return "Point the catalog virtual service at the catalog-vn virtual node.";
  }
  if (checkoutService.providerType !== "virtualRouter" || checkoutService.providerName !== "checkout-router") {
    return "Point the checkout virtual service at the checkout-router virtual router.";
  }
  const router = findVirtualRouter(state, "checkout-router");
  const route = router?.routes.find((entry) => entry.name === "checkout-v1");
  if (!route || !route.targets.some((target) => target.virtualNode === "checkout-vn" && target.weight === 100)) {
    return "Create checkout-router with a checkout-v1 route that sends 100% of traffic to checkout-vn.";
  }
  const gateway = findVirtualGateway(state, GATEWAY_NAME);
  if (!gateway) return "On the Meshes page, choose Create virtual gateway. Name it ingress-gw and expose checkout through an internet-facing load balancer.";
  if (gateway.scheme !== "internet-facing") return "Make ingress-gw internet-facing so the ALB has a public DNS name.";
  if (!gateway.gatewayRoutes.some((entry) => entry.targetVirtualService === CHECKOUT_SERVICE_DNS)) {
    return "Add a gateway route on ingress-gw that forwards to checkout.shop.svc.cluster.local.";
  }
  if (!state.loadBalancers.some((alb) => alb.targetGateway === GATEWAY_NAME && alb.scheme === "internet-facing")) {
    return "Create the internet-facing ALB for ingress-gw.";
  }
  return null;
}

function secureScaleHint(state: KubeState): string | null {
  if (meshHint(state)) return "Finish the mesh and ingress path first.";
  if (!hasPolicy(state, "default-deny")) return "On Network policies, choose Apply policy and apply the default-deny ingress template for the shop namespace.";
  if (!hasPolicy(state, "allow-gateway-checkout")) return "Apply the policy that allows the gateway namespace to reach checkout on TCP 8080.";
  if (!hasPolicy(state, "allow-checkout-catalog")) return "Apply the policy that allows checkout pods to reach catalog on TCP 8080.";
  const hpa = findHpa(state, "checkout");
  if (!hpa) return "On Workloads, open Horizontal Pod Autoscalers and create the checkout HPA.";
  if (hpa.minReplicas !== 2 || hpa.maxReplicas !== 10 || hpa.targetCpuUtilization !== 60) {
    return "Set the checkout HPA to min 2, max 10 replicas and a 60% CPU target.";
  }
  if (!state.trafficTests[0]?.passed) return "Run Traffic test (simulated) and watch checkout scale out.";
  if (!state.policyTests[0]?.passed) return "Run Policy test (simulated) to verify the gateway and checkout paths and the denied catalog path.";
  return null;
}

function canaryHint(state: KubeState): string | null {
  if (secureScaleHint(state)) return "Finish the network policies and HPA first.";
  const canary = state.canary;
  if (!canary.observedBrokenRollback) {
    if (!hasImage(state, "checkout", BROKEN_TAG)) return "Build and push the checkout v3-broken image, then use Try v3-broken.";
    return "Choose Try v3-broken, then Run load test. Watch the broken candidate break the error budget and roll back automatically before you promote v2.";
  }
  if (canary.stableTag !== GOOD_TAG || canary.stableWeight !== 100 || canary.candidateWeight !== 0) {
    return "Now choose checkout:v2 as the candidate, shift 10% to it, run the load test and choose Promote to send 100% to v2.";
  }
  return null;
}

export function kubernetesMicroservicesAwsTasks(state: KubeState): LabTask[] {
  const cluster = clusterHint(state);
  const deploy = deploymentHint(state);
  const mesh = meshHint(state);
  const secure = secureScaleHint(state);
  const canary = canaryHint(state);
  return [
    {
      id: "create-cluster",
      title: "Create the EKS cluster",
      detail: `In Amazon EKS, open Clusters and choose Create cluster. Choose Refresh until the cluster is Active. Name it ${CLUSTER_NAME}, use Kubernetes ${KUBERNETES_VERSION}, choose eksClusterRole with AmazonEKSClusterPolicy, select the two private subnets, keep Public and private endpoint access, and enable API and audit control plane logging. The OIDC provider is created with the cluster.`,
      done: cluster === null,
      hint: cluster,
    },
    {
      id: "deploy-services",
      title: "Deploy the microservices",
      detail: `In ECR, create catalog and checkout with Scan on push, then use Build & push (simulated). In EKS Workloads, choose Apply manifest and start from the template: namespace shop, catalog and checkout Deployments with 2 replicas and ECR :v1 images, Services on 8080, checkout readiness/liveness probes on /healthz, and CPU requests 100m with limits 500m.`,
      done: deploy === null,
      hint: deploy,
    },
    {
      id: "configure-mesh",
      title: "Connect the mesh and ingress",
      detail: `On the Meshes page, create ${MESH_NAME}, virtual nodes catalog-vn and checkout-vn (DNS discovery, listener 8080, health checks, catalog as a checkout backend), the two cluster-local virtual services, and checkout-router with a checkout-v1 route at 100%. Then choose Create virtual gateway to add ${GATEWAY_NAME} with a gateway route to checkout through an internet-facing ALB.`,
      done: mesh === null,
      hint: mesh,
    },
    {
      id: "secure-scale",
      title: "Secure east-west traffic and scale",
      detail: "On Network policies, apply default-deny ingress, allow the gateway namespace to checkout:8080, and allow checkout to catalog:8080. On Workloads, create the checkout HPA with min 2, max 10 and 60% CPU. Run Traffic test (simulated), then Policy test (simulated) to prove only the intended paths are open.",
      done: secure === null,
      hint: secure,
    },
    {
      id: "canary-release",
      title: "Release a canary safely",
      detail: "On Canary releases, first use Try v3-broken: shift 10% to the broken checkout image and run the load test. Watch the automatic rollback when the error rate breaks the 2% budget. Then choose checkout:v2, shift 10%, run the load test and Promote to 100%. The task needs both the broken rollback and the final v2 promotion.",
      done: canary === null,
      hint: canary,
    },
  ];
}

export function kubernetesMicroservicesAwsResources(state: KubeState): ProjectResource[] {
  const cluster = findCluster(state, CLUSTER_NAME);
  const catalog = findDeployment(state, "catalog");
  const checkout = findDeployment(state, "checkout");
  const gateway = findVirtualGateway(state, GATEWAY_NAME);
  const alb = state.loadBalancers.find((entry) => entry.targetGateway === GATEWAY_NAME);
  const hpa = findHpa(state, "checkout");
  const rollback = state.canary.history.find((event) => event.kind === "rollback" && event.candidateTag === BROKEN_TAG);
  const tags = (repository: string) => imageTags(state, repository).join(", ") || "no images";
  return [
    {
      label: "EKS cluster",
      value: cluster
        ? `${cluster.name} (Kubernetes ${cluster.version}, ${endpointLabel(cluster)} endpoint, API ${cluster.loggingApi ? "on" : "off"}, audit ${cluster.loggingAudit ? "on" : "off"}, OIDC ${cluster.oidcProvider})`
        : "Not created",
    },
    {
      label: "ECR images",
      value: `catalog: ${tags("catalog")}; checkout: ${tags("checkout")}`,
    },
    {
      label: "Workloads",
      value:
        catalog && checkout
          ? `namespace shop: catalog ${catalog.readyReplicas}/${catalog.replicas} ready + Service; checkout ${checkout.readyReplicas}/${checkout.replicas} ready + Service (probes ${checkout.readinessPath}, requests ${checkout.cpuRequest}, limits ${checkout.cpuLimit})`
          : "No workloads applied",
    },
    {
      label: "Mesh and ingress",
      value: gateway && alb
        ? `${MESH_NAME}: virtual nodes catalog-vn/checkout-vn, virtual services catalog/checkout, checkout-router; ${GATEWAY_NAME} -> ${alb.dnsName} (${alb.scheme})`
        : "Not connected",
    },
    {
      label: "Network policies and HPA",
      value: `${state.networkPolicies.length} policies (${state.networkPolicies.map((policy) => policy.name).join(", ") || "none"}); ${hpa ? `checkout HPA ${hpa.minReplicas}-${hpa.maxReplicas} at ${hpa.targetCpuUtilization}% CPU, ${hpa.currentReplicas} replicas after traffic test` : "no HPA"}`,
    },
    {
      label: "Canary release",
      value: `stable checkout:${state.canary.stableTag} at ${state.canary.stableWeight}%${rollback ? `; rollback proof: ${rollback.candidateTag} at ${rollback.candidateWeight}% had ${rollback.errorRate}% errors, returned to checkout:v1` : "; no broken rollback observed"}`,
    },
  ];
}