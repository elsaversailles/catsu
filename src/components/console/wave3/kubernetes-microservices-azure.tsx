"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  AGC_SUBNET,
  applyIstioResources,
  applyManifest,
  applyNetworkPolicy,
  attachedRegistry,
  BROKEN_TAG,
  candidateTags,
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
  ERROR_BUDGET_PERCENT,
  findCluster,
  findGateway,
  findRegistry,
  frontendUrl,
  hasPolicy,
  IDENTITY_LABELS,
  ISTIO_BACKEND,
  ISTIO_EXTERNAL_GATEWAY,
  ISTIO_INGRESS_NAMESPACE,
  ISTIO_REVISIONS,
  istioTemplate,
  KUBERNETES_VERSIONS,
  kubernetesMicroservicesAzureResources,
  kubernetesMicroservicesAzureTasks,
  LOCATION,
  LOCATION_LABEL,
  manifestTemplate,
  NAMESPACE,
  NETWORK_PLUGIN_LABELS,
  NETWORK_POLICY_LABELS,
  NETWORK_POLICY_TEMPLATES,
  NODE_SIZES,
  PRESET_DEFAULTS,
  promoteCanary,
  RESOURCE_GROUP,
  runCanaryAnalysis,
  runLoadTest,
  runPolicyTest,
  saveHpa,
  scaleNodePool,
  setAdminUser,
  shiftTraffic,
  SUBNETS,
  SUBSCRIPTION,
  testFrontend,
  validateCreateAgc,
  validateCreateCluster,
  validateRegistryName,
  VNET_NAME,
  type AcrRegistry,
  type AcrSku,
  type AksCluster,
  type AksShopState,
  type AppGatewayForContainers,
  type ClusterIdentity,
  type ClusterPreset,
  type ConfigureMeshInput,
  type CreateAgcInput,
  type CreateClusterInput,
  type CreateRegistryInput,
  type HpaInput,
  type NetworkPlugin,
  type NetworkPolicyEngine,
  type NetworkPolicyKind,
  type PricingTier,
  type ShiftTrafficInput,
  type SimResult,
} from "@/lib/console/wave3/kubernetes-microservices-azure-sim";
import type { NavGroup } from "../console-shell";
import { ConfirmDialog, Modal } from "../dialogs";
import { GridIcon, NetworkGlyph, PlayIcon, PlusIcon, RefreshIcon, ServerGlyph, StorageGlyph, TrashIcon } from "../icons";
import {
  AzureCreateWizard,
  Checkbox,
  Command,
  CommandBar,
  DataTable,
  DeploymentComplete,
  DetailsCard,
  LabConsoleFrame,
  MetricChart,
  nowIso,
  PageHeading,
  RadioCards,
  ResourceHeader,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  textareaClass,
  Toggle,
  useConsole,
  useLabState,
} from "../kit";
import { Breadcrumbs, FormSection } from "../page-parts";
import { Alert, Button, Card, Field, KeyValue, StatusPill, TextInput } from "../ui";

/* ---------------------------------------------------------------------- */
/* Views                                                                  */
/* ---------------------------------------------------------------------- */

type AksPage = "overview" | "node-pools" | "resources" | "service-mesh" | "network-policies" | "canary" | "insights";
type AcrPage = "overview" | "repositories" | "access-keys" | "iam";
type AgcPage = "overview" | "frontends" | "associations";

type View =
  | { name: "home" }
  | { name: "aks-list" }
  | { name: "aks-create" }
  | { name: "aks-deployment"; cluster: string; deploymentName: string }
  | { name: "aks"; cluster: string; page: AksPage }
  | { name: "acr-list" }
  | { name: "acr-create" }
  | { name: "acr-deployment"; registry: string; deploymentName: string }
  | { name: "acr"; registry: string; page: AcrPage }
  | { name: "agc-list" }
  | { name: "agc-create" }
  | { name: "agc-deployment"; gateway: string; deploymentName: string }
  | { name: "agc"; gateway: string; page: AgcPage };

type Dialog =
  | { kind: "manifest" }
  | { kind: "istio" }
  | { kind: "mesh" }
  | { kind: "policy" }
  | { kind: "hpa" }
  | { kind: "shift" }
  | { kind: "scale" }
  | { kind: "delete" }
  | null;

type Go = (view: View) => void;

const AKS_LABEL = "Kubernetes services";
const ACR_LABEL = "Container registries";
const AGC_LABEL = "Application Gateway for Containers";

const AKS_PAGE_LABEL: Record<AksPage, string> = {
  overview: "Overview",
  "node-pools": "Node pools",
  resources: "Kubernetes resources",
  "service-mesh": "Service mesh",
  "network-policies": "Network policies",
  canary: "Canary releases",
  insights: "Insights",
};
const ACR_PAGE_LABEL: Record<AcrPage, string> = {
  overview: "Overview",
  repositories: "Repositories",
  "access-keys": "Access keys",
  iam: "Access control (IAM)",
};
const AGC_PAGE_LABEL: Record<AgcPage, string> = { overview: "Overview", frontends: "Frontends", associations: "Associations" };

const deploymentNameFor = (prefix: string, iso: string) => `${prefix}-${iso.slice(0, 19).replace(/\D/g, "")}`;

function areaOf(view: View): "home" | "aks" | "acr" | "agc" {
  if (view.name === "home") return "home";
  if (view.name.startsWith("aks")) return "aks";
  if (view.name.startsWith("acr")) return "acr";
  return "agc";
}

/* ---------------------------------------------------------------------- */
/* Console                                                                */
/* ---------------------------------------------------------------------- */

export function KubernetesMicroservicesAzureConsole() {
  const [sim, setSim] = useLabState<AksShopState>(createInitialKubernetesMicroservicesAzureState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>(
    { name: "aks-list" },
    {
      entries: {
        aks: { name: "aks-list" },
        "container-registry": { name: "acr-list" },
        "app-gateway": { name: "agc-list" },
      },
      isHome: (view) => view.name === "home",
    },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => kubernetesMicroservicesAzureTasks(sim), [sim]);

  /** Applies a simulator result. Returns the teaching error, or null on success. */
  function run(result: SimResult, success?: ReactNode, next?: View): string | null {
    if (!result.ok) return result.error;
    setSim(result.state);
    const message = success ? { kind: "success" as const, message: success } : null;
    if (next) go(next, message);
    else setFlash(message);
    return null;
  }

  function act(result: SimResult, success?: ReactNode) {
    const error = run(result, success);
    if (error) setFlash({ kind: "error", message: error });
  }

  /** Runs a dialog action and closes the dialog when it works. */
  function submit(result: SimResult, success: ReactNode): string | null {
    const error = run(result, success);
    if (!error) setDialog(null);
    return error;
  }

  const area = areaOf(view);
  const cluster = view.name === "aks" ? findCluster(sim, view.cluster) : undefined;
  const registry = view.name === "acr" ? findRegistry(sim, view.registry) : undefined;
  const gateway = view.name === "agc" ? findGateway(sim, view.gateway) : undefined;
  const firstCluster = sim.clusters[0];

  const homeItem = { label: "Home", onSelect: () => go({ name: "home" }) };
  const serviceItems = [
    { label: AKS_LABEL, onSelect: () => go({ name: "aks-list" }) },
    { label: ACR_LABEL, onSelect: () => go({ name: "acr-list" }) },
    { label: "Application gateways", onSelect: () => go({ name: "agc-list" }) },
  ];
  const navigate = (except: string) => ({ label: "Navigate", items: [...serviceItems.filter((item) => item.label !== except), homeItem] });

  const clusterPage = (page: AksPage) => () => go(firstCluster ? { name: "aks", cluster: firstCluster.name, page } : { name: "aks-create" });

  let productLabel = "Home";
  let productIcon: ReactNode = <GridIcon width={14} height={14} />;
  let navTitle = "Home";
  let navGroups: NavGroup[] = [];

  if (area === "aks") {
    productLabel = AKS_LABEL;
    productIcon = <ServerGlyph width={14} height={14} />;
    navTitle = cluster ? cluster.name : AKS_LABEL;
    const page = view.name === "aks" ? view.page : null;
    const item = (target: AksPage) => ({
      label: AKS_PAGE_LABEL[target],
      active: page === target,
      onSelect: cluster ? () => go({ name: "aks", cluster: cluster.name, page: target }) : clusterPage(target),
    });
    navGroups = cluster
      ? [
          {
            label: "",
            items: [item("overview"), { label: "Activity log" }, { label: "Access control (IAM)" }, { label: "Tags" }, { label: "Diagnose and solve problems" }],
          },
          { label: "Kubernetes", items: [item("resources"), item("network-policies"), item("canary")] },
          {
            label: "Settings",
            items: [item("node-pools"), { label: "Cluster configuration" }, { label: "Networking" }, item("service-mesh"), { label: "Extensions + applications" }],
          },
          { label: "Monitoring", items: [item("insights"), { label: "Alerts" }, { label: "Metrics" }, { label: "Logs" }] },
          { label: "Navigate", items: [{ label: `All ${AKS_LABEL.toLowerCase()}`, onSelect: () => go({ name: "aks-list" }) }, ...navigate(AKS_LABEL).items] },
        ]
      : [
          {
            label: "",
            items: [
              { label: "Overview", active: view.name === "aks-list", onSelect: () => go({ name: "aks-list" }) },
              { label: "Node pools", onSelect: clusterPage("node-pools") },
              { label: "Kubernetes resources", onSelect: clusterPage("resources") },
              { label: "Service mesh", onSelect: clusterPage("service-mesh") },
              { label: "Network policies", onSelect: clusterPage("network-policies") },
              { label: "Canary releases", onSelect: clusterPage("canary") },
            ],
          },
          navigate(AKS_LABEL),
        ];
  } else if (area === "acr") {
    productLabel = ACR_LABEL;
    productIcon = <StorageGlyph width={14} height={14} />;
    navTitle = registry ? registry.name : ACR_LABEL;
    const page = view.name === "acr" ? view.page : null;
    const item = (target: AcrPage) => ({
      label: ACR_PAGE_LABEL[target],
      active: page === target,
      onSelect: () => registry && go({ name: "acr", registry: registry.name, page: target }),
    });
    navGroups = registry
      ? [
          { label: "", items: [item("overview"), { label: "Activity log" }, item("iam"), { label: "Tags" }, { label: "Quick start" }] },
          { label: "Settings", items: [item("access-keys"), { label: "Encryption" }, { label: "Identity" }, { label: "Networking" }] },
          { label: "Services", items: [item("repositories"), { label: "Webhooks" }, { label: "Geo-replications" }, { label: "Tasks" }] },
          { label: "Navigate", items: [{ label: `All ${ACR_LABEL.toLowerCase()}`, onSelect: () => go({ name: "acr-list" }) }, ...navigate(ACR_LABEL).items] },
        ]
      : [{ label: "", items: [{ label: "Overview", active: true, onSelect: () => go({ name: "acr-list" }) }] }, navigate(ACR_LABEL)];
  } else if (area === "agc") {
    productLabel = AGC_LABEL;
    productIcon = <NetworkGlyph width={14} height={14} />;
    navTitle = gateway ? gateway.name : "Load balancing";
    const page = view.name === "agc" ? view.page : null;
    const item = (target: AgcPage) => ({
      label: AGC_PAGE_LABEL[target],
      active: page === target,
      onSelect: () => gateway && go({ name: "agc", gateway: gateway.name, page: target }),
    });
    navGroups = gateway
      ? [
          { label: "", items: [item("overview"), { label: "Activity log" }, { label: "Access control (IAM)" }, { label: "Tags" }] },
          { label: "Settings", items: [item("frontends"), item("associations"), { label: "Properties" }, { label: "Locks" }] },
          { label: "Monitoring", items: [{ label: "Metrics" }, { label: "Diagnostic settings" }] },
          { label: "Navigate", items: [{ label: "All Application Gateways for Containers", onSelect: () => go({ name: "agc-list" }) }, ...navigate("Application gateways").items] },
        ]
      : [
          {
            label: "Load balancing",
            items: [
              { label: "Application gateways" },
              { label: AGC_LABEL, active: true, onSelect: () => go({ name: "agc-list" }) },
              { label: "Load balancers" },
              { label: "Front Door and CDN profiles" },
            ],
          },
          navigate("Application gateways"),
        ];
  }

  let content: ReactNode;
  if (view.name === "home") {
    content = <HomeView go={go} />;
  } else if (view.name === "aks-list") {
    content = <AksListView sim={sim} go={go} />;
  } else if (view.name === "aks-create") {
    content = (
      <AksCreateView
        sim={sim}
        go={go}
        onCreate={(input) => {
          const now = nowIso();
          return run(createCluster(sim, input, now), undefined, {
            name: "aks-deployment",
            cluster: input.name.trim(),
            deploymentName: deploymentNameFor("microsoft.aks", now),
          });
        }}
      />
    );
  } else if (view.name === "aks-deployment") {
    content = (
      <DeploymentComplete
        deploymentName={view.deploymentName}
        resourceGroup={findCluster(sim, view.cluster)?.resourceGroup ?? RESOURCE_GROUP}
        subscription={SUBSCRIPTION}
        resources={[{ name: view.cluster, type: "Microsoft.ContainerService/managedClusters" }]}
        onOpen={() => go({ name: "aks", cluster: view.cluster, page: "overview" })}
      />
    );
  } else if (view.name === "aks" && cluster) {
    content = (
      <ClusterView
        sim={sim}
        cluster={cluster}
        page={view.page}
        go={go}
        open={setDialog}
        onLoadTest={() => act(runLoadTest(sim, nowIso()), "Load test finished. Checkout CPU rose above the target and the HPA added pods.")}
        onPolicyTest={() => act(runPolicyTest(sim, nowIso()), "Policy test finished. See the results below.")}
        onAnalysis={() => {
          const tag = sim.canary.candidateTag;
          const result = runCanaryAnalysis(sim, nowIso());
          act(
            result,
            tag === BROKEN_TAG
              ? `Analysis failed for checkout:${tag}. The release rolled back automatically to checkout:${sim.canary.stableTag}.`
              : `Analysis passed for checkout:${tag}. It is within the ${ERROR_BUDGET_PERCENT}% error budget and ready to promote.`,
          );
        }}
        onPromote={() => act(promoteCanary(sim, nowIso()), `Promoted checkout:${sim.canary.candidateTag} to 100% of traffic.`)}
      />
    );
  } else if (view.name === "acr-list") {
    content = <AcrListView sim={sim} go={go} />;
  } else if (view.name === "acr-create") {
    content = (
      <AcrCreateView
        sim={sim}
        go={go}
        onCreate={(input) => {
          const now = nowIso();
          return run(createRegistry(sim, input, now), undefined, {
            name: "acr-deployment",
            registry: input.name.trim(),
            deploymentName: deploymentNameFor("Microsoft.ContainerRegistry", now),
          });
        }}
      />
    );
  } else if (view.name === "acr-deployment") {
    content = (
      <DeploymentComplete
        deploymentName={view.deploymentName}
        resourceGroup={findRegistry(sim, view.registry)?.resourceGroup ?? RESOURCE_GROUP}
        subscription={SUBSCRIPTION}
        resources={[{ name: view.registry, type: "Microsoft.ContainerRegistry/registries" }]}
        onOpen={() => go({ name: "acr", registry: view.registry, page: "overview" })}
      />
    );
  } else if (view.name === "acr" && registry) {
    content = (
      <RegistryView
        registry={registry}
        page={view.page}
        go={go}
        onAdminUser={(enabled) =>
          act(setAdminUser(sim, registry.name, enabled), enabled ? "Admin user enabled. Anyone with the password can push and pull." : "Admin user disabled.")
        }
      />
    );
  } else if (view.name === "agc-list") {
    content = <AgcListView sim={sim} go={go} />;
  } else if (view.name === "agc-create") {
    content = (
      <AgcCreateView
        sim={sim}
        go={go}
        onCreate={(input) => {
          const now = nowIso();
          return run(createAgc(sim, input, now), undefined, {
            name: "agc-deployment",
            gateway: input.name.trim(),
            deploymentName: deploymentNameFor("Microsoft.ServiceNetworking", now),
          });
        }}
      />
    );
  } else if (view.name === "agc-deployment") {
    content = (
      <DeploymentComplete
        deploymentName={view.deploymentName}
        resourceGroup={findGateway(sim, view.gateway)?.resourceGroup ?? RESOURCE_GROUP}
        subscription={SUBSCRIPTION}
        resources={[
          { name: view.gateway, type: "Microsoft.ServiceNetworking/trafficControllers" },
          { name: findGateway(sim, view.gateway)?.frontendName ?? "frontend", type: "Microsoft.ServiceNetworking/trafficControllers/frontends" },
        ]}
        onOpen={() => go({ name: "agc", gateway: view.gateway, page: "overview" })}
      />
    );
  } else if (view.name === "agc" && gateway) {
    content = (
      <AgcView
        sim={sim}
        gateway={gateway}
        page={view.page}
        go={go}
        onTest={() => act(testFrontend(sim, gateway.name, nowIso()), "Sent 10 requests to the frontend (simulated).")}
      />
    );
  } else {
    content = (
      <Alert kind="error" title="Resource not found">
        The resource you opened no longer exists.{" "}
        <button type="button" className="font-semibold underline" onClick={() => go({ name: "home" })}>
          Go Home
        </button>
      </Alert>
    );
  }

  const registryForCluster = cluster ? attachedRegistry(sim, cluster) : undefined;

  return (
    <LabConsoleFrame
      labId="kubernetes-microservices"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel={productLabel}
      productIcon={productIcon}
      navTitle={navTitle}
      regionLabel={LOCATION_LABEL}
      navGroups={navGroups}
      resources={() => kubernetesMicroservicesAzureResources(sim)}
    >
      {content}
      {cluster && dialog?.kind === "manifest" && (
        <YamlDialog
          title="Apply manifest"
          label="Manifest (YAML)"
          description={`Applies to ${cluster.name}. Use images from ${registryForCluster?.loginServer ?? "the attached registry"}.`}
          templateLabel="Insert manifest template"
          template={manifestTemplate(registryForCluster?.loginServer ?? "<registry>.azurecr.io")}
          initial={sim.lastManifest ?? ""}
          onClose={() => setDialog(null)}
          onApply={(yaml) => submit(applyManifest(sim, cluster.name, yaml, nowIso()), "Manifest applied. catalog and checkout are running in the shop namespace.")}
        />
      )}
      {cluster && dialog?.kind === "istio" && (
        <YamlDialog
          title="Apply Istio resources"
          label="Istio resources (YAML)"
          description="Gateway, VirtualService and DestinationRule for checkout."
          templateLabel="Insert Istio template"
          template={istioTemplate()}
          initial={sim.mesh?.yaml ?? ""}
          onClose={() => setDialog(null)}
          onApply={(yaml) => submit(applyIstioResources(sim, cluster.name, yaml, nowIso()), "Istio resources applied. The ingress gateway routes checkout traffic to subset v1.")}
        />
      )}
      {cluster && dialog?.kind === "mesh" && (
        <MeshDialog
          cluster={cluster}
          onClose={() => setDialog(null)}
          onSave={(input) => submit(configureMesh(sim, cluster.name, input), "Istio service mesh updated. Pods in shop were restarted to inject sidecars.")}
        />
      )}
      {cluster && dialog?.kind === "policy" && (
        <PolicyDialog
          sim={sim}
          onClose={() => setDialog(null)}
          onApply={(kind, yaml) => submit(applyNetworkPolicy(sim, cluster.name, { kind, yaml }, nowIso()), `Applied ${NETWORK_POLICY_TEMPLATES[kind].name}.`)}
        />
      )}
      {cluster && dialog?.kind === "hpa" && (
        <HpaDialog
          sim={sim}
          onClose={() => setDialog(null)}
          onSave={(input) => submit(saveHpa(sim, input), "The checkout Horizontal Pod Autoscaler is saved.")}
        />
      )}
      {cluster && dialog?.kind === "shift" && (
        <ShiftDialog
          sim={sim}
          onClose={() => setDialog(null)}
          onApply={(input) =>
            submit(
              shiftTraffic(sim, input, nowIso()),
              `Traffic shifted: ${input.stableWeight}% checkout:${sim.canary.stableTag}, ${input.candidateWeight}% checkout:${input.candidateTag}.`,
            )
          }
        />
      )}
      {cluster && dialog?.kind === "scale" && (
        <ScaleDialog
          cluster={cluster}
          onClose={() => setDialog(null)}
          onScale={(count) => submit(scaleNodePool(sim, cluster.name, count), `Scaled agentpool to ${count} nodes.`)}
        />
      )}
      {cluster && dialog?.kind === "delete" && (
        <ConfirmDialog
          title={`Delete ${cluster.name}`}
          description={<p>This deletes the cluster and every workload, mesh setting and policy on it. The registry stays.</p>}
          phrase={cluster.name}
          confirmLabel="Delete"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const error = run(deleteCluster(sim, cluster.name), `Deleted ${cluster.name}.`, { name: "aks-list" });
            if (error) setFlash({ kind: "error", message: error });
            setDialog(null);
          }}
        />
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Home                                                                   */
/* ---------------------------------------------------------------------- */

function HomeView({ go }: { go: Go }) {
  const cards = [
    { title: AKS_LABEL, body: "The AKS cluster, its workloads, the Istio mesh, network policies and canary releases.", view: { name: "aks-list" } as View },
    { title: ACR_LABEL, body: "The private registry that holds the catalog and checkout images.", view: { name: "acr-list" } as View },
    { title: AGC_LABEL, body: "The public frontend that sends shoppers to the Istio ingress gateway.", view: { name: "agc-list" } as View },
  ];
  return (
    <div>
      <PageHeading title="Home" description="Open a service to move catalog and checkout to AKS." />
      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map((card) => (
          <Card key={card.title}>
            <div className="px-5 py-4">
              <h2 className="font-semibold">{card.title}</h2>
              <p className="mt-1 text-[12.5px] leading-5 text-[#536780]">{card.body}</p>
              <Button variant="link" className="mt-2" onClick={() => go(card.view)}>
                Open {card.title}
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* AKS                                                                    */
/* ---------------------------------------------------------------------- */

function AksListView({ sim, go }: { sim: AksShopState; go: Go }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <div>
      <Breadcrumbs items={[{ label: "Home", onClick: () => go({ name: "home" }) }, { label: AKS_LABEL }]} />
      <PageHeading title={AKS_LABEL} description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" icon={<PlusIcon width={14} height={14} />} onClick={() => go({ name: "aks-create" })} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => setSelected([])} />
        <Command label="Manage view" />
        <Command label="Delete" disabled />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Kubernetes services"
        rows={sim.clusters}
        rowKey={(cluster) => cluster.name}
        selectable
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No Kubernetes services to display"
        emptyBody="Create a container registry first, then create an AKS cluster that pulls from it."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "aks-create" })}>
            Create Kubernetes cluster
          </Button>
        }
        columns={[
          {
            header: "Name",
            text: (cluster) => cluster.name,
            cell: (cluster) => <RowLink onClick={() => go({ name: "aks", cluster: cluster.name, page: "overview" })}>{cluster.name}</RowLink>,
          },
          { header: "Type", cell: () => "Kubernetes service" },
          { header: "Resource group", text: (cluster) => cluster.resourceGroup, cell: (cluster) => cluster.resourceGroup },
          { header: "Location", cell: () => LOCATION_LABEL },
          { header: "Kubernetes version", cell: (cluster) => cluster.version },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Succeeded (Running)</StatusIndicator> },
        ]}
      />
    </div>
  );
}

type AksTab = "basics" | "node-pools" | "networking" | "integrations" | "monitoring" | "security" | "review";
const AKS_TAB_LABEL: Record<string, AksTab> = {
  Basics: "basics",
  "Node pools": "node-pools",
  Networking: "networking",
  Integrations: "integrations",
  Monitoring: "monitoring",
  Security: "security",
};

function AksCreateView({ sim, go, onCreate }: { sim: AksShopState; go: Go; onCreate: (input: CreateClusterInput) => string | null }) {
  const [tab, setTab] = useState<AksTab>("basics");
  const [input, setInput] = useState<CreateClusterInput>(defaultClusterInput);
  const [nodeCountText, setNodeCountText] = useState(String(input.nodeCount));
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateCreateCluster(sim, input);
  const tabError = (label: string) => errors.find(([tabLabel]) => tabLabel === label)?.[1] ?? null;
  const nameError = input.name.trim() ? (errors.find(([label, message]) => label === "Basics" && !/resource group/.test(message))?.[1] ?? null) : null;
  const update = (patch: Partial<CreateClusterInput>) => {
    setInput((current) => ({ ...current, ...patch }));
    setSubmitError(null);
  };
  const cancel = () => go({ name: "aks-list" });

  return (
    <AzureCreateWizard<AksTab>
      title="Create Kubernetes cluster"
      breadcrumbs={[
        { label: "Home", onClick: () => go({ name: "home" }) },
        { label: AKS_LABEL, onClick: cancel },
        { label: "Create Kubernetes cluster" },
      ]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "node-pools", label: "Node pools", enabled: true },
        { id: "networking", label: "Networking", enabled: true },
        { id: "integrations", label: "Integrations", enabled: true },
        { id: "monitoring", label: "Monitoring", enabled: true },
        { id: "security", label: "Security", enabled: true },
        { id: "advanced", label: "Advanced", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={setTab}
      valid={errors.length === 0}
      onCancel={cancel}
      onCreate={() => setSubmitError(onCreate(input))}
    >
      {submitError && <Alert kind="error">{submitError}</Alert>}
      {tab === "basics" && (
        <>
          <FormSection title="Project details" description="Select a subscription and resource group to manage deployed resources and costs.">
            <Field id="aks-subscription" label="Subscription">
              <Select id="aks-subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
            </Field>
            <Field id="aks-rg" label="Resource group" error={tabError("Basics") && !input.resourceGroup ? "Select a resource group." : null}>
              <Select
                id="aks-rg"
                value={input.resourceGroup}
                onChange={(resourceGroup) => update({ resourceGroup })}
                options={[{ value: "", label: "Select a resource group" }, ...sim.resourceGroups.map((group) => ({ value: group, label: group }))]}
              />
            </Field>
          </FormSection>
          <FormSection title="Cluster details">
            <Field id="aks-preset" label="Cluster preset configuration" description="Presets set node count, zones, pricing tier and monitoring. You can still change each setting.">
              <Select
                id="aks-preset"
                value={input.preset}
                onChange={(value) => {
                  const preset = value as ClusterPreset;
                  update({ preset, ...PRESET_DEFAULTS[preset] });
                  setNodeCountText(String(PRESET_DEFAULTS[preset].nodeCount));
                }}
                options={[
                  { value: "production", label: "Production Standard" },
                  { value: "devtest", label: "Dev/Test" },
                ]}
              />
            </Field>
            <Field id="aks-name" label="Kubernetes cluster name" error={nameError}>
              <TextInput
                id="aks-name"
                value={input.name}
                onChange={(event) => update({ name: event.target.value })}
                placeholder={CLUSTER_NAME}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(nameError)}
              />
            </Field>
            <Field id="aks-region" label="Region">
              <Select id="aks-region" value={input.location} onChange={() => undefined} options={[{ value: LOCATION, label: `(US) ${LOCATION_LABEL}` }]} />
            </Field>
            <Checkbox label="Availability zones: Zones 1, 2, 3" checked={input.zones} onChange={(zones) => update({ zones })} />
            <Field id="aks-tier" label="AKS pricing tier">
              <Select
                id="aks-tier"
                value={input.tier}
                onChange={(tier) => update({ tier: tier as PricingTier })}
                options={[
                  { value: "Free", label: "Free" },
                  { value: "Standard", label: "Standard (uptime SLA)" },
                ]}
              />
            </Field>
            <Field id="aks-version" label="Kubernetes version">
              <Select
                id="aks-version"
                value={input.version}
                onChange={(version) => update({ version })}
                options={KUBERNETES_VERSIONS.map((version, index) => ({ value: version, label: index === 0 ? `${version} (default)` : version }))}
              />
            </Field>
            <Field id="aks-upgrade" label="Automatic upgrade">
              <Select id="aks-upgrade" value="patch" onChange={() => undefined} options={[{ value: "patch", label: "Enabled with patch (recommended)" }]} disabled />
            </Field>
            <Field id="aks-auth" label="Authentication and Authorization">
              <Select
                id="aks-auth"
                value="entra"
                onChange={() => undefined}
                options={[{ value: "entra", label: "Microsoft Entra ID authentication with Azure RBAC" }]}
                disabled
              />
            </Field>
          </FormSection>
        </>
      )}
      {tab === "node-pools" && (
        <FormSection title="Node pools" description="The system node pool runs the cluster's core pods and, in this lab, the shop workloads.">
          <DataTable
            variant="azure"
            label="Node pools"
            rows={[input]}
            rowKey={() => "agentpool"}
            columns={[
              { header: "Name", cell: () => "agentpool" },
              { header: "Mode", cell: () => "System" },
              { header: "OS SKU", cell: () => "Ubuntu Linux" },
              { header: "Availability zones", cell: (row) => (row.zones ? "1, 2, 3" : "None") },
              { header: "Node size", cell: (row) => row.vmSize },
              { header: "Node count", cell: (row) => row.nodeCount },
            ]}
          />
          <Field id="aks-node-size" label="Node size">
            <Select id="aks-node-size" value={input.vmSize} onChange={(vmSize) => update({ vmSize })} options={NODE_SIZES} />
          </Field>
          <Field id="aks-scale" label="Scale method">
            <Select id="aks-scale" value="manual" onChange={() => undefined} options={[{ value: "manual", label: "Manual" }]} disabled />
          </Field>
          <Field
            id="aks-node-count"
            label="Node count"
            description="Pods move to other nodes when one node is upgraded or fails, so production clusters run at least 3."
            error={tabError("Node pools")}
          >
            <TextInput
              id="aks-node-count"
              type="number"
              min={1}
              max={100}
              value={nodeCountText}
              onChange={(event) => {
                setNodeCountText(event.target.value);
                update({ nodeCount: event.target.value.trim() === "" ? Number.NaN : Number(event.target.value) });
              }}
            />
          </Field>
          {input.nodeCount === 1 && (
            <Alert kind="warning">A single node is a single point of failure. Every pod stops while that node is upgraded or restarted.</Alert>
          )}
        </FormSection>
      )}
      {tab === "networking" && (
        <FormSection title="Container networking" description="Choose how pods get IP addresses and which engine enforces network policies.">
          <RadioCards<NetworkPlugin>
            legend="Network configuration"
            name="aks-network"
            value={input.networkPlugin}
            onChange={(networkPlugin) => update({ networkPlugin })}
            columns={1}
            options={[
              { value: "azure-cni-overlay", label: NETWORK_PLUGIN_LABELS["azure-cni-overlay"], description: "Pods get IPs from a private overlay range. Nodes use the virtual network.", badge: "Recommended" },
              { value: "azure-cni-node-subnet", label: NETWORK_PLUGIN_LABELS["azure-cni-node-subnet"], description: `Pods get IPs directly from ${VNET_NAME}/aks-subnet.` },
              { value: "kubenet", label: NETWORK_PLUGIN_LABELS.kubenet, description: "Legacy: pods use NAT behind the node IP. Retiring." },
            ]}
          />
          <Field id="aks-policy" label="Network policy" description="Without an engine, Kubernetes NetworkPolicy objects are stored but not enforced." error={tabError("Networking")}>
            <Select
              id="aks-policy"
              value={input.networkPolicy}
              onChange={(networkPolicy) => update({ networkPolicy: networkPolicy as NetworkPolicyEngine })}
              options={(["none", "calico", "azure"] as NetworkPolicyEngine[]).map((value) => ({ value, label: NETWORK_POLICY_LABELS[value] }))}
            />
          </Field>
          <Field id="aks-dns" label="DNS name prefix">
            <TextInput id="aks-dns" value={`${input.name.trim() || CLUSTER_NAME}-dns`} disabled readOnly />
          </Field>
        </FormSection>
      )}
      {tab === "integrations" && (
        <FormSection title="Azure Container Registry" description="Attaching a registry grants the cluster's kubelet managed identity the AcrPull role, so pods can pull images without a password.">
          {sim.registries.length === 0 && (
            <Alert kind="info">No registries in this subscription yet. Create one in Container registries first, then come back.</Alert>
          )}
          <Field id="aks-acr" label="Container registry" error={tabError("Integrations")}>
            <Select
              id="aks-acr"
              value={input.registry}
              onChange={(value) => update({ registry: value })}
              options={[{ value: "", label: "None" }, ...sim.registries.map((registry) => ({ value: registry.name, label: registry.name }))]}
            />
          </Field>
          <Checkbox label="Azure Policy" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
          <p className="text-[12.5px] text-[#536780]">The Istio-based service mesh add-on is turned on later from the cluster&apos;s Service mesh page.</p>
        </FormSection>
      )}
      {tab === "monitoring" && (
        <FormSection title="Azure Monitor" description="Container insights collects node and pod metrics and container logs into a Log Analytics workspace.">
          <Checkbox label="Enable Container insights" checked={input.monitoring} onChange={(monitoring) => update({ monitoring })} />
          <Checkbox label="Enable Prometheus metrics" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
          <Checkbox label="Enable Grafana" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
        </FormSection>
      )}
      {tab === "security" && (
        <FormSection title="Cluster identity" description="The identity the cluster uses to manage Azure resources such as load balancers and disks.">
          <RadioCards<ClusterIdentity>
            legend="Cluster identity"
            name="aks-identity"
            value={input.identity}
            onChange={(identity) => update({ identity })}
            columns={1}
            options={[
              { value: "system-assigned", label: IDENTITY_LABELS["system-assigned"], description: "Azure creates and rotates the credentials. Nothing to store." },
              { value: "service-principal", label: IDENTITY_LABELS["service-principal"], description: "You manage a client secret that expires and must be rotated." },
            ]}
          />
        </FormSection>
      )}
      {tab === "review" && (
        <>
          {errors.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-[13px] text-[#7a1d28]">
              {errors.map(([label, message]) => (
                <li key={message}>
                  <button type="button" className="font-semibold underline" onClick={() => setTab(AKS_TAB_LABEL[label] ?? "basics")}>
                    {label}
                  </button>
                  : {message}
                </li>
              ))}
            </ul>
          )}
          <DetailsCard
            title="Summary"
            items={[
              { label: "Resource group", value: input.resourceGroup || "Not selected" },
              { label: "Kubernetes cluster name", value: input.name || "Not set" },
              { label: "Kubernetes version", value: input.version },
              { label: "Node pool", value: `agentpool: ${Number.isFinite(input.nodeCount) ? input.nodeCount : "?"} x ${input.vmSize}` },
              { label: "Network configuration", value: NETWORK_PLUGIN_LABELS[input.networkPlugin] },
              { label: "Network policy", value: NETWORK_POLICY_LABELS[input.networkPolicy] },
              { label: "Container registry", value: input.registry || "None" },
              { label: "Container insights", value: input.monitoring ? "Enabled" : "Disabled" },
              { label: "Cluster identity", value: IDENTITY_LABELS[input.identity] },
            ]}
          />
        </>
      )}
    </AzureCreateWizard>
  );
}

function ClusterView({
  sim,
  cluster,
  page,
  go,
  open,
  onLoadTest,
  onPolicyTest,
  onAnalysis,
  onPromote,
}: {
  sim: AksShopState;
  cluster: AksCluster;
  page: AksPage;
  go: Go;
  open: (dialog: Dialog) => void;
  onLoadTest: () => void;
  onPolicyTest: () => void;
  onAnalysis: () => void;
  onPromote: () => void;
}) {
  const title = page === "overview" ? cluster.name : `${cluster.name} | ${AKS_PAGE_LABEL[page]}`;
  return (
    <div>
      <ResourceHeader
        title={title}
        subtitle="Kubernetes service"
        icon={<ServerGlyph width={20} height={20} />}
        crumbs={[
          { label: "Home", onClick: () => go({ name: "home" }) },
          { label: AKS_LABEL, onClick: () => go({ name: "aks-list" }) },
          { label: cluster.name },
        ]}
      />
      {page === "overview" && <ClusterOverview sim={sim} cluster={cluster} open={open} />}
      {page === "node-pools" && <NodePoolsPage cluster={cluster} open={open} />}
      {page === "resources" && <ResourcesPage sim={sim} open={open} onLoadTest={onLoadTest} />}
      {page === "service-mesh" && <ServiceMeshPage sim={sim} cluster={cluster} open={open} />}
      {page === "network-policies" && <NetworkPoliciesPage sim={sim} cluster={cluster} open={open} onPolicyTest={onPolicyTest} />}
      {page === "canary" && <CanaryPage sim={sim} open={open} onAnalysis={onAnalysis} onPromote={onPromote} />}
      {page === "insights" && <InsightsPage sim={sim} cluster={cluster} />}
    </div>
  );
}

function ClusterOverview({ sim, cluster, open }: { sim: AksShopState; cluster: AksCluster; open: (dialog: Dialog) => void }) {
  const registry = attachedRegistry(sim, cluster);
  return (
    <>
      <CommandBar>
        <Command label="Connect" />
        <Command label="Start" disabled />
        <Command label="Stop" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={() => open({ kind: "delete" })} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      {cluster.nodePool.nodeCount === 1 && (
        <div className="mb-4">
          <Alert kind="warning" title="This cluster has a single node">
            Upgrades and node failures take every pod offline. Scale agentpool to 3 nodes on Node pools.
          </Alert>
        </div>
      )}
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Resource group", value: cluster.resourceGroup },
          { label: "Status", value: <StatusIndicator tone="ok">Succeeded (Running)</StatusIndicator> },
          { label: "Location", value: LOCATION_LABEL },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Kubernetes version", value: cluster.version },
          { label: "API server address", value: <span className="break-all font-mono text-[12.5px]">{cluster.fqdn}</span> },
          { label: "Pricing tier", value: cluster.tier },
          { label: "Node pools", value: `1 node pool (${cluster.nodePool.nodeCount} x ${cluster.nodePool.vmSize})` },
          { label: "Network configuration", value: NETWORK_PLUGIN_LABELS[cluster.networkPlugin] },
          { label: "Network policy", value: NETWORK_POLICY_LABELS[cluster.networkPolicy] },
          { label: "Cluster identity", value: IDENTITY_LABELS[cluster.identity] },
          { label: "Kubelet identity", value: cluster.kubeletIdentity },
          { label: "Container registry", value: registry ? `${registry.loginServer} (AcrPull)` : "None attached" },
          { label: "Container insights", value: cluster.monitoring ? "Enabled" : "Disabled" },
          { label: "Service mesh", value: cluster.istio ? `Istio ${cluster.istio.revision}` : "Disabled" },
        ]}
      />
    </>
  );
}

function NodePoolsPage({ cluster, open }: { cluster: AksCluster; open: (dialog: Dialog) => void }) {
  return (
    <>
      <CommandBar>
        <Command label="+ Add node pool" />
        <Command label="Scale node pool" onClick={() => open({ kind: "scale" })} />
        <Command label="Upgrade Kubernetes" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Node pools"
        rows={[cluster.nodePool]}
        rowKey={(pool) => pool.name}
        columns={[
          { header: "Name", cell: (pool) => pool.name },
          { header: "Provisioning state", cell: () => <StatusIndicator tone="ok">Succeeded</StatusIndicator> },
          { header: "Mode", cell: (pool) => pool.mode },
          { header: "Kubernetes version", cell: () => cluster.version },
          { header: "Node size", cell: (pool) => pool.vmSize },
          { header: "Node count", cell: (pool) => pool.nodeCount },
          { header: "Availability zones", cell: (pool) => (pool.zones.length ? pool.zones.join(", ") : "None") },
        ]}
      />
    </>
  );
}

type ResourcesTab = "workloads" | "services" | "autoscaling";

function ResourcesPage({ sim, open, onLoadTest }: { sim: AksShopState; open: (dialog: Dialog) => void; onLoadTest: () => void }) {
  const [tab, setTab] = useState<ResourcesTab>("workloads");
  const loadTest = sim.loadTests[0];
  return (
    <>
      <CommandBar>
        <Command label="Apply manifest" icon={<PlusIcon width={14} height={14} />} onClick={() => open({ kind: "manifest" })} />
        <Command label="Create autoscaler" onClick={() => open({ kind: "hpa" })} />
        <Command label="Load test (simulated)" icon={<PlayIcon width={14} height={14} />} onClick={onLoadTest} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <Tabs<ResourcesTab>
        label="Kubernetes resources"
        tabs={[
          { id: "workloads", label: "Workloads" },
          { id: "services", label: "Services and ingresses" },
          { id: "autoscaling", label: "Autoscaling" },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "workloads" && (
        <DataTable
          variant="azure"
          label="Deployments"
          rows={sim.workloads}
          rowKey={(workload) => workload.name}
          filterPlaceholder="Filter by deployment name"
          emptyTitle="No deployments in the shop namespace"
          emptyBody="Choose Apply manifest and start from the manifest template."
          columns={[
            { header: "Name", text: (workload) => workload.name, cell: (workload) => <span className="font-medium">{workload.name}</span> },
            { header: "Namespace", cell: (workload) => workload.namespace },
            { header: "Ready", cell: (workload) => `${workload.readyReplicas}/${workload.replicas}` },
            { header: "Image", cell: (workload) => <span className="font-mono text-[12px]">{workload.image}</span> },
            { header: "Probes", cell: (workload) => (workload.readinessPath ? `readiness + liveness ${workload.readinessPath}` : "None") },
            { header: "Requests / limits", cell: (workload) => `${workload.cpuRequest}${workload.memoryRequest ? `, ${workload.memoryRequest}` : ""} / ${workload.cpuLimit}${workload.memoryLimit ? `, ${workload.memoryLimit}` : ""}` },
            { header: "Istio sidecar", cell: (workload) => (workload.sidecar ? <StatusPill tone="on">Injected</StatusPill> : <StatusPill tone="off">None</StatusPill>) },
          ]}
        />
      )}
      {tab === "services" && (
        <DataTable
          variant="azure"
          label="Services"
          rows={sim.services}
          rowKey={(service) => service.name}
          emptyTitle="No services"
          columns={[
            { header: "Name", cell: (service) => <span className="font-medium">{service.name}</span> },
            { header: "Namespace", cell: (service) => service.namespace },
            { header: "Type", cell: (service) => service.type },
            { header: "Cluster IP", cell: (service) => service.clusterIP },
            { header: "Ports", cell: (service) => `${service.port}/TCP` },
          ]}
        />
      )}
      {tab === "autoscaling" && (
        <div className="space-y-4">
          <DataTable
            variant="azure"
            label="Horizontal Pod Autoscalers"
            rows={sim.hpa ? [sim.hpa] : []}
            rowKey={(hpa) => hpa.name}
            emptyTitle="No Horizontal Pod Autoscalers"
            emptyBody="Choose Create autoscaler to scale checkout on CPU."
            columns={[
              { header: "Name", cell: (hpa) => <span className="font-medium">{hpa.name}</span> },
              { header: "Target", cell: (hpa) => hpa.target },
              { header: "Min pods", cell: (hpa) => hpa.minReplicas },
              { header: "Max pods", cell: (hpa) => hpa.maxReplicas },
              { header: "CPU target", cell: (hpa) => `${hpa.targetCpu}%` },
              { header: "Current", cell: (hpa) => `${hpa.currentReplicas} pods at ${hpa.currentCpu}% CPU` },
            ]}
          />
          {loadTest && (
            <Alert kind={loadTest.passed ? "success" : "warning"} title={loadTest.passed ? "Checkout scaled out" : "Checkout did not scale"}>
              CPU reached {loadTest.observedCpu}% of the request. The HPA went from {loadTest.beforeReplicas} to {loadTest.afterReplicas} pods.
            </Alert>
          )}
        </div>
      )}
    </>
  );
}

function ServiceMeshPage({ sim, cluster, open }: { sim: AksShopState; cluster: AksCluster; open: (dialog: Dialog) => void }) {
  const istio = cluster.istio;
  const mesh = sim.mesh;
  return (
    <>
      <CommandBar>
        <Command label="Configure mesh" onClick={() => open({ kind: "mesh" })} />
        <Command label="Apply Istio resources" icon={<PlusIcon width={14} height={14} />} onClick={() => open({ kind: "istio" })} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <DetailsCard
        title="Istio-based service mesh add-on"
        items={[
          { label: "Status", value: istio ? <StatusIndicator tone="ok">Enabled</StatusIndicator> : <StatusIndicator tone="stopped">Disabled</StatusIndicator> },
          { label: "Revision", value: istio?.revision ?? "-" },
          { label: "External ingress gateway", value: istio?.externalIngress ? `${ISTIO_INGRESS_NAMESPACE}/${ISTIO_EXTERNAL_GATEWAY}` : "Disabled" },
          { label: "Internal ingress gateway", value: istio?.internalIngress ? "Enabled" : "Disabled" },
          { label: "Sidecar injection", value: istio?.injectedNamespaces.length ? `Namespace ${istio.injectedNamespaces.join(", ")} (istio.io/rev=${istio.revision})` : "No namespaces" },
        ]}
      />
      <Card title="Istio resources" description="Traffic rules in the shop namespace." className="mb-4">
        <div className="border-t border-[#eef2f7] px-5 py-4">
          {mesh ? (
            <dl className="grid gap-4 sm:grid-cols-3">
              <KeyValue label="Gateway">
                {mesh.gateway.name} (selector istio: {mesh.gateway.selector}, port 80)
              </KeyValue>
              <KeyValue label="VirtualService checkout">{mesh.virtualService.routes.map((route) => `${route.subset} ${route.weight}%`).join(", ")}</KeyValue>
              <KeyValue label="DestinationRule checkout">Subsets {mesh.destinationRule.subsets.join(", ")}</KeyValue>
            </dl>
          ) : (
            <p className="text-[13px] text-[#536780]">No Istio resources yet. Turn on the add-on, then choose Apply Istio resources.</p>
          )}
        </div>
      </Card>
    </>
  );
}

function NetworkPoliciesPage({
  sim,
  cluster,
  open,
  onPolicyTest,
}: {
  sim: AksShopState;
  cluster: AksCluster;
  open: (dialog: Dialog) => void;
  onPolicyTest: () => void;
}) {
  const test = sim.policyTests[0];
  return (
    <>
      <CommandBar>
        <Command label="Apply policy" icon={<PlusIcon width={14} height={14} />} onClick={() => open({ kind: "policy" })} />
        <Command label="Policy test (simulated)" icon={<PlayIcon width={14} height={14} />} onClick={onPolicyTest} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <p className="mb-3 text-[13px] text-[#334a68]">
        Network policy engine: <strong>{NETWORK_POLICY_LABELS[cluster.networkPolicy]}</strong>
        {cluster.networkPolicy === "none" && " (policies are not enforced)"}
      </p>
      <DataTable
        variant="azure"
        label="Network policies"
        rows={sim.networkPolicies}
        rowKey={(policy) => policy.name}
        emptyTitle="No network policies"
        emptyBody="Every pod can reach every other pod. Start with a default deny."
        columns={[
          { header: "Name", cell: (policy) => <span className="font-medium">{policy.name}</span> },
          { header: "Namespace", cell: (policy) => policy.namespace },
          { header: "Rule", cell: (policy) => NETWORK_POLICY_TEMPLATES[policy.kind].label },
        ]}
      />
      {test && (
        <div className="mt-4 space-y-3">
          <Alert kind={test.passed ? "success" : "warning"} title={test.passed ? "Policy test passed" : "Policy test found open or blocked paths"}>
            {test.passed ? "Only the intended paths are open." : "Compare expected and actual results below."}
          </Alert>
          <DataTable
            variant="azure"
            label="Policy test results"
            rows={test.checks}
            rowKey={(check) => `${check.from}->${check.to}`}
            columns={[
              { header: "From", cell: (check) => check.from },
              { header: "To", cell: (check) => check.to },
              { header: "Expected", cell: (check) => check.expected },
              {
                header: "Actual",
                cell: (check) => <StatusIndicator tone={check.actual === check.expected ? "ok" : "error"}>{check.actual}</StatusIndicator>,
              },
              { header: "Why", cell: (check) => <span className="whitespace-normal">{check.explanation}</span> },
            ]}
          />
        </div>
      )}
    </>
  );
}

function CanaryPage({
  sim,
  open,
  onAnalysis,
  onPromote,
}: {
  sim: AksShopState;
  open: (dialog: Dialog) => void;
  onAnalysis: () => void;
  onPromote: () => void;
}) {
  const canary = sim.canary;
  const analysis = canary.lastAnalysis;
  const canPromote = Boolean(canary.candidateTag && canary.candidateWeight > 0 && analysis?.passed && analysis.candidateTag === canary.candidateTag);
  return (
    <>
      <CommandBar>
        <Command label="Shift traffic" onClick={() => open({ kind: "shift" })} />
        <Command label="Run analysis (simulated)" icon={<PlayIcon width={14} height={14} />} onClick={onAnalysis} />
        <Command label="Promote" onClick={onPromote} disabled={!canPromote} title={canPromote ? undefined : "Run a passing analysis first"} />
      </CommandBar>
      <p className="mb-3 text-[12.5px] text-[#536780]">
        Canary releases is a simulated page. It edits the Istio VirtualService weights for checkout and runs a metric check against a {ERROR_BUDGET_PERCENT}% error budget.
      </p>
      <DetailsCard
        title="Current routing"
        items={[
          { label: "Stable", value: `checkout:${canary.stableTag} at ${canary.stableWeight}%` },
          { label: "Canary", value: canary.candidateTag ? `checkout:${canary.candidateTag} at ${canary.candidateWeight}%` : "None" },
          { label: "Error budget", value: `${ERROR_BUDGET_PERCENT}% errors` },
        ]}
      />
      {analysis && (
        <div className="mb-4">
          <Alert kind={analysis.passed ? "success" : "error"} title={analysis.passed ? "The canary is within the error budget" : "Automatic rollback"}>
            checkout:{analysis.candidateTag}: {analysis.requests} requests, error rate {analysis.errorRate}%, p95 latency {analysis.p95LatencyMs} ms.
            {analysis.passed ? " Choose Promote to send 100% to it." : ` The release returned 100% of traffic to checkout:${canary.stableTag}.`}
          </Alert>
        </div>
      )}
      <DataTable
        variant="azure"
        label="Release history"
        rows={canary.history}
        rowKey={(event) => `${event.at}-${event.kind}-${event.candidateTag}-${canary.history.indexOf(event)}`}
        emptyTitle="No releases yet"
        emptyBody="Choose Shift traffic to send a small share to a candidate."
        columns={[
          { header: "Event", cell: (event) => event.kind },
          { header: "Weights", cell: (event) => `${event.stableTag} ${event.stableWeight}% / ${event.candidateTag} ${event.candidateWeight}%` },
          { header: "Details", cell: (event) => <span className="whitespace-normal">{event.note}</span> },
        ]}
      />
    </>
  );
}

function InsightsPage({ sim, cluster }: { sim: AksShopState; cluster: AksCluster }) {
  if (!cluster.monitoring) {
    return <Alert kind="warning" title="Container insights is off">This cluster sends no metrics or logs to Azure Monitor. Create the cluster with Container insights enabled.</Alert>;
  }
  const test = sim.loadTests[0];
  const points = test ? [18, 24, test.observedCpu, 70, Math.round((test.observedCpu * test.beforeReplicas) / test.afterReplicas)] : [18, 19, 18, 20, 18];
  return (
    <MetricChart
      title="checkout CPU (% of request)"
      points={points}
      labels={["-20m", "-15m", "-10m", "-5m", "now"]}
      threshold={sim.hpa?.targetCpu}
      summary={test ? `Load test peak ${test.observedCpu}%. Pods: ${test.beforeReplicas} to ${test.afterReplicas}.` : "No load test yet."}
    />
  );
}

/* ---------------------------------------------------------------------- */
/* Container registry                                                     */
/* ---------------------------------------------------------------------- */

function AcrListView({ sim, go }: { sim: AksShopState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[{ label: "Home", onClick: () => go({ name: "home" }) }, { label: ACR_LABEL }]} />
      <PageHeading title={ACR_LABEL} description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" icon={<PlusIcon width={14} height={14} />} onClick={() => go({ name: "acr-create" })} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
        <Command label="Delete" disabled />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Container registries"
        rows={sim.registries}
        rowKey={(registry) => registry.name}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No container registries to display"
        emptyBody="Create a registry for the catalog and checkout images."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "acr-create" })}>
            Create container registry
          </Button>
        }
        columns={[
          {
            header: "Name",
            text: (registry) => registry.name,
            cell: (registry) => <RowLink onClick={() => go({ name: "acr", registry: registry.name, page: "overview" })}>{registry.name}</RowLink>,
          },
          { header: "Resource group", cell: (registry) => registry.resourceGroup },
          { header: "Location", cell: () => LOCATION_LABEL },
          { header: "Pricing plan", cell: (registry) => registry.sku },
          { header: "Login server", cell: (registry) => registry.loginServer },
        ]}
      />
    </div>
  );
}

function AcrCreateView({ sim, go, onCreate }: { sim: AksShopState; go: Go; onCreate: (input: CreateRegistryInput) => string | null }) {
  const [tab, setTab] = useState<"basics" | "review">("basics");
  const [input, setInput] = useState<CreateRegistryInput>(defaultRegistryInput);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const nameError = validateRegistryName(sim, input.name);
  const valid = Boolean(input.resourceGroup) && !nameError;
  const cancel = () => go({ name: "acr-list" });
  const update = (patch: Partial<CreateRegistryInput>) => {
    setInput((current) => ({ ...current, ...patch }));
    setSubmitError(null);
  };
  return (
    <AzureCreateWizard<"basics" | "review">
      title="Create container registry"
      breadcrumbs={[{ label: "Home", onClick: () => go({ name: "home" }) }, { label: ACR_LABEL, onClick: cancel }, { label: "Create container registry" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "networking", label: "Networking", enabled: false },
        { id: "encryption", label: "Encryption", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={setTab}
      valid={valid}
      onCancel={cancel}
      onCreate={() => setSubmitError(onCreate(input))}
    >
      {submitError && <Alert kind="error">{submitError}</Alert>}
      {tab === "basics" && (
        <>
          <FormSection title="Project details">
            <Field id="acr-subscription" label="Subscription">
              <Select id="acr-subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
            </Field>
            <Field id="acr-rg" label="Resource group">
              <Select
                id="acr-rg"
                value={input.resourceGroup}
                onChange={(resourceGroup) => update({ resourceGroup })}
                options={[{ value: "", label: "Select a resource group" }, ...sim.resourceGroups.map((group) => ({ value: group, label: group }))]}
              />
            </Field>
          </FormSection>
          <FormSection title="Instance details">
            <Field id="acr-name" label="Registry name" description="5 to 50 letters and numbers. It becomes <name>.azurecr.io." error={input.name.trim() ? nameError : null}>
              <TextInput
                id="acr-name"
                value={input.name}
                onChange={(event) => update({ name: event.target.value })}
                placeholder="acrshopyourname"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(input.name.trim() && nameError)}
              />
            </Field>
            <Field id="acr-location" label="Location">
              <Select id="acr-location" value={LOCATION} onChange={() => undefined} options={[{ value: LOCATION, label: LOCATION_LABEL }]} />
            </Field>
            <Field id="acr-sku" label="Pricing plan">
              <Select
                id="acr-sku"
                value={input.sku}
                onChange={(sku) => update({ sku: sku as AcrSku })}
                options={["Basic", "Standard", "Premium"].map((sku) => ({ value: sku, label: sku }))}
              />
            </Field>
            <p className="text-[12.5px] text-[#536780]">
              The admin user is off for new registries. The lab&apos;s build pipeline pushes catalog:v1 and checkout:v1, v2 and v3-broken after creation (simulated).
            </p>
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <DetailsCard
          title="Summary"
          items={[
            { label: "Resource group", value: input.resourceGroup || "Not selected" },
            { label: "Registry name", value: input.name || "Not set" },
            { label: "Login server", value: input.name ? `${input.name.toLowerCase()}.azurecr.io` : "-" },
            { label: "Pricing plan", value: input.sku },
          ]}
        />
      )}
    </AzureCreateWizard>
  );
}

function RegistryView({ registry, page, go, onAdminUser }: { registry: AcrRegistry; page: AcrPage; go: Go; onAdminUser: (enabled: boolean) => void }) {
  const title = page === "overview" ? registry.name : `${registry.name} | ${ACR_PAGE_LABEL[page]}`;
  return (
    <div>
      <ResourceHeader
        title={title}
        subtitle="Container registry"
        icon={<StorageGlyph width={20} height={20} />}
        crumbs={[{ label: "Home", onClick: () => go({ name: "home" }) }, { label: ACR_LABEL, onClick: () => go({ name: "acr-list" }) }, { label: registry.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Import image" />
            <Command label="Update" />
            <Command label="Delete" disabled />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: registry.resourceGroup },
              { label: "Location", value: LOCATION_LABEL },
              { label: "Login server", value: registry.loginServer },
              { label: "Pricing plan", value: registry.sku },
              { label: "Admin user", value: registry.adminUser ? "Enabled" : "Disabled" },
              { label: "Repositories", value: registry.repositories.length },
            ]}
          />
        </>
      )}
      {page === "repositories" && (
        <DataTable
          variant="azure"
          label="Repositories"
          rows={registry.repositories}
          rowKey={(repo) => repo.name}
          columns={[
            { header: "Repository", cell: (repo) => <span className="font-medium">{repo.name}</span> },
            { header: "Tags", cell: (repo) => repo.tags.join(", ") },
            { header: "Image", cell: (repo) => <span className="font-mono text-[12px]">{`${registry.loginServer}/${repo.name}`}</span> },
          ]}
        />
      )}
      {page === "access-keys" && (
        <Card title="Access keys" className="mb-4">
          <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
            <KeyValue label="Login server">{registry.loginServer}</KeyValue>
            <Toggle label="Admin user" checked={registry.adminUser} onChange={onAdminUser} />
            <p className="text-[12.5px] text-[#536780]">
              The admin user is one shared username and password with push and pull rights. Keep it off and grant AcrPull to managed identities instead.
            </p>
          </div>
        </Card>
      )}
      {page === "iam" && (
        <DataTable
          variant="azure"
          label="Role assignments"
          rows={registry.roleAssignments}
          rowKey={(assignment) => `${assignment.role}-${assignment.principal}`}
          emptyTitle="No role assignments"
          emptyBody="Attaching the registry to an AKS cluster grants AcrPull to its kubelet identity."
          columns={[
            { header: "Role", cell: (assignment) => assignment.role },
            { header: "Name", cell: (assignment) => assignment.principal },
            { header: "Type", cell: (assignment) => assignment.principalType },
            { header: "Scope", cell: () => "This resource" },
          ]}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Application Gateway for Containers                                     */
/* ---------------------------------------------------------------------- */

function AgcListView({ sim, go }: { sim: AksShopState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[{ label: "Home", onClick: () => go({ name: "home" }) }, { label: "Load balancing" }, { label: AGC_LABEL }]} />
      <PageHeading title={AGC_LABEL} description="Load balancing | Layer 7 application load balancing for Kubernetes workloads" />
      <CommandBar>
        <Command label="+ Create" icon={<PlusIcon width={14} height={14} />} onClick={() => go({ name: "agc-create" })} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
        <Command label="Delete" disabled />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Application Gateways for Containers"
        rows={sim.gateways}
        rowKey={(gateway) => gateway.name}
        emptyTitle="No Application Gateways for Containers to display"
        emptyBody="Create one with a frontend that forwards to the Istio ingress gateway."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "agc-create" })}>
            Create Application Gateway for Containers
          </Button>
        }
        columns={[
          {
            header: "Name",
            text: (gateway) => gateway.name,
            cell: (gateway) => <RowLink onClick={() => go({ name: "agc", gateway: gateway.name, page: "overview" })}>{gateway.name}</RowLink>,
          },
          { header: "Resource group", cell: (gateway) => gateway.resourceGroup },
          { header: "Location", cell: () => LOCATION_LABEL },
          { header: "Frontend", cell: (gateway) => gateway.fqdn },
        ]}
      />
    </div>
  );
}

type AgcTab = "basics" | "frontends" | "association" | "review";
const AGC_TAB_LABEL: Record<string, AgcTab> = { Basics: "basics", Frontends: "frontends", Association: "association" };

function AgcCreateView({ sim, go, onCreate }: { sim: AksShopState; go: Go; onCreate: (input: CreateAgcInput) => string | null }) {
  const [tab, setTab] = useState<AgcTab>("basics");
  const [input, setInput] = useState<CreateAgcInput>(defaultAgcInput);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateCreateAgc(sim, input);
  const cancel = () => go({ name: "agc-list" });
  const update = (patch: Partial<CreateAgcInput>) => {
    setInput((current) => ({ ...current, ...patch }));
    setSubmitError(null);
  };
  const cluster = findCluster(sim, CLUSTER_NAME);
  return (
    <AzureCreateWizard<AgcTab>
      title="Create Application Gateway for Containers"
      breadcrumbs={[{ label: "Home", onClick: () => go({ name: "home" }) }, { label: AGC_LABEL, onClick: cancel }, { label: "Create" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "frontends", label: "Frontends", enabled: true },
        { id: "association", label: "Association", enabled: true },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={setTab}
      valid={errors.length === 0}
      onCancel={cancel}
      onCreate={() => setSubmitError(onCreate(input))}
    >
      {submitError && <Alert kind="error">{submitError}</Alert>}
      {tab === "basics" && (
        <FormSection title="Project details">
          <Field id="agc-rg" label="Resource group">
            <Select
              id="agc-rg"
              value={input.resourceGroup}
              onChange={(resourceGroup) => update({ resourceGroup })}
              options={[{ value: "", label: "Select a resource group" }, ...sim.resourceGroups.map((group) => ({ value: group, label: group }))]}
            />
          </Field>
          <Field id="agc-name" label="Name">
            <TextInput id="agc-name" value={input.name} onChange={(event) => update({ name: event.target.value })} placeholder="agc-shop" autoComplete="off" />
          </Field>
          <Field id="agc-region" label="Region">
            <Select id="agc-region" value={LOCATION} onChange={() => undefined} options={[{ value: LOCATION, label: LOCATION_LABEL }]} />
          </Field>
        </FormSection>
      )}
      {tab === "frontends" && (
        <FormSection title="Frontends" description="A frontend gets a generated public FQDN. Shoppers send HTTP requests to it.">
          <Field id="agc-frontend" label="Frontend name">
            <TextInput id="agc-frontend" value={input.frontendName} onChange={(event) => update({ frontendName: event.target.value })} placeholder="fe-shop" autoComplete="off" />
          </Field>
        </FormSection>
      )}
      {tab === "association" && (
        <FormSection title="Association" description="The association places the gateway's proxies in a delegated subnet of the cluster's virtual network.">
          <Field id="agc-vnet" label="Virtual network">
            <Select id="agc-vnet" value={VNET_NAME} onChange={() => undefined} options={[{ value: VNET_NAME, label: VNET_NAME }]} disabled />
          </Field>
          <Field id="agc-subnet" label="Subnet" error={input.subnet !== AGC_SUBNET ? errors.find(([label]) => label === "Association")?.[1] : null}>
            <Select id="agc-subnet" value={input.subnet} onChange={(subnet) => update({ subnet })} options={SUBNETS} />
          </Field>
          <Field
            id="agc-backend"
            label="Backend (simulated)"
            description="In AKS, the ALB Controller links frontend routes to Kubernetes services. This lab sets the target here."
          >
            <Select
              id="agc-backend"
              value={input.backend}
              onChange={(backend) => update({ backend })}
              options={[
                { value: "", label: "Select a backend" },
                { value: ISTIO_BACKEND, label: `${cluster?.name ?? CLUSTER_NAME}: ${ISTIO_BACKEND} (Istio external ingress)` },
              ]}
            />
          </Field>
        </FormSection>
      )}
      {tab === "review" && (
        <>
          {errors.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-[13px] text-[#7a1d28]">
              {errors.map(([label, message]) => (
                <li key={message}>
                  <button type="button" className="font-semibold underline" onClick={() => setTab(AGC_TAB_LABEL[label] ?? "basics")}>
                    {label}
                  </button>
                  : {message}
                </li>
              ))}
            </ul>
          )}
          <DetailsCard
            title="Summary"
            items={[
              { label: "Name", value: input.name || "Not set" },
              { label: "Frontend", value: input.frontendName || "None" },
              { label: "Subnet", value: input.subnet },
              { label: "Backend", value: input.backend || "None" },
            ]}
          />
        </>
      )}
    </AzureCreateWizard>
  );
}

function AgcView({ sim, gateway, page, go, onTest }: { sim: AksShopState; gateway: AppGatewayForContainers; page: AgcPage; go: Go; onTest: () => void }) {
  const title = page === "overview" ? gateway.name : `${gateway.name} | ${AGC_PAGE_LABEL[page]}`;
  const test = sim.frontendTests[0];
  return (
    <div>
      <ResourceHeader
        title={title}
        subtitle={AGC_LABEL}
        icon={<NetworkGlyph width={20} height={20} />}
        crumbs={[{ label: "Home", onClick: () => go({ name: "home" }) }, { label: AGC_LABEL, onClick: () => go({ name: "agc-list" }) }, { label: gateway.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Test frontend (simulated)" icon={<PlayIcon width={14} height={14} />} onClick={onTest} />
            <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
            <Command label="Delete" disabled />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: gateway.resourceGroup },
              { label: "Location", value: LOCATION_LABEL },
              { label: "Provisioning state", value: <StatusIndicator tone="ok">Succeeded</StatusIndicator> },
              { label: "Frontend URL", value: <span className="break-all font-mono text-[12.5px]">{frontendUrl(gateway)}</span> },
              { label: "Association", value: `${gateway.associationName} (${VNET_NAME}/${gateway.subnet})` },
              { label: "Backend", value: gateway.backend },
            ]}
          />
          {test && (
            <DataTable
              variant="azure"
              label="Frontend test results"
              rows={test.requests.map((request, index) => ({ ...request, index }))}
              rowKey={(request) => String(request.index)}
              columns={[
                { header: "#", cell: (request) => request.index + 1 },
                { header: "Request", cell: (request) => `GET ${request.path}` },
                { header: "Status", cell: (request) => <StatusIndicator tone={request.status === 200 ? "ok" : "error"}>{request.status}</StatusIndicator> },
                { header: "Served by", cell: (request) => request.servedBy },
              ]}
            />
          )}
        </>
      )}
      {page === "frontends" && (
        <DataTable
          variant="azure"
          label="Frontends"
          rows={[gateway]}
          rowKey={(item) => item.frontendName}
          columns={[
            { header: "Name", cell: (item) => item.frontendName },
            { header: "Frontend FQDN", cell: (item) => item.fqdn },
            { header: "Provisioning state", cell: () => "Succeeded" },
          ]}
        />
      )}
      {page === "associations" && (
        <DataTable
          variant="azure"
          label="Associations"
          rows={[gateway]}
          rowKey={(item) => item.associationName}
          columns={[
            { header: "Name", cell: (item) => item.associationName },
            { header: "Virtual network", cell: () => VNET_NAME },
            { header: "Subnet", cell: (item) => item.subnet },
          ]}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Dialogs                                                                */
/* ---------------------------------------------------------------------- */

function DialogFooter({ onClose, submitLabel, onSubmit }: { onClose: () => void; submitLabel: string; onSubmit: () => void }) {
  return (
    <>
      <Button onClick={onClose}>Cancel</Button>
      <Button variant="primary" onClick={onSubmit}>
        {submitLabel}
      </Button>
    </>
  );
}

function YamlDialog({
  title,
  label,
  description,
  templateLabel,
  template,
  initial,
  onClose,
  onApply,
}: {
  title: string;
  label: string;
  description: string;
  templateLabel: string;
  template: string;
  initial: string;
  onClose: () => void;
  onApply: (yaml: string) => string | null;
}) {
  const [yaml, setYaml] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title={title} onClose={onClose} wide footer={<DialogFooter onClose={onClose} submitLabel="Apply" onSubmit={() => setError(onApply(yaml))} />}>
      <div className="space-y-3">
        <p className="text-[13px] text-[#536780]">{description}</p>
        <Button onClick={() => setYaml(template)}>{templateLabel}</Button>
        <Field id="yaml-editor" label={label}>
          <textarea id="yaml-editor" rows={18} className={textareaClass} value={yaml} onChange={(event) => setYaml(event.target.value)} spellCheck={false} />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function MeshDialog({ cluster, onClose, onSave }: { cluster: AksCluster; onClose: () => void; onSave: (input: ConfigureMeshInput) => string | null }) {
  const [input, setInput] = useState<ConfigureMeshInput>({
    enabled: Boolean(cluster.istio),
    revision: cluster.istio?.revision ?? ISTIO_REVISIONS[0],
    externalIngress: cluster.istio?.externalIngress ?? false,
    internalIngress: cluster.istio?.internalIngress ?? false,
    injectShop: cluster.istio?.injectedNamespaces.includes(NAMESPACE) ?? false,
  });
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<ConfigureMeshInput>) => setInput((current) => ({ ...current, ...patch }));
  return (
    <Modal title="Configure mesh" onClose={onClose} footer={<DialogFooter onClose={onClose} submitLabel="Save" onSubmit={() => setError(onSave(input))} />}>
      <div className="space-y-4">
        <Toggle label="Istio-based service mesh" checked={input.enabled} onChange={(enabled) => update({ enabled })} />
        <Field id="mesh-revision" label="Revision">
          <Select id="mesh-revision" value={input.revision} onChange={(revision) => update({ revision })} options={ISTIO_REVISIONS.map((revision) => ({ value: revision, label: revision }))} />
        </Field>
        <Checkbox
          label="External ingress gateway"
          description={`Deploys ${ISTIO_EXTERNAL_GATEWAY} in ${ISTIO_INGRESS_NAMESPACE}. Application Gateway for Containers forwards to it.`}
          checked={input.externalIngress}
          onChange={(externalIngress) => update({ externalIngress })}
        />
        <Checkbox label="Internal ingress gateway" description="Private IP only. Not needed in this lab." checked={input.internalIngress} onChange={(internalIngress) => update({ internalIngress })} />
        <Checkbox
          label={`Enable sidecar injection for namespace ${NAMESPACE}`}
          description="Labels the namespace with istio.io/rev and restarts its Deployments so each pod gets an Envoy sidecar."
          checked={input.injectShop}
          onChange={(injectShop) => update({ injectShop })}
        />
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function PolicyDialog({ sim, onClose, onApply }: { sim: AksShopState; onClose: () => void; onApply: (kind: NetworkPolicyKind, yaml: string) => string | null }) {
  const kinds = Object.keys(NETWORK_POLICY_TEMPLATES) as NetworkPolicyKind[];
  const first = kinds.find((kind) => !hasPolicy(sim, kind)) ?? kinds[0];
  const [kind, setKind] = useState<NetworkPolicyKind>(first);
  const [yaml, setYaml] = useState(NETWORK_POLICY_TEMPLATES[first].yaml);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title="Apply policy" onClose={onClose} wide footer={<DialogFooter onClose={onClose} submitLabel="Apply" onSubmit={() => setError(onApply(kind, yaml))} />}>
      <div className="space-y-3">
        <Field id="policy-template" label="Policy template">
          <Select
            id="policy-template"
            value={kind}
            onChange={(value) => {
              const next = value as NetworkPolicyKind;
              setKind(next);
              setYaml(NETWORK_POLICY_TEMPLATES[next].yaml);
              setError(null);
            }}
            options={kinds.map((value) => ({ value, label: `${NETWORK_POLICY_TEMPLATES[value].label}${hasPolicy(sim, value) ? " (applied)" : ""}` }))}
          />
        </Field>
        <Field id="policy-yaml" label="Policy (YAML)">
          <textarea id="policy-yaml" rows={16} className={textareaClass} value={yaml} onChange={(event) => setYaml(event.target.value)} spellCheck={false} />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function NumberField({ id, label, value, onChange, description }: { id: string; label: string; value: string; onChange: (value: string) => void; description?: string }) {
  return (
    <Field id={id} label={label} description={description}>
      <TextInput id={id} type="number" value={value} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

const toNumber = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

function HpaDialog({ sim, onClose, onSave }: { sim: AksShopState; onClose: () => void; onSave: (input: HpaInput) => string | null }) {
  const [min, setMin] = useState(String(sim.hpa?.minReplicas ?? 1));
  const [max, setMax] = useState(String(sim.hpa?.maxReplicas ?? 5));
  const [cpu, setCpu] = useState(String(sim.hpa?.targetCpu ?? 80));
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Create autoscaler"
      onClose={onClose}
      footer={<DialogFooter onClose={onClose} submitLabel="Save" onSubmit={() => setError(onSave({ minReplicas: toNumber(min), maxReplicas: toNumber(max), targetCpu: toNumber(cpu) }))} />}
    >
      <div className="space-y-3">
        <p className="text-[13px] text-[#536780]">HorizontalPodAutoscaler for Deployment/checkout in the shop namespace.</p>
        <NumberField id="hpa-min" label="Minimum replicas" value={min} onChange={setMin} />
        <NumberField id="hpa-max" label="Maximum replicas" value={max} onChange={setMax} />
        <NumberField id="hpa-cpu" label="Target CPU utilization (%)" value={cpu} onChange={setCpu} description="Percent of the pod's CPU request." />
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function ShiftDialog({ sim, onClose, onApply }: { sim: AksShopState; onClose: () => void; onApply: (input: ShiftTrafficInput) => string | null }) {
  const tags = candidateTags(sim);
  const [candidate, setCandidate] = useState(sim.canary.candidateTag ?? tags[0] ?? "");
  const [stable, setStable] = useState("90");
  const [weight, setWeight] = useState("10");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Shift traffic"
      onClose={onClose}
      footer={
        <DialogFooter
          onClose={onClose}
          submitLabel="Apply weights"
          onSubmit={() => setError(onApply({ candidateTag: candidate, stableWeight: toNumber(stable), candidateWeight: toNumber(weight) }))}
        />
      }
    >
      <div className="space-y-3">
        <p className="text-[13px] text-[#536780]">Deploys the candidate as its own Deployment and updates the checkout VirtualService weights.</p>
        <Field id="shift-candidate" label="Candidate image">
          <Select id="shift-candidate" value={candidate} onChange={setCandidate} options={tags.map((tag) => ({ value: tag, label: `checkout:${tag}` }))} />
        </Field>
        <NumberField id="shift-stable" label={`Stable weight (checkout:${sim.canary.stableTag}) %`} value={stable} onChange={setStable} />
        <NumberField id="shift-canary" label="Canary weight %" value={weight} onChange={setWeight} />
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function ScaleDialog({ cluster, onClose, onScale }: { cluster: AksCluster; onClose: () => void; onScale: (count: number) => string | null }) {
  const [count, setCount] = useState(String(cluster.nodePool.nodeCount));
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title="Scale node pool" onClose={onClose} footer={<DialogFooter onClose={onClose} submitLabel="Apply" onSubmit={() => setError(onScale(toNumber(count)))} />}>
      <div className="space-y-3">
        <KeyValue label="Node pool">agentpool ({cluster.nodePool.vmSize})</KeyValue>
        <NumberField id="scale-count" label="Node count" value={count} onChange={setCount} />
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}
