
import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  agcFqdn,
  applyIstioResources,
  applyManifest,
  applyNetworkPolicy,
  BROKEN_TAG,
  CLUSTER_NAME,
  configureMesh,
  createAgc,
  createCluster,
  createInitialKubernetesMicroservicesAzureState,
  createRegistry,
  defaultAgcInput,
  defaultClusterInput,
  defaultRegistryInput,
  deleteCluster,
  findCluster,
  findWorkload,
  GOOD_TAG,
  istioTemplate,
  ISTIO_BACKEND,
  kubernetesMicroservicesAzureResources,
  kubernetesMicroservicesAzureTasks,
  manifestTemplate,
  NETWORK_POLICY_TEMPLATES,
  promoteCanary,
  RESOURCE_GROUP,
  runCanaryAnalysis,
  runLoadTest,
  runPolicyTest,
  saveHpa,
  scaleNodePool,
  setAdminUser,
  shiftTraffic,
  testFrontend,
  validateCreateCluster,
  type AksShopState,
  type CreateClusterInput,
  type NetworkPolicyKind,
  type SimResult,
} from "./kubernetes-microservices-azure-sim";

const NOW = "2025-01-01T00:00:00.000Z";
const REGISTRY = "acrshopva";
const LOGIN = "acrshopva.azurecr.io";

function must(result: SimResult): AksShopState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function error(result: SimResult): string {
  if (result.ok) throw new Error("Expected the action to fail");
  return result.error;
}

const done = (state: AksShopState) => kubernetesMicroservicesAzureTasks(state).map((task) => task.done);

function withRegistry(): AksShopState {
  return must(createRegistry(createInitialKubernetesMicroservicesAzureState(), { ...defaultRegistryInput(), resourceGroup: RESOURCE_GROUP, name: REGISTRY }, NOW));
}

const goodCluster = (overrides: Partial<CreateClusterInput> = {}): CreateClusterInput => ({
  ...defaultClusterInput(),
  resourceGroup: RESOURCE_GROUP,
  name: CLUSTER_NAME,
  vmSize: "Standard_D2s_v5",
  nodeCount: 3,
  networkPolicy: "azure",
  registry: REGISTRY,
  ...overrides,
});

function withCluster(): AksShopState {
  return must(createCluster(withRegistry(), goodCluster(), NOW));
}

function withWorkloads(): AksShopState {
  return must(applyManifest(withCluster(), CLUSTER_NAME, manifestTemplate(LOGIN), NOW));
}

function withMesh(): AksShopState {
  let state = must(configureMesh(withWorkloads(), CLUSTER_NAME, { enabled: true, revision: "asm-1-25", externalIngress: true, internalIngress: false, injectShop: true }));
  state = must(applyIstioResources(state, CLUSTER_NAME, istioTemplate(), NOW));
  return must(createAgc(state, { resourceGroup: RESOURCE_GROUP, name: "agc-shop", frontendName: "fe-shop", subnet: "subnet-agc", backend: ISTIO_BACKEND }, NOW));
}

function withSecured(): AksShopState {
  let state = withMesh();
  for (const kind of ["default-deny", "allow-ingress-checkout", "allow-checkout-catalog"] as NetworkPolicyKind[]) {
    state = must(applyNetworkPolicy(state, CLUSTER_NAME, { kind, yaml: NETWORK_POLICY_TEMPLATES[kind].yaml }, NOW));
  }
  state = must(saveHpa(state, { minReplicas: 2, maxReplicas: 10, targetCpu: 60 }));
  state = must(runLoadTest(state, NOW));
  return must(runPolicyTest(state, NOW));
}

describe("container registry", () => {
  it("creates a registry with seeded images and the admin user off", () => {
    const registry = withRegistry().registries[0];
    expect(registry.loginServer).toBe(LOGIN);
    expect(registry.adminUser).toBe(false);
    expect(registry.repositories).toEqual([
      { name: "catalog", tags: ["v1"] },
      { name: "checkout", tags: ["v1", "v2", "v3-broken"] },
    ]);
  });

  it("teaches the naming rules", () => {
    const state = createInitialKubernetesMicroservicesAzureState();
    expect(error(createRegistry(state, { ...defaultRegistryInput(), resourceGroup: RESOURCE_GROUP, name: "acr-shop" }, NOW))).toMatch(/only contain letters and numbers/);
    expect(error(createRegistry(state, { ...defaultRegistryInput(), resourceGroup: RESOURCE_GROUP, name: "acr" }, NOW))).toMatch(/5 to 50/);
    expect(error(createRegistry(state, { ...defaultRegistryInput(), name: REGISTRY }, NOW))).toMatch(/resource group/);
    expect(error(createRegistry(withRegistry(), { ...defaultRegistryInput(), resourceGroup: RESOURCE_GROUP, name: REGISTRY }, NOW))).toMatch(/already in use/);
  });

  it("keeps the cluster task open while the admin user is on", () => {
    const state = must(setAdminUser(withCluster(), REGISTRY, true));
    const [task] = kubernetesMicroservicesAzureTasks(state);
    expect(task.done).toBe(false);
    expect(plainGuideText(task.hint ?? "")).toMatch(/Turn off the admin user/);
    expect(done(must(setAdminUser(state, REGISTRY, false)))[0]).toBe(true);
  });
});

describe("AKS cluster", () => {
  it("creates the cluster, attaches ACR with AcrPull and completes task 1", () => {
    const state = withCluster();
    const cluster = findCluster(state, CLUSTER_NAME)!;
    expect(cluster.attachedRegistry).toBe(REGISTRY);
    expect(cluster.fqdn).toMatch(/\.hcp\.eastus\.azmk8s\.io$/);
    expect(state.registries[0].roleAssignments).toEqual([
      expect.objectContaining({ role: "AcrPull", principal: "aks-shop-agentpool", principalType: "Managed identity" }),
    ]);
    expect(done(state)).toEqual([true, false, false, false, false]);
  });

  it("asks for a registry before the cluster", () => {
    const [task] = kubernetesMicroservicesAzureTasks(createInitialKubernetesMicroservicesAzureState());
    expect(plainGuideText(task.hint ?? "")).toMatch(/Container registries first/);
  });

  it("validates the wizard", () => {
    const state = withRegistry();
    expect(validateCreateCluster(state, goodCluster())).toEqual([]);
    expect(validateCreateCluster(state, goodCluster({ resourceGroup: "" }))[0][1]).toMatch(/resource group/);
    expect(validateCreateCluster(state, goodCluster({ name: "-bad" }))[0][1]).toMatch(/starting and ending/);
    expect(validateCreateCluster(state, goodCluster({ nodeCount: 0 }))[0][1]).toMatch(/1 to 100/);
    expect(error(createCluster(state, goodCluster({ networkPlugin: "kubenet", networkPolicy: "azure" }), NOW))).toMatch(/needs Azure CNI/);
    expect(error(createCluster(withCluster(), goodCluster(), NOW))).toMatch(/already exists/);
  });

  it("explains why one node is not highly available and accepts a scale-out", () => {
    let state = must(createCluster(withRegistry(), goodCluster({ nodeCount: 1 }), NOW));
    expect(plainGuideText(kubernetesMicroservicesAzureTasks(state)[0].hint ?? "")).toMatch(/single point of failure/);
    expect(error(scaleNodePool(state, CLUSTER_NAME, 0))).toMatch(/1 to 100/);
    state = must(scaleNodePool(state, CLUSTER_NAME, 3));
    expect(done(state)[0]).toBe(true);
  });

  it.each([
    [{ vmSize: "Standard_B2s" }, /Standard_D2s_v5/],
    [{ networkPlugin: "kubenet" as const, networkPolicy: "calico" as const }, /Azure CNI/],
    [{ networkPolicy: "none" as const }, /Network policy is None/],
    [{ identity: "service-principal" as const }, /managed identity/],
    [{ monitoring: false }, /Container insights/],
    [{ registry: "" }, /Attach your registry/],
    [{ version: "1.30" }, /Kubernetes 1.32/],
  ])("keeps task 1 open for %o", (overrides, hint) => {
    const state = must(createCluster(withRegistry(), goodCluster(overrides), NOW));
    const [task] = kubernetesMicroservicesAzureTasks(state);
    expect(task.done).toBe(false);
    expect(plainGuideText(task.hint ?? "")).toMatch(hint);
  });

  it("deletes a cluster so it can be recreated", () => {
    let state = must(createCluster(withRegistry(), goodCluster({ networkPolicy: "none" }), NOW));
    state = must(deleteCluster(state, CLUSTER_NAME));
    expect(state.clusters).toHaveLength(0);
    expect(state.registries[0].roleAssignments).toHaveLength(0);
    state = must(createCluster(state, goodCluster(), NOW));
    expect(done(state)[0]).toBe(true);
  });
});

describe("manifests", () => {
  it("deploys catalog and checkout and completes task 2", () => {
    const state = withWorkloads();
    expect(findWorkload(state, "catalog")).toMatchObject({ replicas: 2, readyReplicas: 2, image: `${LOGIN}/catalog:v1` });
    expect(findWorkload(state, "checkout")).toMatchObject({ cpuRequest: "100m", memoryLimit: "256Mi", readinessPath: "/healthz" });
    expect(state.services.map((service) => service.name)).toEqual(["catalog", "checkout"]);
    expect(done(state)).toEqual([true, true, false, false, false]);
  });

  it.each([
    ["", /Insert manifest template/],
    [manifestTemplate(LOGIN).replace("catalog:v1", "catalog:latest"), /:latest tag is not allowed/],
    [manifestTemplate(LOGIN).replace(`${LOGIN}/catalog:v1`, `${LOGIN}/catalog`), /Pin a tag/],
    [manifestTemplate(LOGIN).replace(`${LOGIN}/catalog:v1`, "docker.io/shop/catalog:v1"), /must come from acrshopva\.azurecr\.io/],
    [manifestTemplate(LOGIN).replace("checkout:v1", "checkout:v9"), /ErrImagePull/],
    [manifestTemplate(LOGIN).replace("checkout:v1", "checkout:v2"), /Deploy checkout:v1 as the stable version/],
    [manifestTemplate(LOGIN).replace("replicas: 2", "replicas: 1"), /replicas: 2/],
    [manifestTemplate(LOGIN).replace("kind: Namespace", "kind: ConfigMap"), /Namespace named shop/],
    [manifestTemplate(LOGIN).replaceAll("readinessProbe:", "startupProbe:"), /readinessProbe and a livenessProbe/],
    [manifestTemplate(LOGIN).replaceAll("cpu: 100m", ""), /requests\.cpu/],
    [manifestTemplate(LOGIN).replaceAll("version: v1", "track: stable"), /version: v1/],
    [manifestTemplate(LOGIN).replace("targetPort: 8080", "targetPort: 80").replace(/kind: Service\nmetadata:\n {2}name: checkout[\s\S]*$/, ""), /Service named checkout/],
  ])("rejects a bad manifest (%#)", (yaml, message) => {
    expect(error(applyManifest(withCluster(), CLUSTER_NAME, yaml, NOW))).toMatch(message);
  });

  it("explains ImagePullBackOff when no registry is attached", () => {
    const state = must(createCluster(withRegistry(), goodCluster({ registry: "" }), NOW));
    expect(error(applyManifest(state, CLUSTER_NAME, manifestTemplate(LOGIN), NOW))).toMatch(/ImagePullBackOff/);
  });
});

describe("Istio mesh and ingress", () => {
  it("needs the add-on and external ingress before the Istio resources", () => {
    expect(error(applyIstioResources(withWorkloads(), CLUSTER_NAME, istioTemplate(), NOW))).toMatch(/Configure mesh/);
    const noIngress = must(configureMesh(withWorkloads(), CLUSTER_NAME, { enabled: true, revision: "asm-1-25", externalIngress: false, internalIngress: false, injectShop: true }));
    expect(error(applyIstioResources(noIngress, CLUSTER_NAME, istioTemplate(), NOW))).toMatch(/external ingress gateway/);
    expect(error(configureMesh(withWorkloads(), CLUSTER_NAME, { enabled: false, revision: "asm-1-25", externalIngress: true, internalIngress: false, injectShop: false }))).toMatch(/Turn on/);
    expect(error(configureMesh(withWorkloads(), CLUSTER_NAME, { enabled: true, revision: "asm-1-10", externalIngress: true, internalIngress: false, injectShop: false }))).toMatch(/supported revision/);
  });

  it("injects sidecars into the shop workloads", () => {
    const state = must(configureMesh(withWorkloads(), CLUSTER_NAME, { enabled: true, revision: "asm-1-25", externalIngress: true, internalIngress: false, injectShop: true }));
    expect(findWorkload(state, "checkout")?.sidecar).toBe(true);
  });

  it.each([
    [istioTemplate().replace("istio: aks-istio-ingressgateway-external", "istio: ingressgateway"), /Gateway selector/],
    [istioTemplate().replace("weight: 100", "weight: 90"), /add up to 90/],
    [istioTemplate().replace("weight: 100", "weight: 50").replace("weight: 0", "weight: 50"), /100% of checkout traffic on subset v1/],
    [istioTemplate().replace("subset: v2", "subset: v3"), /subset v3, which the DestinationRule doesn't define/],
    [istioTemplate().replace(/- name: v2\n\s+labels:\n\s+version: v2/, ""), /Define subset v2/],
    [istioTemplate().replaceAll("networking.istio.io/v1", "networking.k8s.io/v1"), /networking\.istio\.io/],
    [istioTemplate().replace(/gateways:\n\s+- shop-gateway/, ""), /under the VirtualService gateways/],
  ])("rejects bad Istio resources (%#)", (yaml, message) => {
    const state = must(configureMesh(withWorkloads(), CLUSTER_NAME, { enabled: true, revision: "asm-1-25", externalIngress: true, internalIngress: false, injectShop: true }));
    expect(error(applyIstioResources(state, CLUSTER_NAME, yaml, NOW))).toMatch(message);
  });

  it("validates Application Gateway for Containers", () => {
    const base = { ...defaultAgcInput(), resourceGroup: RESOURCE_GROUP, name: "agc-shop", frontendName: "fe-shop", backend: ISTIO_BACKEND };
    expect(error(createAgc(withWorkloads(), base, NOW))).toMatch(/turn on the external ingress gateway/);
    expect(error(createAgc(withMesh(), { ...base, name: "agc-two", subnet: "aks-subnet" }, NOW))).toMatch(/delegated/);
    expect(error(createAgc(withMesh(), { ...base, name: "agc-two", frontendName: "" }, NOW))).toMatch(/Add a frontend/);
  });

  it("completes task 3 with a frontend URL that serves checkout v1", () => {
    let state = withMesh();
    expect(state.gateways[0].fqdn).toBe(agcFqdn("agc-shop"));
    expect(state.gateways[0].fqdn).toMatch(/\.alb\.azure\.com$/);
    expect(done(state)).toEqual([true, true, true, false, false]);
    state = must(testFrontend(state, "agc-shop", NOW));
    expect(state.frontendTests[0].requests.every((request) => request.servedBy === "checkout v1" && request.status === 200)).toBe(true);
  });
});

describe("network policies and HPA", () => {
  it("refuses policies on a cluster without a policy engine", () => {
    let state = must(createCluster(withRegistry(), goodCluster({ networkPolicy: "none" }), NOW));
    state = must(applyManifest(state, CLUSTER_NAME, manifestTemplate(LOGIN), NOW));
    expect(error(applyNetworkPolicy(state, CLUSTER_NAME, { kind: "default-deny", yaml: NETWORK_POLICY_TEMPLATES["default-deny"].yaml }, NOW))).toMatch(/nothing enforces it/);
  });

  it("validates each policy and refuses duplicates", () => {
    const state = withMesh();
    expect(error(applyNetworkPolicy(state, CLUSTER_NAME, { kind: "default-deny", yaml: NETWORK_POLICY_TEMPLATES["allow-ingress-checkout"].yaml }, NOW))).toMatch(/podSelector: \{\}/);
    expect(error(applyNetworkPolicy(state, CLUSTER_NAME, { kind: "allow-ingress-checkout", yaml: NETWORK_POLICY_TEMPLATES["allow-ingress-checkout"].yaml.replace("8080", "80") }, NOW))).toMatch(/TCP port 8080/);
    expect(error(applyNetworkPolicy(state, CLUSTER_NAME, { kind: "allow-checkout-catalog", yaml: NETWORK_POLICY_TEMPLATES["allow-checkout-catalog"].yaml.replace("namespace: shop", "namespace: default") }, NOW))).toMatch(/shop namespace/);
    const once = must(applyNetworkPolicy(state, CLUSTER_NAME, { kind: "default-deny", yaml: NETWORK_POLICY_TEMPLATES["default-deny"].yaml }, NOW));
    expect(error(applyNetworkPolicy(once, CLUSTER_NAME, { kind: "default-deny", yaml: NETWORK_POLICY_TEMPLATES["default-deny"].yaml }, NOW))).toMatch(/already applied/);
  });

  it("fails the policy test until every policy is in place", () => {
    const state = must(runPolicyTest(withMesh(), NOW));
    expect(state.policyTests[0].passed).toBe(false);
    expect(state.policyTests[0].checks.find((check) => check.from === "catalog")?.actual).toBe("allowed");
  });

  it("validates the HPA and scales checkout during the load test", () => {
    expect(error(saveHpa(withMesh(), { minReplicas: 0, maxReplicas: 10, targetCpu: 60 }))).toMatch(/at least 1/);
    expect(error(saveHpa(withMesh(), { minReplicas: 5, maxReplicas: 2, targetCpu: 60 }))).toMatch(/at least the minimum/);
    expect(error(saveHpa(withMesh(), { minReplicas: 2, maxReplicas: 10, targetCpu: 0 }))).toMatch(/1 to 100/);
    expect(error(runLoadTest(withMesh(), NOW))).toMatch(/Horizontal Pod Autoscaler/);
    const state = withSecured();
    expect(state.loadTests[0]).toMatchObject({ beforeReplicas: 2, afterReplicas: 4, passed: true });
    expect(state.policyTests[0].passed).toBe(true);
    expect(done(state)).toEqual([true, true, true, true, false]);
  });

  it("keeps task 4 open with the wrong HPA settings", () => {
    let state = withSecured();
    state = must(saveHpa(state, { minReplicas: 1, maxReplicas: 5, targetCpu: 80 }));
    expect(plainGuideText(kubernetesMicroservicesAzureTasks(state)[3].hint ?? "")).toMatch(/min 2, max 10/);
  });
});

describe("canary release", () => {
  it("validates the traffic shift", () => {
    const state = withSecured();
    expect(error(shiftTraffic(state, { candidateTag: "v1", stableWeight: 90, candidateWeight: 10 }, NOW))).toMatch(/already the stable version/);
    expect(error(shiftTraffic(state, { candidateTag: GOOD_TAG, stableWeight: 90, candidateWeight: 20 }, NOW))).toMatch(/add up to 100/);
    expect(error(shiftTraffic(state, { candidateTag: GOOD_TAG, stableWeight: 0, candidateWeight: 100 }, NOW))).toMatch(/between 1% and 50%/);
    expect(error(runCanaryAnalysis(state, NOW))).toMatch(/Shift a small share/);
    expect(error(promoteCanary(state, NOW))).toMatch(/Shift traffic/);
  });

  it("rolls back v3-broken automatically, then promotes v2", () => {
    let state = must(shiftTraffic(withSecured(), { candidateTag: BROKEN_TAG, stableWeight: 90, candidateWeight: 10 }, NOW));
    expect(state.mesh?.virtualService.routes).toEqual([
      { subset: "v1", weight: 90 },
      { subset: "v3-broken", weight: 10 },
    ]);
    expect(findWorkload(state, "checkout-v3-broken")).toBeDefined();
    expect(error(shiftTraffic(state, { candidateTag: GOOD_TAG, stableWeight: 90, candidateWeight: 10 }, NOW))).toMatch(/still receiving traffic/);
    expect(error(promoteCanary(state, NOW))).toMatch(/Run the canary analysis/);
    state = must(runCanaryAnalysis(state, NOW));
    expect(state.canary).toMatchObject({ stableTag: "v1", stableWeight: 100, candidateWeight: 0, observedBrokenRollback: true });
    expect(state.canary.history[0].kind).toBe("auto-rollback");
    expect(state.mesh?.virtualService.routes).toEqual([{ subset: "v1", weight: 100 }]);
    expect(findWorkload(state, "checkout-v3-broken")).toBeUndefined();
    expect(plainGuideText(kubernetesMicroservicesAzureTasks(state)[4].hint ?? "")).toMatch(/checkout:v2/);
    state = must(shiftTraffic(state, { candidateTag: GOOD_TAG, stableWeight: 90, candidateWeight: 10 }, NOW));
    state = must(runCanaryAnalysis(state, NOW));
    expect(state.canary.lastAnalysis).toMatchObject({ passed: true, errorRate: 0.3 });
    state = must(promoteCanary(state, NOW));
    expect(state.canary).toMatchObject({ stableTag: "v2", stableWeight: 100 });
    expect(state.mesh?.virtualService.routes).toEqual([
      { subset: "v2", weight: 100 },
      { subset: "v1", weight: 0 },
    ]);
    expect(done(state)).toEqual([true, true, true, true, true]);
    const resources = Object.fromEntries(kubernetesMicroservicesAzureResources(state).map((row) => [row.label, row.value]));
    expect(kubernetesMicroservicesAzureResources(state).length).toBeGreaterThanOrEqual(5);
    expect(resources["AKS cluster"]).toBe(
      "aks-shop (rg-aks-shop, Kubernetes 1.32, 3 x Standard_D2s_v5, Azure CNI Overlay, Azure network policy, System-assigned managed identity, Container insights on)",
    );
    expect(resources["Container registry"]).toBe(
      "acrshopva.azurecr.io (Standard, admin user off, AcrPull for aks-shop-agentpool); catalog: v1; checkout: v1, v2, v3-broken",
    );
    expect(resources["Network policies and HPA"]).toMatch(/3 policies.*2-10 at 60% CPU, 4 replicas after load test; policy test passed/);
    expect(resources["Canary release"]).toBe("stable checkout:v2 at 100%; automatic rollback: v3-broken at 10% had 7.8% errors, returned to v1");
  });

  it("does not complete task 5 with only the v2 promotion", () => {
    let state = must(shiftTraffic(withSecured(), { candidateTag: GOOD_TAG, stableWeight: 90, candidateWeight: 10 }, NOW));
    state = must(promoteCanary(must(runCanaryAnalysis(state, NOW)), NOW));
    expect(kubernetesMicroservicesAzureTasks(state)[4].done).toBe(false);
    expect(plainGuideText(kubernetesMicroservicesAzureTasks(state)[4].hint ?? "")).toMatch(/v3-broken/);
  });
});
