import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  applyManifest,
  applyNetworkPolicy,
  attachClusterPolicy,
  buildAndPushImages,
  CATALOG_SERVICE_DNS,
  CHECKOUT_SERVICE_DNS,
  createCluster,
  createEcrRepository,
  createInitialKubernetesMicroservicesAwsState,
  createMesh,
  createOrUpdateHpa,
  createVirtualGateway,
  createVirtualNode,
  createVirtualRouter,
  createVirtualService,
  findCluster,
  findHpa,
  findVirtualGateway,
  kubernetesMicroservicesAwsResources,
  kubernetesMicroservicesAwsTasks,
  manifestTemplate,
  MESH_NAME,
  NETWORK_POLICY_TEMPLATES,
  PRIVATE_SUBNET_IDS,
  promoteCanary,
  refreshClusters,
  rollbackCanary,
  runCanaryLoadTest,
  runPolicyTest,
  runTrafficTest,
  selectCanaryCandidate,
  shiftCanaryTraffic,
  tryBrokenCanary,
  updateClusterEndpoint,
  updateClusterLogging,
  VPC_ID,
  type KubeState,
  type SimResult,
} from "./kubernetes-microservices-aws-sim";

const now = "2026-01-01T10:00:00.000Z";

function ok(result: SimResult): KubeState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
function error(result: SimResult): string {
  if (result.ok) throw new Error("Expected the action to fail");
  return result.error;
}
const task = (state: KubeState, id: string) => kubernetesMicroservicesAwsTasks(state).find((entry) => entry.id === id)!;

function withCluster(state: KubeState, overrides: Partial<Parameters<typeof createCluster>[1]> = {}): KubeState {
  return ok(refreshClusters(createdCluster(state, overrides)));
}
function createdCluster(state: KubeState, overrides: Partial<Parameters<typeof createCluster>[1]> = {}): KubeState {
  return ok(
    createCluster(
      state,
      {
        name: "shop",
        version: "1.32",
        roleName: "eksClusterRole",
        vpcId: VPC_ID,
        subnetIds: [...PRIVATE_SUBNET_IDS],
        endpointAccess: "public-private",
        loggingApi: true,
        loggingAudit: true,
        ...overrides,
      },
      now,
    ),
  );
}

function withRepositories(state: KubeState): KubeState {
  let next = ok(createEcrRepository(state, { name: "catalog", scanOnPush: true }, now));
  next = ok(createEcrRepository(next, { name: "checkout", scanOnPush: true }, now));
  next = ok(buildAndPushImages(next, "catalog", now));
  next = ok(buildAndPushImages(next, "checkout", now));
  return next;
}

function withWorkloads(state: KubeState): KubeState {
  return ok(applyManifest(withRepositories(state), manifestTemplate(), now));
}

function withMesh(state: KubeState): KubeState {
  let next = ok(createMesh(state, MESH_NAME, now));
  next = ok(
    createVirtualNode(
      next,
      { meshName: MESH_NAME, name: "catalog-vn", dns: CATALOG_SERVICE_DNS, port: 8080, healthCheckPath: "/healthz", backends: [] },
      now,
    ),
  );
  next = ok(
    createVirtualNode(
      next,
      {
        meshName: MESH_NAME,
        name: "checkout-vn",
        dns: CHECKOUT_SERVICE_DNS,
        port: 8080,
        healthCheckPath: "/healthz",
        backends: [CATALOG_SERVICE_DNS],
      },
      now,
    ),
  );
  next = ok(createVirtualService(next, { meshName: MESH_NAME, name: CATALOG_SERVICE_DNS, providerType: "virtualNode", providerName: "catalog-vn" }, now));
  next = ok(createVirtualService(next, { meshName: MESH_NAME, name: CHECKOUT_SERVICE_DNS, providerType: "virtualRouter", providerName: "checkout-router" }, now));
  next = ok(
    createVirtualRouter(
      next,
      { meshName: MESH_NAME, name: "checkout-router", routeName: "checkout-v1", matchPrefix: "/", targetVirtualNode: "checkout-vn", weight: 100 },
      now,
    ),
  );
  next = ok(
    createVirtualGateway(
      next,
      {
        meshName: MESH_NAME,
        name: "ingress-gw",
        namespace: "shop",
        listenerPort: 8080,
        scheme: "internet-facing",
        gatewayRouteName: "checkout-route",
        matchPrefix: "/",
        targetVirtualService: CHECKOUT_SERVICE_DNS,
      },
      now,
    ),
  );
  return next;
}

function withPoliciesAndHpa(state: KubeState): KubeState {
  let next = state;
  for (const kind of ["default-deny", "allow-gateway-checkout", "allow-checkout-catalog"] as const) {
    next = ok(applyNetworkPolicy(next, { kind, yaml: NETWORK_POLICY_TEMPLATES[kind].yaml }, now));
  }
  next = ok(createOrUpdateHpa(next, { minReplicas: 2, maxReplicas: 10, targetCpuUtilization: 60 }, now));
  next = ok(runTrafficTest(next, now));
  next = ok(runPolicyTest(next, now));
  return next;
}

describe("EKS cluster", () => {
  it("creates shop with 1.32, a policy-bearing role, private endpoint and logging", () => {
    const state = withCluster(createInitialKubernetesMicroservicesAwsState());
    const cluster = findCluster(state, "shop")!;
    expect(cluster.version).toBe("1.32");
    expect(cluster.roleHasPolicy).toBe(true);
    expect(cluster.oidcProvider).toMatch(/^https:\/\/oidc\.eks\.us-east-1\.amazonaws\.com\/id\//);
    expect(task(state, "create-cluster").done).toBe(true);
  });

  it("starts Creating and turns Active only after Refresh", () => {
    const initial = createInitialKubernetesMicroservicesAwsState();
    expect(error(refreshClusters(initial))).toMatch(/no clusters/);
    let state = createdCluster(initial);
    expect(findCluster(state, "shop")!.status).toBe("CREATING");
    expect(task(state, "create-cluster").done).toBe(false);
    expect(plainGuideText(task(state, "create-cluster").hint ?? "")).toMatch(/Refresh/);
    expect(error(applyManifest(state, manifestTemplate(), now))).toMatch(/still Creating/);
    state = ok(refreshClusters(state));
    expect(findCluster(state, "shop")!.status).toBe("ACTIVE");
    expect(task(state, "create-cluster").done).toBe(true);
  });
  it("rejects a version other than 1.32 in the task check", () => {
    const state = withCluster(createInitialKubernetesMicroservicesAwsState(), { version: "1.31" });
    expect(plainGuideText(task(state, "create-cluster").hint ?? "")).toMatch(/Kubernetes 1\.32/);
  });
  it("teaches the role, logging and endpoint fixes", () => {
    let state = withCluster(createInitialKubernetesMicroservicesAwsState(), {
      roleName: "eksLegacyRole",
      loggingApi: false,
      endpointAccess: "public",
    });
    expect(task(state, "create-cluster").done).toBe(false);
    expect(plainGuideText(task(state, "create-cluster").hint ?? "")).toMatch(/AmazonEKSClusterPolicy/);
    state = ok(attachClusterPolicy(state, "shop"));
    expect(plainGuideText(task(state, "create-cluster").hint ?? "")).toMatch(/API and audit/);
    state = ok(updateClusterLogging(state, "shop", { api: true, audit: true }));
    expect(plainGuideText(task(state, "create-cluster").hint ?? "")).toMatch(/public only/);
    state = ok(updateClusterEndpoint(state, "shop", "public-private"));
    expect(task(state, "create-cluster").done).toBe(true);
  });

  it("rejects a cluster without two private subnets or a name", () => {
    const initial = createInitialKubernetesMicroservicesAwsState();
    expect(error(createCluster(initial, { name: "", version: "1.32", roleName: "eksClusterRole", vpcId: VPC_ID, subnetIds: [...PRIVATE_SUBNET_IDS], endpointAccess: "public-private", loggingApi: true, loggingAudit: true }, now))).toMatch(/cluster name/);
    expect(
      error(
        createCluster(
          initial,
          { name: "shop", version: "1.32", roleName: "eksClusterRole", vpcId: VPC_ID, subnetIds: [PRIVATE_SUBNET_IDS[0]], endpointAccess: "public-private", loggingApi: true, loggingAudit: true },
          now,
        ),
      ),
    ).toMatch(/two private subnets/);
  });
});

describe("ECR and Kubernetes manifests", () => {
  it("creates repositories and pushes catalog v1 plus checkout release tags", () => {
    const state = withRepositories(createInitialKubernetesMicroservicesAwsState());
    expect(state.repositories.find((repo) => repo.name === "catalog")?.images.map((image) => image.tag)).toEqual(["v1"]);
    expect(state.repositories.find((repo) => repo.name === "checkout")?.images.map((image) => image.tag)).toEqual(["v1", "v2", "v3-broken"]);
    expect(error(createEcrRepository(state, { name: "checkout", scanOnPush: true }, now))).toMatch(/already exists/);
    expect(error(buildAndPushImages(state, "missing", now))).toMatch(/Create the missing repository/);
  });

  it("rejects :latest and missing checkout probes", () => {
    const state = withRepositories(withCluster(createInitialKubernetesMicroservicesAwsState()));
    expect(error(applyManifest(state, manifestTemplate().replaceAll(":v1", ":latest"), now))).toMatch(/:latest/);
    const withoutProbes = manifestTemplate().replace(/          readinessProbe:[\s\S]*?(?=          resources:)/, "");
    expect(withoutProbes).not.toMatch(/readinessProbe/);
    expect(error(applyManifest(state, withoutProbes, now))).toMatch(/readinessProbe and livenessProbe/);
  });

  it("requires ECR images and resource requests", () => {
    const state = withRepositories(withCluster(createInitialKubernetesMicroservicesAwsState()));
    expect(error(applyManifest(state, manifestTemplate().replace("123456789012.dkr.ecr.us-east-1.amazonaws.com/catalog:v1", "nginx:1.27"), now))).toMatch(/from its ECR repository/);
    const withoutResources = manifestTemplate().replace(/          resources:[\s\S]*?(?=---\napiVersion: v1\nkind: Service\nmetadata:\n  name: checkout)/, "");
    expect(error(applyManifest(state, withoutResources, now))).toMatch(/requests.cpu to 100m/);
  });

  it("applies both Deployments and Services with probes and resources", () => {
    const state = withWorkloads(withCluster(createInitialKubernetesMicroservicesAwsState()));
    expect(state.namespaces).toContain("shop");
    expect(state.deployments.map((deployment) => `${deployment.name}:${deployment.readyReplicas}`)).toEqual(["catalog:2", "checkout:2"]);
    expect(state.services.map((service) => service.name)).toEqual(["catalog", "checkout"]);
    expect(state.deployments.find((deployment) => deployment.name === "checkout")).toMatchObject({
      readinessPath: "/healthz",
      livenessPath: "/healthz",
      cpuRequest: "100m",
      cpuLimit: "500m",
    });
    expect(task(state, "deploy-services").done).toBe(true);
  });
});

describe("App Mesh and ingress", () => {
  it("builds the mesh, virtual services, router and internet-facing gateway", () => {
    const state = withMesh(withWorkloads(withCluster(createInitialKubernetesMicroservicesAwsState())));
    const gateway = findVirtualGateway(state, "ingress-gw")!;
    expect(gateway.gatewayRoutes[0].targetVirtualService).toBe(CHECKOUT_SERVICE_DNS);
    expect(state.loadBalancers[0]).toMatchObject({ targetGateway: "ingress-gw", scheme: "internet-facing" });
    expect(state.loadBalancers[0].dnsName).toMatch(/\.us-east-1\.elb\.amazonaws\.com$/);
    expect(task(state, "configure-mesh").done).toBe(true);
  });

  it("guides the backend and router settings", () => {
    let state = withWorkloads(withCluster(createInitialKubernetesMicroservicesAwsState()));
    state = ok(createMesh(state, MESH_NAME, now));
    expect(plainGuideText(task(state, "configure-mesh").hint ?? "")).toMatch(/virtual nodes/);
    state = ok(
      createVirtualNode(state, { meshName: MESH_NAME, name: "catalog-vn", dns: CATALOG_SERVICE_DNS, port: 8080, healthCheckPath: "/healthz", backends: [] }, now),
    );
    state = ok(
      createVirtualNode(state, { meshName: MESH_NAME, name: "checkout-vn", dns: CHECKOUT_SERVICE_DNS, port: 8080, healthCheckPath: "/healthz", backends: [] }, now),
    );
    expect(plainGuideText(task(state, "configure-mesh").hint ?? "")).toMatch(/backend/);
    expect(error(createVirtualNode(state, { meshName: MESH_NAME, name: "checkout-vn", dns: CHECKOUT_SERVICE_DNS, port: 8080, healthCheckPath: "/healthz", backends: [] }, now))).toMatch(/already exists/);
  });
});

describe("network policies and HPA", () => {
  it("requires a default deny, both allow policies, the HPA and passing tests", () => {
    let state = withMesh(withWorkloads(withCluster(createInitialKubernetesMicroservicesAwsState())));
    expect(task(state, "secure-scale").done).toBe(false);
    for (const kind of ["default-deny", "allow-gateway-checkout", "allow-checkout-catalog"] as const) {
      state = ok(applyNetworkPolicy(state, { kind, yaml: NETWORK_POLICY_TEMPLATES[kind].yaml }, now));
    }
    expect(error(applyNetworkPolicy(state, { kind: "default-deny", yaml: NETWORK_POLICY_TEMPLATES["default-deny"].yaml }, now))).toMatch(/already applied/);
    expect(plainGuideText(task(state, "secure-scale").hint ?? "")).toMatch(/HPA/);
    state = ok(createOrUpdateHpa(state, { minReplicas: 2, maxReplicas: 10, targetCpuUtilization: 60 }, now));
    expect(plainGuideText(task(state, "secure-scale").hint ?? "")).toMatch(/Traffic test/);
    state = ok(runTrafficTest(state, now));
    expect(state.trafficTests[0]).toMatchObject({ passed: true, beforeReplicas: 2, afterReplicas: 4 });
    expect(findHpa(state, "checkout")?.currentReplicas).toBe(4);
    expect(plainGuideText(task(state, "secure-scale").hint ?? "")).toMatch(/Policy test/);
    state = ok(runPolicyTest(state, now));
    expect(state.policyTests[0].checks.map((check) => `${check.from}->${check.to}:${check.actual}`)).toEqual([
      "gateway namespace->checkout:8080:allowed",
      "checkout->catalog:8080:allowed",
      "catalog->checkout:8080:denied",
    ]);
    expect(task(state, "secure-scale").done).toBe(true);
  });

  it("rejects malformed policy YAML and invalid HPA settings", () => {
    let state = withMesh(withWorkloads(withCluster(createInitialKubernetesMicroservicesAwsState())));
    expect(error(applyNetworkPolicy(state, { kind: "default-deny", yaml: "kind: ConfigMap" }, now))).toMatch(/kind: NetworkPolicy/);
    expect(error(applyNetworkPolicy(state, { kind: "default-deny", yaml: "kind: NetworkPolicy\nmetadata:\n  namespace: shop\nspec:\n  policyTypes:\n    - Ingress\n  ingress:\n    - {}\n" }, now))).toMatch(/selects every pod/);
    state = withPoliciesAndHpa(state);
    expect(error(createOrUpdateHpa(state, { minReplicas: 0, maxReplicas: 10, targetCpuUtilization: 60 }, now))).toMatch(/at least 1/);
    expect(error(createOrUpdateHpa(state, { minReplicas: 5, maxReplicas: 2, targetCpuUtilization: 60 }, now))).toMatch(/greater than or equal/);
  });
});

describe("canary release", () => {
  function readyForCanary(): KubeState {
    return withPoliciesAndHpa(withMesh(withWorkloads(withCluster(createInitialKubernetesMicroservicesAwsState()))));
  }

  it("rolls a broken candidate back automatically before v2 is promoted", () => {
    let state = readyForCanary();
    expect(plainGuideText(task(state, "canary-release").hint ?? "")).toMatch(/Try v3-broken/);
    state = ok(tryBrokenCanary(state, now));
    expect(state.canary).toMatchObject({ stableTag: "v1", candidateTag: "v3-broken", stableWeight: 90, candidateWeight: 10 });
    state = ok(runCanaryLoadTest(state, now));
    expect(state.canary.lastLoadTest).toMatchObject({ errorRate: 8.6, successRate: 91.4, passed: false });
    expect(state.canary.history[0]).toMatchObject({ kind: "rollback", candidateTag: "v3-broken", errorRate: 8.6 });
    expect(state.canary.history[0].note).toMatch(/Automatic rollback/);
    expect(state.canary).toMatchObject({ stableTag: "v1", stableWeight: 100, candidateWeight: 0, observedBrokenRollback: true });
    expect(plainGuideText(task(state, "canary-release").hint ?? "")).toMatch(/checkout:v2/);

    state = ok(selectCanaryCandidate(state, "v2"));
    state = ok(shiftCanaryTraffic(state, { stableWeight: 90, candidateWeight: 10 }, now));
    state = ok(runCanaryLoadTest(state, now));
    expect(state.canary.lastLoadTest).toMatchObject({ errorRate: 0.2, passed: true });
    state = ok(promoteCanary(state, now));
    expect(state.canary).toMatchObject({ stableTag: "v2", stableWeight: 100, candidateWeight: 0 });
    expect(task(state, "canary-release").done).toBe(true);
    expect(kubernetesMicroservicesAwsTasks(state).every((entry) => entry.done)).toBe(true);
  });

  it("validates weights and blocks unsafe promotion", () => {
    let state = readyForCanary();
    expect(error(shiftCanaryTraffic(state, { stableWeight: 100, candidateWeight: 0 }, now))).toMatch(/between 1 and 99/);
    expect(error(shiftCanaryTraffic(state, { stableWeight: 80, candidateWeight: 30 }, now))).toMatch(/add up to 100/);
    expect(error(rollbackCanary(state, now))).toMatch(/nothing to roll back/);
    state = ok(tryBrokenCanary(state, now));
    expect(error(promoteCanary(state, now))).toMatch(/load test/);
    expect(error(selectCanaryCandidate(state, "v2"))).toMatch(/Finish the current canary/);
    state = ok(runCanaryLoadTest(state, now));
    expect(state.canary.candidateWeight).toBe(0);
    expect(error(promoteCanary(state, now))).toMatch(/Shift traffic/);
  });
  it("allows a manual rollback of a healthy canary without counting it as the broken rollback", () => {
    let state = readyForCanary();
    state = ok(selectCanaryCandidate(state, "v2"));
    state = ok(shiftCanaryTraffic(state, { stableWeight: 90, candidateWeight: 10 }, now));
    state = ok(rollbackCanary(state, now));
    expect(state.canary).toMatchObject({ stableTag: "v1", stableWeight: 100, candidateWeight: 0, observedBrokenRollback: false });
    expect(plainGuideText(task(state, "canary-release").hint ?? "")).toMatch(/Try v3-broken/);
  });

  it("summarizes the cluster, images, mesh, policies and rollback in project resources", () => {
    let state = readyForCanary();
    state = ok(tryBrokenCanary(state, now));
    state = ok(runCanaryLoadTest(state, now));
    state = ok(selectCanaryCandidate(state, "v2"));
    state = ok(shiftCanaryTraffic(state, { stableWeight: 90, candidateWeight: 10 }, now));
    state = ok(runCanaryLoadTest(state, now));
    state = ok(promoteCanary(state, now));
    const resources = kubernetesMicroservicesAwsResources(state);
    expect(resources).toHaveLength(6);
    const rows = Object.fromEntries(resources.map((row) => [row.label, row.value]));
    expect(rows["EKS cluster"]).toMatch(/Kubernetes 1\.32.*API on, audit on.*OIDC/);
    expect(rows["ECR images"]).toMatch(/catalog: v1; checkout: v1, v2, v3-broken/);
    expect(rows.Workloads).toMatch(/catalog 2\/2 ready.*checkout 2\/2 ready.*100m/);
    expect(rows["Mesh and ingress"]).toMatch(/ingress-gw.*elb\.amazonaws\.com/);
    expect(rows["Network policies and HPA"]).toMatch(/3 policies.*2-10 at 60% CPU/);
    expect(rows["Canary release"]).toMatch(/stable checkout:v2 at 100%.*v3-broken at 10% had 8\.6% errors/);
  });
});