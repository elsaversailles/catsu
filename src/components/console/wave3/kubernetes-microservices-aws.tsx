"use client";

/**
 * Lab 14 on AWS: migrate catalog and checkout from a monolith to Amazon EKS
 * with safe canaries. One console covers EKS, ECR and VPC. The cluster's
 * Configuration section holds App Mesh, network policies and canary
 * releases, so the learner can move through the migration in one place.
 */

import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Textarea from "@cloudscape-design/components/textarea";
import Toggle from "@cloudscape-design/components/toggle";
import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  ALL_SUBNETS,
  applyManifest,
  applyNetworkPolicy,
  attachClusterPolicy,
  buildAndPushImages,
  CATALOG_SERVICE_DNS,
  CHECKOUT_SERVICE_DNS,
  CLUSTER_NAME,
  CLUSTER_ROLES,
  createCluster,
  createEcrRepository,
  createInitialKubernetesMicroservicesAwsState,
  createMesh,
  createOrUpdateHpa,
  createVirtualGateway,
  createVirtualNode,
  createVirtualRouter,
  createVirtualService,
  ECR_HOST,
  endpointLabel,
  findCluster,
  findHpa,
  findRepository,
  KUBERNETES_VERSIONS,
  kubernetesMicroservicesAwsResources,
  kubernetesMicroservicesAwsTasks,
  manifestTemplate,
  MESH_NAME,
  NAMESPACE,
  NETWORK_POLICY_TEMPLATES,
  PRIVATE_SUBNET_IDS,
  promoteCanary,
  privateAccessOf,
  publicAccessOf,
  REGION_LABEL,
  repositoryArn,
  repositoryUri,
  refreshClusters,
  rollbackCanary,
  runCanaryLoadTest,
  runPolicyTest,
  runTrafficTest,
  selectCanaryCandidate,
  setRepositoryScanOnPush,
  shiftCanaryTraffic,
  tryBrokenCanary,
  updateClusterEndpoint,
  updateClusterLogging,
  VPC_ID,
  type CanaryEvent,
  type EksCluster,
  type EndpointAccess,
  type KubeState,
  type NetworkPolicyKind,
  type SimResult,
  type VirtualServiceProvider,
} from "@/lib/console/wave3/kubernetes-microservices-aws-sim";
import { AwsConsoleFrame } from "../aws/aws-frame";
import { Crumbs, Details } from "../aws/aws-ui";
import type { NavGroup } from "../console-shell";
import { nowIso, useConsole, useLabState, type Flash } from "../kit";

type ClusterPage = "overview" | "workloads" | "networking" | "meshes" | "network-policies" | "canary";

type View =
  | { name: "eks-clusters" }
  | { name: "eks-cluster-create" }
  | { name: "eks-cluster"; cluster: string; page: ClusterPage }
  | { name: "ecr-repos" }
  | { name: "ecr-create" }
  | { name: "ecr-repo"; repo: string }
  | { name: "vpc-list" };

type Dialog =
  | { kind: "apply-manifest" }
  | { kind: "create-mesh" }
  | { kind: "create-virtual-node" }
  | { kind: "create-virtual-service" }
  | { kind: "create-virtual-router" }
  | { kind: "create-virtual-gateway" }
  | { kind: "apply-policy" }
  | { kind: "hpa" }
  | { kind: "shift-traffic" }
  | null;

type Area = "eks" | "ecr" | "vpc";

const info = <Button variant="inline-link" iconName="status-info" ariaLabel="Info" />;
const option = (value: string, label = value): SelectProps.Option => ({ value, label });
const formatDate = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });
const clusterPageLabel: Record<ClusterPage, string> = {
  overview: "Overview",
  workloads: "Workloads",
  networking: "Networking",
  meshes: "Meshes",
  "network-policies": "Network policies",
  canary: "Canary releases",
};
const policyLabel: Record<NetworkPolicyKind, string> = {
  "default-deny": "Default deny ingress in shop",
  "allow-gateway-checkout": "Gateway namespace to checkout:8080",
  "allow-checkout-catalog": "Checkout pods to catalog:8080",
};
const canaryEventLabel: Record<CanaryEvent["kind"], string> = {
  shift: "Traffic shift",
  "load-test-passed": "Load test passed",
  "load-test-failed": "Load test failed",
  rollback: "Rollback",
  promote: "Promoted",
};

function area(view: View): Area {
  if (view.name.startsWith("ecr")) return "ecr";
  if (view.name.startsWith("vpc")) return "vpc";
  return "eks";
}

function EmptyState({ title, body, action }: { title: string; body: ReactNode; action?: ReactNode }) {
  return (
    <Box textAlign="center" color="inherit">
      <SpaceBetween size="m">
        <div>
          <Box variant="strong" color="inherit">
            {title}
          </Box>
          <Box variant="p" color="inherit">
            {body}
          </Box>
        </div>
        {action}
      </SpaceBetween>
    </Box>
  );
}

function FormActions({ onCancel, submitLabel, cancelLabel = "Cancel" }: { onCancel: () => void; submitLabel: string; cancelLabel?: string }) {
  return (
    <SpaceBetween direction="horizontal" size="xs">
      <Button formAction="none" variant="link" onClick={onCancel}>
        {cancelLabel}
      </Button>
      <Button variant="primary">{submitLabel}</Button>
    </SpaceBetween>
  );
}

export function KubernetesMicroservicesAwsConsole() {
  const [sim, setSim] = useLabState(createInitialKubernetesMicroservicesAwsState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>(
    { name: "eks-clusters" },
    {
      entries: {
        eks: { name: "eks-clusters" },
        ecr: { name: "ecr-repos" },
        vpc: { name: "vpc-list" },
      },
    },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => kubernetesMicroservicesAwsTasks(sim), [sim]);

  const run = useCallback(
    (result: SimResult, success?: Flash | string, next?: View): string | null => {
      if (!result.ok) return result.error;
      setSim(result.state);
      const message: Flash = typeof success === "string" ? { kind: "success", message: success } : (success ?? null);
      if (next) go(next, message);
      else setFlash(message);
      return null;
    },
    [go, setFlash, setSim],
  );
  const act = (result: SimResult, success?: Flash | string) => {
    const problem = run(result, success);
    if (problem) setFlash({ kind: "error", message: problem });
  };

  const section = area(view);
  const cluster = findCluster(sim, CLUSTER_NAME);
  let navTitle: string;
  let productLabel: string;
  let navGroups: NavGroup[];
  if (section === "ecr") {
    navTitle = "Elastic Container Registry";
    productLabel = "Elastic Container Registry";
    navGroups = [
      {
        label: "Private registry",
        items: [
          { label: "Repositories", active: true, onSelect: () => go({ name: "ecr-repos" }) },
          { label: "Permissions" },
          { label: "Pull through cache" },
          { label: "Replication" },
          { label: "Scanning" },
        ],
      },
      { label: "Public registry", items: [{ label: "Settings" }] },
      {
        label: "Related services",
        items: [
          { label: "Amazon EKS", onSelect: () => go(cluster ? { name: "eks-cluster", cluster: cluster.name, page: "overview" } : { name: "eks-clusters" }) },
          { label: "Amazon VPC", onSelect: () => go({ name: "vpc-list" }) },
        ],
      },
    ];
  } else if (section === "vpc") {
    navTitle = "Virtual Private Cloud";
    productLabel = "Virtual Private Cloud";
    navGroups = [
      {
        label: "Virtual private cloud",
        items: [
          { label: "Your VPCs", active: true, onSelect: () => go({ name: "vpc-list" }) },
          { label: "Subnets" },
          { label: "Route tables" },
          { label: "Internet gateways" },
          { label: "NAT gateways" },
        ],
      },
      {
        label: "Related services",
        items: [
          { label: "Amazon EKS", onSelect: () => go(cluster ? { name: "eks-cluster", cluster: cluster.name, page: "overview" } : { name: "eks-clusters" }) },
          { label: "Amazon ECR", onSelect: () => go({ name: "ecr-repos" }) },
        ],
      },
    ];
  } else {
    navTitle = "Elastic Kubernetes Service";
    productLabel = "Elastic Kubernetes Service";
    const current = view.name === "eks-cluster" ? view : null;
    const items: NavGroup[] = [
      {
        label: "",
        items: [{ label: "Clusters", active: view.name !== "eks-cluster", onSelect: () => go({ name: "eks-clusters" }) }],
      },
    ];
    if (cluster) {
      items.push({
        label: cluster.name,
        items: (["overview", "workloads", "networking"] as const).map((page) => ({
          label: clusterPageLabel[page],
          active: current?.cluster === cluster.name && current.page === page,
          onSelect: () => go({ name: "eks-cluster", cluster: cluster.name, page }),
        })),
      });
      items.push({
        label: "Configuration",
        items: (["meshes", "network-policies", "canary"] as const).map((page) => ({
          label: clusterPageLabel[page],
          active: current?.cluster === cluster.name && current.page === page,
          onSelect: () => go({ name: "eks-cluster", cluster: cluster.name, page }),
        })),
      });
    }
    items.push({
      label: "Related services",
      items: [
        { label: "Amazon ECR", onSelect: () => go({ name: "ecr-repos" }) },
        { label: "Amazon VPC", onSelect: () => go({ name: "vpc-list" }) },
      ],
    });
    navGroups = items;
  }

  const notFound = (what: string, back: View) => (
    <Alert type="error" header={`${what} not found`} action={<Button onClick={() => go(back)}>Go back</Button>}>
      It no longer exists.
    </Alert>
  );

  let content: ReactNode = null;
  switch (view.name) {
    case "eks-clusters":
      content = (
        <ClustersView
          sim={sim}
          onCreate={() => go({ name: "eks-cluster-create" })}
          onOpen={(name) => go({ name: "eks-cluster", cluster: name, page: "overview" })}
          onRefresh={() => act(refreshClusters(sim), sim.clusters.some((entry) => entry.status !== "ACTIVE") ? "Cluster status refreshed. The cluster is now Active." : "Cluster status refreshed.")}
        />
      );
      break;
    case "eks-cluster-create":
      content = (
        <CreateClusterView
          onCancel={() => go({ name: "eks-clusters" })}
          onCreate={(input) => run(createCluster(sim, input, nowIso()), `Cluster ${input.name.trim()} is being created. Choose Refresh to check when it is Active.`, { name: "eks-cluster", cluster: input.name.trim(), page: "overview" })}
        />
      );
      break;
    case "eks-cluster": {
      const current = findCluster(sim, view.cluster);
      if (!current) {
        content = notFound("Cluster", { name: "eks-clusters" });
        break;
      }
      const common = {
        sim,
        cluster: current,
        onClusters: () => go({ name: "eks-clusters" }),
        onPage: (page: ClusterPage) => go({ name: "eks-cluster", cluster: current.name, page }),
      };
      if (view.page === "overview") {
        content = (
          <ClusterOverview
            {...common}
            onAttachPolicy={() => act(attachClusterPolicy(sim, current.name), `AmazonEKSClusterPolicy is attached to ${current.roleName}.`)}
            onEnableLogging={() => act(updateClusterLogging(sim, current.name, { api: true, audit: true }), "API and audit control plane logging are enabled.")}
            onEnablePrivate={() => act(updateClusterEndpoint(sim, current.name, "public-private"), "The cluster endpoint now allows public and private access.")}
            onRefresh={() => act(refreshClusters(sim), current.status === "ACTIVE" ? "Cluster status refreshed." : `Cluster ${current.name} is now Active.`)}
            onApply={() => setDialog({ kind: "apply-manifest" })}
          />
        );
      } else if (view.page === "workloads") {
        content = <WorkloadsView {...common} onApply={() => setDialog({ kind: "apply-manifest" })} onHpa={() => setDialog({ kind: "hpa" })} />;
      } else if (view.page === "networking") {
        content = <ClusterNetworkingView {...common} />;
      } else if (view.page === "meshes") {
        content = (
          <MeshesView
            {...common}
            onCreateMesh={() => setDialog({ kind: "create-mesh" })}
            onCreateVirtualNode={() => setDialog({ kind: "create-virtual-node" })}
            onCreateVirtualService={() => setDialog({ kind: "create-virtual-service" })}
            onCreateVirtualRouter={() => setDialog({ kind: "create-virtual-router" })}
            onCreateVirtualGateway={() => setDialog({ kind: "create-virtual-gateway" })}
          />
        );
      } else if (view.page === "network-policies") {
        content = (
          <NetworkPoliciesView
            {...common}
            onApplyPolicy={() => setDialog({ kind: "apply-policy" })}
            onHpa={() => setDialog({ kind: "hpa" })}
            onTrafficTest={() => act(runTrafficTest(sim, nowIso()), "Traffic test complete. Checkout scaled out to meet the CPU target.")}
            onPolicyTest={() => act(runPolicyTest(sim, nowIso()), "Policy test complete. Review the allowed and denied paths.")}
          />
        );
      } else {
        content = (
          <CanaryView
            {...common}
            onShift={() => setDialog({ kind: "shift-traffic" })}
            onTryBroken={() => act(tryBrokenCanary(sim, nowIso()), "10% of checkout traffic now goes to v3-broken. Run the load test.")}
            onSelectCandidate={(tag) => act(selectCanaryCandidate(sim, tag), `checkout:${tag} is now the canary candidate.`)}
            onLoadTest={() => {
              const result = runCanaryLoadTest(sim, nowIso());
              const rolledBack = result.ok && result.state.canary.lastLoadTest?.passed === false;
              act(
                result,
                rolledBack
                  ? { kind: "warning", message: `Automatic rollback: checkout:${sim.canary.candidateTag} broke the 2% error budget, so checkout:${sim.canary.stableTag} is serving 100% of traffic again.` }
                  : { kind: "success", message: `Load test passed for checkout:${sim.canary.candidateTag}. You can promote it now.` },
              );
            }}
            onRollback={() => act(rollbackCanary(sim, nowIso()), `Rollback complete. checkout:${sim.canary.stableTag} is serving 100% of traffic.`)}
            onPromote={() => act(promoteCanary(sim, nowIso()), `checkout:${sim.canary.candidateTag} is now serving 100% of traffic.`)}
          />
        );
      }
      break;
    }
    case "ecr-repos":
      content = <RepositoriesView sim={sim} onCreate={() => go({ name: "ecr-create" })} onOpen={(repo) => go({ name: "ecr-repo", repo })} />;
      break;
    case "ecr-create":
      content = (
        <CreateRepositoryView
          onCancel={() => go({ name: "ecr-repos" })}
          onCreate={(input) => run(createEcrRepository(sim, input, nowIso()), `Successfully created private repository, ${input.name.trim()}.`, { name: "ecr-repo", repo: input.name.trim() })}
        />
      );
      break;
    case "ecr-repo": {
      const repo = findRepository(sim, view.repo);
      content = repo ? (
        <RepositoryView
          repo={repo}
          onBack={() => go({ name: "ecr-repos" })}
          onScan={(scan) => act(setRepositoryScanOnPush(sim, repo.name, scan), `Scan on push is ${scan ? "on" : "off"} for ${repo.name}.`)}
          onPush={() => act(buildAndPushImages(sim, repo.name, nowIso()), `Built and pushed ${repo.name} images to ECR.`)}
        />
      ) : (
        notFound("Repository", { name: "ecr-repos" })
      );
      break;
    }
    case "vpc-list":
      content = <VpcsView sim={sim} />;
      break;
  }

  return (
    <AwsConsoleFrame
      labId="kubernetes-microservices"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel={productLabel}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => kubernetesMicroservicesAwsResources(sim)}
    >
      {content}
      {dialog?.kind === "apply-manifest" && (
        <ApplyManifestDialog
          onClose={() => setDialog(null)}
          onApply={(yaml) => run(applyManifest(sim, yaml, nowIso()), "Manifest applied. The catalog and checkout Deployments are ready, and both Services are available.")}
        />
      )}
      {dialog?.kind === "create-mesh" && (
        <CreateMeshDialog
          onClose={() => setDialog(null)}
          onCreate={(name) => run(createMesh(sim, name, nowIso()), `Mesh ${name.trim()} has been created.`)}
        />
      )}
      {dialog?.kind === "create-virtual-node" && (
        <CreateVirtualNodeDialog
          sim={sim}
          onClose={() => setDialog(null)}
          onCreate={(input) => run(createVirtualNode(sim, input, nowIso()), `Virtual node ${input.name.trim()} has been created.`)}
        />
      )}
      {dialog?.kind === "create-virtual-service" && (
        <CreateVirtualServiceDialog
          sim={sim}
          onClose={() => setDialog(null)}
          onCreate={(input) => run(createVirtualService(sim, input, nowIso()), `Virtual service ${input.name.trim()} has been created.`)}
        />
      )}
      {dialog?.kind === "create-virtual-router" && (
        <CreateVirtualRouterDialog
          sim={sim}
          onClose={() => setDialog(null)}
          onCreate={(input) => run(createVirtualRouter(sim, input, nowIso()), `Virtual router ${input.name.trim()} has been created.`)}
        />
      )}
      {dialog?.kind === "create-virtual-gateway" && (
        <CreateVirtualGatewayDialog
          sim={sim}
          onClose={() => setDialog(null)}
          onCreate={(input) =>
            run(createVirtualGateway(sim, input, nowIso()), `Virtual gateway ${input.name.trim()} has been created with an internet-facing load balancer.`)
          }
        />
      )}
      {dialog?.kind === "apply-policy" && (
        <ApplyPolicyDialog
          onClose={() => setDialog(null)}
          onApply={(input) => run(applyNetworkPolicy(sim, input, nowIso()), `Applied ${NETWORK_POLICY_TEMPLATES[input.kind].name}.`)}
        />
      )}
      {dialog?.kind === "hpa" && (
        <HpaDialog
          sim={sim}
          onClose={() => setDialog(null)}
          onSave={(input) => run(createOrUpdateHpa(sim, input, nowIso()), "The checkout Horizontal Pod Autoscaler is saved.")}
        />
      )}
      {dialog?.kind === "shift-traffic" && (
        <ShiftTrafficDialog
          sim={sim}
          onClose={() => setDialog(null)}
          onShift={(input) =>
            run(
              shiftCanaryTraffic(sim, input, nowIso()),
              `Traffic shifted: ${input.stableWeight}% stable, ${input.candidateWeight}% ${sim.canary.candidateTag}. Run the load test next.`,
            )
          }
        />
      )}
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* EKS: clusters                                                          */
/* ---------------------------------------------------------------------- */

function ClustersView({ sim, onCreate, onOpen, onRefresh }: { sim: KubeState; onCreate: () => void; onOpen: (name: string) => void; onRefresh: () => void }) {
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Kubernetes Service" }, { label: "Clusters" }]} />}>
      <Table
        variant="full-page"
        items={sim.clusters}
        trackBy="name"
        ariaLabels={{ tableLabel: "EKS clusters" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.clusters.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh clusters" onClick={onRefresh} />
                <Button variant="primary" onClick={onCreate}>
                  Create cluster
                </Button>
              </SpaceBetween>
            }
          >
            Clusters
          </Header>
        }
        empty={
          <EmptyState
            title="No clusters"
            body="Create an Amazon EKS cluster to run the shop's microservices."
            action={
              <Button variant="primary" onClick={onCreate}>
                Create cluster
              </Button>
            }
          />
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (cluster) => (
              <Button variant="inline-link" onClick={() => onOpen(cluster.name)}>
                {cluster.name}
              </Button>
            ),
          },
          {
            id: "status",
            header: "Status",
            cell: (cluster) => <StatusIndicator type={cluster.status === "ACTIVE" ? "success" : "in-progress"}>{cluster.status === "ACTIVE" ? "Active" : "Creating"}</StatusIndicator>,
          },
          { id: "version", header: "Kubernetes version", cell: (cluster) => cluster.version },
          { id: "endpoint", header: "API server endpoint", cell: (cluster) => endpointLabel(cluster) },
          { id: "created", header: "Created", cell: (cluster) => formatDate(cluster.createdAt) },
        ]}
      />
    </ContentLayout>
  );
}

function CreateClusterView({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: Parameters<typeof createCluster>[1]) => string | null;
}) {
  const [name, setName] = useState("");
  const [version, setVersion] = useState(KUBERNETES_VERSIONS[0]);
  const [roleName, setRoleName] = useState("eksClusterRole");
  const [vpcId] = useState(VPC_ID);
  const [subnetIds, setSubnetIds] = useState<string[]>([...PRIVATE_SUBNET_IDS]);
  const [endpointAccess, setEndpointAccess] = useState<EndpointAccess>("public-private");
  const [loggingApi, setLoggingApi] = useState(true);
  const [loggingAudit, setLoggingAudit] = useState(true);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = onCreate({ name, version, roleName, vpcId, subnetIds, endpointAccess, loggingApi, loggingAudit });
    if (problem) setError(problem);
  }

  return (
    <form onSubmit={submit} noValidate>
      <Form
        header={<Header variant="h1">Create cluster</Header>}
      actions={<FormActions onCancel={onCancel} submitLabel="Create cluster" />}
      errorText={error ?? undefined}
      errorIconAriaLabel="Error"
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Cluster configuration</Header>}>
          <SpaceBetween size="m">
            <FormField label="Name" description="A unique name for your cluster." constraintText="Use letters, numbers, hyphens and underscores.">
              <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="shop" autoComplete={false} />
            </FormField>
            <FormField label="Kubernetes version" description="The Kubernetes version for the control plane.">
              <Select
                selectedOption={option(version)}
                options={KUBERNETES_VERSIONS.map((entry) => option(entry))}
                onChange={({ detail }) => setVersion(detail.selectedOption.value ?? KUBERNETES_VERSIONS[0])}
              />
            </FormField>
            <FormField
              label="Cluster IAM role"
              description="EKS uses this role to manage the control plane on your behalf. It needs AmazonEKSClusterPolicy."
            >
              <RadioGroup
                value={roleName}
                onChange={({ detail }) => setRoleName(detail.value)}
                items={CLUSTER_ROLES.map((role) => ({
                  value: role.name,
                  label: `${role.name} (${role.policies.length ? `${role.policies.join(", ")} attached` : "no managed policies"})`,
                  description: role.arn,
                }))}
              />
            </FormField>
          </SpaceBetween>
        </Container>

        <Container header={<Header variant="h2">Networking</Header>}>
          <SpaceBetween size="m">
            <FormField label="VPC" description="The VPC for the cluster's control plane and worker nodes.">
              <Select selectedOption={option(vpcId, "shop-vpc (10.0.0.0/16)")} options={[option(vpcId, "shop-vpc (10.0.0.0/16)")]} disabled />
            </FormField>
            <FormField
              label="Subnets"
              description="Choose at least two private subnets in different Availability Zones. Public subnets can host the ingress load balancer."
            >
              <SpaceBetween size="xs">
                {ALL_SUBNETS.map((subnet) => (
                  <Checkbox
                    key={subnet.id}
                    checked={subnetIds.includes(subnet.id)}
                    onChange={({ detail }) =>
                      setSubnetIds((current) => (detail.checked ? [...current, subnet.id] : current.filter((id) => id !== subnet.id)))
                    }
                  >
                    {subnet.name} ({subnet.id}, {subnet.az}, {"id" in subnet && "cidr" in subnet ? subnet.cidr : ""})
                  </Checkbox>
                ))}
              </SpaceBetween>
            </FormField>
            <FormField label="Cluster endpoint access" description="Private access lets worker nodes reach the API server through the VPC.">
              <RadioGroup
                value={endpointAccess}
                onChange={({ detail }) => setEndpointAccess(detail.value as EndpointAccess)}
                items={[
                  { value: "public-private", label: "Public and private", description: "The API server is reachable from the internet and from within the VPC." },
                  { value: "public", label: "Public", description: "The API server is reachable only from the internet." },
                  { value: "private", label: "Private", description: "The API server is reachable only from within the VPC." },
                ]}
              />
            </FormField>
          </SpaceBetween>
        </Container>

        <Container header={<Header variant="h2">Control plane logging</Header>}>
          <SpaceBetween size="s">
            <Box variant="p" color="text-body-secondary">
              Send control plane logs to CloudWatch Logs. API and audit logs are the minimum for a production cluster.
            </Box>
            <Checkbox checked={loggingApi} onChange={({ detail }) => setLoggingApi(detail.checked)}>
              API
            </Checkbox>
            <Checkbox checked={loggingAudit} onChange={({ detail }) => setLoggingAudit(detail.checked)}>
              Audit
            </Checkbox>
            <Checkbox disabled checked={false}>Authenticator</Checkbox>
            <Checkbox disabled checked={false}>Controller manager</Checkbox>
            <Checkbox disabled checked={false}>Scheduler</Checkbox>
          </SpaceBetween>
        </Container>
      </SpaceBetween>
      </Form>
    </form>
  );
}

function ClusterOverview({
  sim,
  cluster,
  onClusters,
  onPage,
  onAttachPolicy,
  onEnableLogging,
  onEnablePrivate,
  onRefresh,
  onApply,
}: {
  sim: KubeState;
  cluster: EksCluster;
  onClusters: () => void;
  onPage: (page: ClusterPage) => void;
  onAttachPolicy: () => void;
  onEnableLogging: () => void;
  onEnablePrivate: () => void;
  onRefresh: () => void;
  onApply: () => void;
}) {
  const creating = cluster.status !== "ACTIVE";
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Kubernetes Service" }, { label: "Clusters", onClick: onClusters }, { label: cluster.name }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" onClick={onRefresh}>
                Refresh
              </Button>
              <Button variant="primary" onClick={onApply} disabled={creating} disabledReason="Wait until the cluster is Active.">
                Apply manifest
              </Button>
            </SpaceBetween>
          }
        >
          {cluster.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        {creating && (
          <Alert type="info" header="Cluster is being created">
            EKS is provisioning the control plane. This usually takes about 10 minutes. Choose Refresh to check the status (simulated: one Refresh is enough).
          </Alert>
        )}
        {!cluster.roleHasPolicy && (
          <Alert
            type="error"
            header="The cluster IAM role is missing AmazonEKSClusterPolicy"
            action={<Button onClick={onAttachPolicy}>Attach AmazonEKSClusterPolicy</Button>}
          >
            {cluster.roleName} cannot manage the control plane until the managed policy is attached.
          </Alert>
        )}
        {(!cluster.loggingApi || !cluster.loggingAudit) && (
          <Alert
            type="warning"
            header="Control plane logging is incomplete"
            action={<Button onClick={onEnableLogging}>Enable API and audit logging</Button>}
          >
            Turn on both API and audit logs so the cluster has an audit trail.
          </Alert>
        )}
        {!privateAccessOf(cluster) && (
          <Alert
            type="warning"
            header="Private endpoint access is disabled"
            action={<Button onClick={onEnablePrivate}>Enable private access</Button>}
          >
            The API server is public only. Worker nodes should be able to reach it privately through the VPC.
          </Alert>
        )}
        <Container header={<Header variant="h2">Cluster overview</Header>}>
          <Details
            columns={3}
            items={[
              { label: "Cluster name", value: cluster.name },
              { label: "Status", value: <StatusIndicator type={cluster.status === "ACTIVE" ? "success" : "in-progress"}>{cluster.status === "ACTIVE" ? "Active" : "Creating"}</StatusIndicator> },
              { label: "Kubernetes version", value: cluster.version },
              { label: "Cluster IAM role", value: `${cluster.roleName} (${cluster.roleHasPolicy ? "AmazonEKSClusterPolicy attached" : "missing AmazonEKSClusterPolicy"})` },
              { label: "API server endpoint", value: endpointLabel(cluster) },
              { label: "Control plane logging", value: `API ${cluster.loggingApi ? "on" : "off"}, audit ${cluster.loggingAudit ? "on" : "off"}` },
              { label: "VPC", value: `${cluster.vpcId} (shop-vpc)` },
              { label: "Subnets", value: `${cluster.subnetIds.length} selected` },
              { label: "OIDC provider", value: <CopyToClipboard variant="inline" textToCopy={cluster.oidcProvider} copyButtonAriaLabel="Copy OIDC provider" copySuccessText="OIDC provider copied" copyErrorText="Copy failed" /> },
            ]}
          />
        </Container>
        <Container header={<Header variant="h2">Resources</Header>}>
          <ColumnLayout columns={3} variant="text-grid">
            <div>
              <Box variant="h3">Workloads</Box>
              <Button variant="inline-link" onClick={() => onPage("workloads")}>
                {sim.deployments.length} Deployments and {sim.services.length} Services
              </Button>
            </div>
            <div>
              <Box variant="h3">Service mesh</Box>
              <Button variant="inline-link" onClick={() => onPage("meshes")}>
                {sim.meshes.length} mesh, {sim.virtualNodes.length} virtual nodes, {sim.virtualGateways.length} virtual gateway
              </Button>
            </div>
            <div>
              <Box variant="h3">Canary</Box>
              <Button variant="inline-link" onClick={() => onPage("canary")}>
                Stable checkout:{sim.canary.stableTag} at {sim.canary.stableWeight}%
              </Button>
            </div>
          </ColumnLayout>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

function ClusterNetworkingView({
  cluster,
  onClusters,
}: {
  sim: KubeState;
  cluster: EksCluster;
  onClusters: () => void;
  onPage: (page: ClusterPage) => void;
}) {
  const vpc = { name: "shop-vpc", cidr: "10.0.0.0/16" };
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Kubernetes Service" }, { label: "Clusters", onClick: onClusters }, { label: cluster.name }, { label: "Networking" }]} />}
      header={<Header variant="h1">{cluster.name} | Networking</Header>}
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Networking</Header>}>
          <Details
            columns={3}
            items={[
              { label: "VPC", value: `${cluster.vpcId} (${vpc.name})` },
              { label: "IPv4 CIDR", value: vpc.cidr },
              { label: "API server endpoint access", value: endpointLabel(cluster) },
              { label: "Public access", value: publicAccessOf(cluster) ? "Enabled" : "Disabled" },
              { label: "Private access", value: privateAccessOf(cluster) ? "Enabled" : "Disabled" },
              { label: "Subnets", value: cluster.subnetIds.join(", ") },
            ]}
          />
        </Container>
        <Container header={<Header variant="h2">Load balancers</Header>}>
          <Box color="text-body-secondary">
            The ingress virtual gateway creates an internet-facing Application Load Balancer in the public subnets. East-west traffic stays on the cluster network.
          </Box>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* EKS: workloads                                                         */
/* ---------------------------------------------------------------------- */

function WorkloadsView({
  sim,
  cluster,
  onClusters,
  onApply,
  onHpa,
}: {
  sim: KubeState;
  cluster: EksCluster;
  onClusters: () => void;
  onPage: (page: ClusterPage) => void;
  onApply: () => void;
  onHpa: () => void;
}) {
  const [tab, setTab] = useState("deployments");
  const hpa = findHpa(sim, "checkout");
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Kubernetes Service" }, { label: "Clusters", onClick: onClusters }, { label: cluster.name }, { label: "Workloads" }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onHpa}>Create HPA</Button>
              <Button variant="primary" onClick={onApply}>
                Apply manifest
              </Button>
            </SpaceBetween>
          }
        >
          Workloads
        </Header>
      }
    >
      <Tabs
        activeTabId={tab}
        onChange={({ detail }) => setTab(detail.activeTabId)}
        tabs={[
          {
            id: "deployments",
            label: "Deployments",
            content: (
              <Table
                items={sim.deployments}
                trackBy="name"
                ariaLabels={{ tableLabel: "Deployments" }}
                header={<Header counter={`(${sim.deployments.length})`}>Deployments</Header>}
                empty={<EmptyState title="No Deployments" body="Apply the manifest template to create the catalog and checkout Deployments." action={<Button onClick={onApply}>Apply manifest</Button>} />}
                columnDefinitions={[
                  { id: "name", header: "Name", isRowHeader: true, cell: (deployment) => deployment.name },
                  { id: "namespace", header: "Namespace", cell: (deployment) => deployment.namespace },
                  {
                    id: "ready",
                    header: "Ready",
                    cell: (deployment) => (
                      <StatusIndicator type={deployment.readyReplicas === deployment.replicas ? "success" : "pending"}>
                        {`${deployment.readyReplicas}/${deployment.replicas} ready`}
                      </StatusIndicator>
                    ),
                  },
                  { id: "image", header: "Image", cell: (deployment) => deployment.image },
                  { id: "probes", header: "Probes", cell: (deployment) => (deployment.readinessPath ? `readiness ${deployment.readinessPath}, liveness ${deployment.livenessPath}` : "Not set") },
                  { id: "resources", header: "CPU request/limit", cell: (deployment) => (deployment.cpuRequest ? `${deployment.cpuRequest} / ${deployment.cpuLimit}` : "Not set") },
                ]}
              />
            ),
          },
          {
            id: "services",
            label: "Services",
            content: (
              <Table
                items={sim.services}
                trackBy="name"
                ariaLabels={{ tableLabel: "Services" }}
                header={<Header counter={`(${sim.services.length})`}>Services</Header>}
                empty={<EmptyState title="No Services" body="Apply the manifest to create the catalog and checkout Services." />}
                columnDefinitions={[
                  { id: "name", header: "Name", isRowHeader: true, cell: (service) => service.name },
                  { id: "namespace", header: "Namespace", cell: (service) => service.namespace },
                  { id: "type", header: "Type", cell: () => "ClusterIP" },
                  { id: "ip", header: "Cluster IP", cell: (service) => service.clusterIP },
                  { id: "port", header: "Port", cell: (service) => `${service.port} -> ${service.targetPort}/TCP` },
                ]}
              />
            ),
          },
          {
            id: "hpa",
            label: "Horizontal Pod Autoscalers",
            content: (
              <SpaceBetween size="l">
                <Table
                  items={sim.hpas}
                  trackBy="name"
                  ariaLabels={{ tableLabel: "Horizontal Pod Autoscalers" }}
                  header={
                    <Header
                      counter={`(${sim.hpas.length})`}
                      actions={<Button onClick={onHpa}>{hpa ? "Edit HPA" : "Create HPA"}</Button>}
                    >
                      Horizontal Pod Autoscalers
                    </Header>
                  }
                  empty={<EmptyState title="No autoscaler" body="Create the checkout HPA with min 2, max 10 and a 60% CPU target." action={<Button onClick={onHpa}>Create HPA</Button>} />}
                  columnDefinitions={[
                    { id: "name", header: "Name", isRowHeader: true, cell: (entry) => entry.name },
                    { id: "target", header: "Target", cell: (entry) => `Deployment/${entry.targetDeployment}` },
                    { id: "min", header: "Min replicas", cell: (entry) => entry.minReplicas },
                    { id: "max", header: "Max replicas", cell: (entry) => entry.maxReplicas },
                    { id: "cpu", header: "Target CPU", cell: (entry) => `${entry.targetCpuUtilization}%` },
                    { id: "current", header: "Current replicas", cell: (entry) => entry.currentReplicas },
                    { id: "observed", header: "Current CPU", cell: (entry) => `${entry.currentCpuUtilization}%` },
                  ]}
                />
                {hpa && (
                  <Alert type="info" header="How this autoscaler works">
                    The HPA compares average pod CPU with the {hpa.targetCpuUtilization}% target. The traffic test raises observed CPU, and the HPA adds replicas up to {hpa.maxReplicas}.
                  </Alert>
                )}
              </SpaceBetween>
            ),
          },
        ]}
      />
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* EKS: App Mesh                                                          */
/* ---------------------------------------------------------------------- */

function MeshTable<T>({ items, label, emptyTitle, emptyBody, onCreate, createLabel, columns }: { items: T[]; label: string; emptyTitle: string; emptyBody: string; onCreate: () => void; createLabel: string; columns: Array<{ id: string; header: string; cell: (item: T) => ReactNode; isRowHeader?: boolean }> }) {
  return (
    <Table
      items={items}
      trackBy={(item) => JSON.stringify(item)}
      ariaLabels={{ tableLabel: label }}
      header={
        <Header
          counter={`(${items.length})`}
          actions={<Button onClick={onCreate}>{createLabel}</Button>}
        >
          {label}
        </Header>
      }
      empty={<EmptyState title={emptyTitle} body={emptyBody} action={<Button onClick={onCreate}>{createLabel}</Button>} />}
      columnDefinitions={columns}
    />
  );
}

function MeshesView({
  sim,
  cluster,
  onClusters,
  onCreateMesh,
  onCreateVirtualNode,
  onCreateVirtualService,
  onCreateVirtualRouter,
  onCreateVirtualGateway,
}: {
  sim: KubeState;
  cluster: EksCluster;
  onClusters: () => void;
  onPage: (page: ClusterPage) => void;
  onCreateMesh: () => void;
  onCreateVirtualNode: () => void;
  onCreateVirtualService: () => void;
  onCreateVirtualRouter: () => void;
  onCreateVirtualGateway: () => void;
}) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Kubernetes Service" }, { label: "Clusters", onClick: onClusters }, { label: cluster.name }, { label: "Meshes" }]} />}
      header={<Header variant="h1">Meshes</Header>}
    >
      <SpaceBetween size="l">
        <MeshTable
          items={sim.meshes}
          label="Meshes"
          emptyTitle="No meshes"
          emptyBody="Create shop-mesh to start wiring service-to-service traffic."
          onCreate={onCreateMesh}
          createLabel="Create mesh"
          columns={[
            { id: "name", header: "Name", isRowHeader: true, cell: (mesh) => mesh.name },
            { id: "created", header: "Created", cell: (mesh) => formatDate(mesh.createdAt) },
          ]}
        />
        <MeshTable
          items={sim.virtualNodes}
          label="Virtual nodes"
          emptyTitle="No virtual nodes"
          emptyBody="Create catalog-vn and checkout-vn with DNS service discovery, listener 8080 and health checks."
          onCreate={onCreateVirtualNode}
          createLabel="Create virtual node"
          columns={[
            { id: "name", header: "Name", isRowHeader: true, cell: (node) => node.name },
            { id: "mesh", header: "Mesh", cell: (node) => node.meshName },
            { id: "dns", header: "Service discovery", cell: (node) => `${node.dns}:${node.port}` },
            { id: "health", header: "Health check", cell: (node) => node.healthCheckPath },
            { id: "backends", header: "Backends", cell: (node) => node.backends.join(", ") || "None" },
          ]}
        />
        <MeshTable
          items={sim.virtualServices}
          label="Virtual services"
          emptyTitle="No virtual services"
          emptyBody="Create the catalog and checkout cluster-local virtual services."
          onCreate={onCreateVirtualService}
          createLabel="Create virtual service"
          columns={[
            { id: "name", header: "Name", isRowHeader: true, cell: (service) => service.name },
            { id: "mesh", header: "Mesh", cell: (service) => service.meshName },
            { id: "provider", header: "Provider", cell: (service) => `${service.providerType === "virtualRouter" ? "Virtual router" : "Virtual node"}: ${service.providerName}` },
          ]}
        />
        <MeshTable
          items={sim.virtualRouters}
          label="Virtual routers"
          emptyTitle="No virtual routers"
          emptyBody="Create checkout-router with a checkout-v1 route to checkout-vn at 100%."
          onCreate={onCreateVirtualRouter}
          createLabel="Create virtual router"
          columns={[
            { id: "name", header: "Name", isRowHeader: true, cell: (router) => router.name },
            { id: "mesh", header: "Mesh", cell: (router) => router.meshName },
            {
              id: "routes",
              header: "Routes",
              cell: (router) => router.routes.map((route) => `${route.name} (${route.matchPrefix}) -> ${route.targets.map((target) => `${target.virtualNode} ${target.weight}%`).join(", ")}`).join("; "),
            },
          ]}
        />
        <MeshTable
          items={sim.virtualGateways}
          label="Virtual gateways"
          emptyTitle="No virtual gateways"
          emptyBody="Create ingress-gw to expose checkout through an internet-facing Application Load Balancer."
          onCreate={onCreateVirtualGateway}
          createLabel="Create virtual gateway"
          columns={[
            { id: "name", header: "Name", isRowHeader: true, cell: (gateway) => gateway.name },
            { id: "mesh", header: "Mesh", cell: (gateway) => gateway.meshName },
            { id: "listener", header: "Listener", cell: (gateway) => `${gateway.listenerPort}/HTTP` },
            { id: "scheme", header: "Load balancer", cell: (gateway) => gateway.scheme },
            {
              id: "routes",
              header: "Gateway routes",
              cell: (gateway) => gateway.gatewayRoutes.map((route) => `${route.name} ${route.matchPrefix} -> ${route.targetVirtualService}`).join("; "),
            },
          ]}
        />
        {sim.loadBalancers.length > 0 && (
          <Container header={<Header variant="h2">Load balancer</Header>}>
            <Table
              items={sim.loadBalancers}
              trackBy="name"
              ariaLabels={{ tableLabel: "Load balancers" }}
              columnDefinitions={[
                { id: "name", header: "Name", isRowHeader: true, cell: (alb) => alb.name },
                { id: "dns", header: "DNS name", cell: (alb) => alb.dnsName },
                { id: "scheme", header: "Scheme", cell: (alb) => alb.scheme },
                { id: "target", header: "Virtual gateway", cell: (alb) => alb.targetGateway },
              ]}
            />
          </Container>
        )}
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* EKS: network policies and validation                                   */
/* ---------------------------------------------------------------------- */

function NetworkPoliciesView({
  sim,
  cluster,
  onClusters,
  onApplyPolicy,
  onHpa,
  onTrafficTest,
  onPolicyTest,
}: {
  sim: KubeState;
  cluster: EksCluster;
  onClusters: () => void;
  onPage: (page: ClusterPage) => void;
  onApplyPolicy: () => void;
  onHpa: () => void;
  onTrafficTest: () => void;
  onPolicyTest: () => void;
}) {
  const hpa = findHpa(sim, "checkout");
  const traffic = sim.trafficTests[0];
  const policyTest = sim.policyTests[0];
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Kubernetes Service" }, { label: "Clusters", onClick: onClusters }, { label: cluster.name }, { label: "Network policies" }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <Button variant="primary" onClick={onApplyPolicy}>
              Apply policy
            </Button>
          }
        >
          Network policies
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Table
          items={sim.networkPolicies}
          trackBy="name"
          ariaLabels={{ tableLabel: "Network policies" }}
          header={<Header counter={`(${sim.networkPolicies.length})`}>Policies in the shop namespace</Header>}
          empty={<EmptyState title="No network policies" body="Apply default-deny ingress first, then add the two allow policies." action={<Button onClick={onApplyPolicy}>Apply policy</Button>} />}
          columnDefinitions={[
            { id: "name", header: "Name", isRowHeader: true, cell: (policy) => policy.name },
            { id: "namespace", header: "Namespace", cell: (policy) => policy.namespace },
            { id: "purpose", header: "Purpose", cell: (policy) => policyLabel[policy.kind] },
            { id: "created", header: "Created", cell: (policy) => formatDate(policy.createdAt) },
          ]}
        />
        <Container
          header={
            <Header
              variant="h2"
              actions={<Button onClick={onHpa}>{hpa ? "Edit HPA" : "Create HPA"}</Button>}
            >
              Horizontal Pod Autoscaler
            </Header>
          }
        >
          {hpa ? (
            <Details
              columns={4}
              items={[
                { label: "Target", value: "Deployment/checkout" },
                { label: "Min / max replicas", value: `${hpa.minReplicas} / ${hpa.maxReplicas}` },
                { label: "CPU target", value: `${hpa.targetCpuUtilization}%` },
                { label: "Current", value: `${hpa.currentReplicas} replicas at ${hpa.currentCpuUtilization}% CPU` },
              ]}
            />
          ) : (
            <Box color="text-body-secondary">Create the checkout HPA with min 2, max 10 and a 60% CPU target.</Box>
          )}
        </Container>
        <Container header={<Header variant="h2">Simulated validation</Header>}>
          <SpaceBetween size="m">
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onTrafficTest}>Traffic test (simulated)</Button>
              <Button onClick={onPolicyTest}>Policy test (simulated)</Button>
            </SpaceBetween>
            {traffic && (
              <Alert type={traffic.passed ? "success" : "warning"} header={traffic.passed ? "Checkout scaled out" : "Checkout did not scale"}>
                Observed CPU {traffic.observedCpu}%. Replicas went from {traffic.beforeReplicas} to {traffic.afterReplicas}.
              </Alert>
            )}
            {policyTest && (
              <Table
                items={policyTest.checks}
                trackBy={(check) => `${check.from}-${check.to}`}
                ariaLabels={{ tableLabel: "Policy test results" }}
                columnDefinitions={[
                  { id: "from", header: "Source", isRowHeader: true, cell: (check) => check.from },
                  { id: "to", header: "Destination", cell: (check) => check.to },
                  { id: "expected", header: "Expected", cell: (check) => check.expected },
                  {
                    id: "actual",
                    header: "Actual",
                    cell: (check) => (
                      <StatusIndicator type={check.actual === check.expected ? "success" : "error"}>
                        {check.actual}
                      </StatusIndicator>
                    ),
                  },
                  { id: "explanation", header: "Reason", cell: (check) => check.explanation },
                ]}
              />
            )}
          </SpaceBetween>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* EKS: canary releases                                                   */
/* ---------------------------------------------------------------------- */

function CanaryView({
  sim,
  cluster,
  onClusters,
  onShift,
  onTryBroken,
  onSelectCandidate,
  onLoadTest,
  onRollback,
  onPromote,
}: {
  sim: KubeState;
  cluster: EksCluster;
  onClusters: () => void;
  onPage: (page: ClusterPage) => void;
  onShift: () => void;
  onTryBroken: () => void;
  onSelectCandidate: (tag: string) => void;
  onLoadTest: () => void;
  onRollback: () => void;
  onPromote: () => void;
}) {
  const canary = sim.canary;
  const availableTags = sim.repositories.find((repo) => repo.name === "checkout")?.images.map((image) => image.tag) ?? [];
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Kubernetes Service" }, { label: "Clusters", onClick: onClusters }, { label: cluster.name }, { label: "Canary releases" }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onTryBroken}>Try v3-broken</Button>
              <Button variant="primary" onClick={onShift}>
                Shift traffic
              </Button>
            </SpaceBetween>
          }
        >
          Canary releases
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Checkout release</Header>}>
          <SpaceBetween size="m">
            <Details
              columns={4}
              items={[
                { label: "Stable version", value: `checkout:${canary.stableTag} (${canary.stableWeight}%)` },
                { label: "Candidate version", value: canary.candidateWeight > 0 ? `checkout:${canary.candidateTag} (${canary.candidateWeight}%)` : "No traffic" },
                { label: "Error budget", value: "2% over 1,000 simulated requests" },
                { label: "Automatic rollback", value: canary.observedBrokenRollback ? <StatusIndicator type="success">Rollback observed</StatusIndicator> : <StatusIndicator type="pending">Not observed yet</StatusIndicator> },
              ]}
            />
            <FormField label="Candidate image" description="Choose the image to test with a small share of traffic.">
              <Select
                selectedOption={option(canary.candidateTag, `checkout:${canary.candidateTag}`)}
                options={availableTags.length ? availableTags.map((tag) => option(tag, `checkout:${tag}`)) : [option(canary.candidateTag, `checkout:${canary.candidateTag}`)]}
                onChange={({ detail }) => detail.selectedOption.value && onSelectCandidate(detail.selectedOption.value)}
                disabled={canary.candidateWeight > 0}
              />
            </FormField>
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onLoadTest} disabled={canary.candidateWeight === 0}>
                Run load test
              </Button>
              {canary.candidateWeight > 0 && <Button onClick={onRollback}>Rollback</Button>}
              {canary.lastLoadTest?.passed && canary.candidateWeight > 0 && <Button variant="primary" onClick={onPromote}>Promote</Button>}
            </SpaceBetween>
            {canary.lastLoadTest && (
              <Alert
                type={canary.lastLoadTest.passed ? "success" : "error"}
                header={canary.lastLoadTest.passed ? "The canary is within the error budget" : "The canary broke the error budget"}
              >
                <SpaceBetween size="xs">
                  <Box>
                    checkout:{canary.lastLoadTest.candidateTag} received {canary.lastLoadTest.requests.toLocaleString()} requests. Success rate {canary.lastLoadTest.successRate}%, error rate {canary.lastLoadTest.errorRate}%.
                  </Box>
                  {!canary.lastLoadTest.passed && (
                    <Box>
                      Automatic rollback complete. The release stopped sending traffic to checkout:{canary.lastLoadTest.candidateTag} and checkout:{canary.stableTag} is back to 100%.
                    </Box>
                  )}
                </SpaceBetween>
              </Alert>
            )}
          </SpaceBetween>
        </Container>
        <Table
          items={canary.history}
          trackBy={(event) => `${event.kind}-${event.at}-${event.candidateTag}`}
          ariaLabels={{ tableLabel: "Canary release history" }}
          header={<Header counter={`(${canary.history.length})`}>Release history</Header>}
          empty={<EmptyState title="No canary activity" body="Try the broken v3-broken image first, then promote the good v2 image." />}
          columnDefinitions={[
            { id: "event", header: "Event", isRowHeader: true, cell: (event) => canaryEventLabel[event.kind] },
            { id: "candidate", header: "Candidate", cell: (event) => `checkout:${event.candidateTag}` },
            { id: "weights", header: "Weights", cell: (event) => `stable ${event.stableWeight}% / candidate ${event.candidateWeight}%` },
            { id: "result", header: "Result", cell: (event) => (event.errorRate === undefined ? "-" : `${event.successRate}% success, ${event.errorRate}% errors`) },
            { id: "note", header: "Detail", cell: (event) => event.note },
            { id: "at", header: "Time", cell: (event) => formatDate(event.at) },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* ECR                                                                    */
/* ---------------------------------------------------------------------- */

function RepositoriesView({ sim, onCreate, onOpen }: { sim: KubeState; onCreate: () => void; onOpen: (repo: string) => void }) {
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Container Registry" }, { label: "Private registry" }, { label: "Repositories" }]} />}>
      <Table
        variant="full-page"
        items={sim.repositories}
        trackBy="name"
        ariaLabels={{ tableLabel: "Private repositories" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.repositories.length})`}
            actions={
              <Button variant="primary" onClick={onCreate}>
                Create repository
              </Button>
            }
          >
            Private repositories
          </Header>
        }
        empty={
          <EmptyState
            title="No repositories"
            body="Create private ECR repositories for the catalog and checkout images."
            action={<Button onClick={onCreate}>Create repository</Button>}
          />
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Repository name",
            isRowHeader: true,
            cell: (repo) => (
              <Button variant="inline-link" onClick={() => onOpen(repo.name)}>
                {repo.name}
              </Button>
            ),
          },
          { id: "uri", header: "URI", cell: (repo) => repositoryUri(repo.name) },
          {
            id: "scan",
            header: "Scan on push",
            cell: (repo) => <StatusIndicator type={repo.scanOnPush ? "success" : "stopped"}>{repo.scanOnPush ? "Enabled" : "Disabled"}</StatusIndicator>,
          },
          { id: "images", header: "Images", cell: (repo) => repo.images.length },
          { id: "tags", header: "Tags", cell: (repo) => repo.images.map((image) => image.tag).join(", ") || "None" },
        ]}
      />
    </ContentLayout>
  );
}

function CreateRepositoryView({ onCancel, onCreate }: { onCancel: () => void; onCreate: (input: { name: string; scanOnPush: boolean }) => string | null }) {
  const [name, setName] = useState("");
  const [scanOnPush, setScanOnPush] = useState(true);
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = onCreate({ name, scanOnPush });
    if (problem) setError(problem);
  }
  return (
    <form onSubmit={submit} noValidate>
      <Form
        header={<Header variant="h1">Create private repository</Header>}
      actions={<FormActions onCancel={onCancel} submitLabel="Create repository" />}
      errorText={error ?? undefined}
      errorIconAriaLabel="Error"
      >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">General settings</Header>}>
          <SpaceBetween size="m">
            <FormField label="Repository name" description="Use lowercase letters, numbers and separators such as catalog or checkout.">
              <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="catalog" autoComplete={false} />
            </FormField>
            <FormField label="Tag mutability">
              <Input value="Mutable" disabled />
            </FormField>
            <Checkbox checked={scanOnPush} onChange={({ detail }) => setScanOnPush(detail.checked)}>
              Scan on push
            </Checkbox>
            <Box variant="p" color="text-body-secondary">
              ECR scans each image for vulnerabilities when it is pushed. Keep this on for both services.
            </Box>
          </SpaceBetween>
        </Container>
      </SpaceBetween>
      </Form>
    </form>
  );
}

function RepositoryView({
  repo,
  onBack,
  onScan,
  onPush,
}: {
  repo: { name: string; scanOnPush: boolean; images: Array<{ tag: string; digest: string; pushedAt: string; sizeMb: number; scanned: boolean }>; createdAt: string };
  onBack: () => void;
  onScan: (scan: boolean) => void;
  onPush: () => void;
}) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Container Registry" }, { label: "Repositories", onClick: onBack }, { label: repo.name }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <Button variant="primary" onClick={onPush}>
              Build & push (simulated)
            </Button>
          }
        >
          {repo.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Repository details</Header>}>
          <SpaceBetween size="m">
            <Details
              columns={3}
              items={[
                { label: "Repository URI", value: repositoryUri(repo.name) },
                { label: "ARN", value: repositoryArn(repo.name) },
                { label: "Registry", value: `${ECR_HOST.split("/")[0]} (private)` },
              ]}
            />
            <Toggle checked={repo.scanOnPush} onChange={({ detail }) => onScan(detail.checked)}>
              Scan on push
            </Toggle>
          </SpaceBetween>
        </Container>
        <Table
          items={repo.images}
          trackBy="tag"
          ariaLabels={{ tableLabel: "Images" }}
          header={<Header counter={`(${repo.images.length})`}>Images</Header>}
          empty={<EmptyState title="No images" body="Choose Build & push (simulated) to build the service image and push its release tags." action={<Button onClick={onPush}>Build & push (simulated)</Button>} />}
          columnDefinitions={[
            { id: "tag", header: "Image tag", isRowHeader: true, cell: (image) => image.tag },
            { id: "digest", header: "Digest", cell: (image) => `${image.digest.slice(0, 19)}...` },
            { id: "size", header: "Size", cell: (image) => `${image.sizeMb.toFixed(1)} MB` },
            {
              id: "scan",
              header: "Scan status",
              cell: (image) => <StatusIndicator type={image.scanned ? "success" : "stopped"}>{image.scanned ? "Complete" : "Not scanned"}</StatusIndicator>,
            },
            { id: "pushed", header: "Pushed at", cell: (image) => formatDate(image.pushedAt) },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* VPC                                                                    */
/* ---------------------------------------------------------------------- */

function VpcsView({ sim }: { sim: KubeState }) {
  const vpc = sim.vpcs[0];
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Virtual Private Cloud" }, { label: "Your VPCs" }]} />}>
      <SpaceBetween size="l">
        <Table
          variant="full-page"
          items={sim.vpcs}
          trackBy="id"
          ariaLabels={{ tableLabel: "Your VPCs" }}
          header={<Header variant="awsui-h1-sticky" counter={`(${sim.vpcs.length})`}>Your VPCs</Header>}
          columnDefinitions={[
            { id: "id", header: "VPC ID", isRowHeader: true, cell: (entry) => entry.id },
            { id: "name", header: "Name", cell: (entry) => entry.name },
            { id: "cidr", header: "IPv4 CIDR", cell: (entry) => entry.cidr },
            { id: "state", header: "State", cell: () => <StatusIndicator type="success">Available</StatusIndicator> },
            { id: "tenancy", header: "Tenancy", cell: () => "Default" },
          ]}
        />
        {vpc && (
          <Table
            items={vpc.subnets}
            trackBy="id"
            ariaLabels={{ tableLabel: "Subnets" }}
            header={<Header variant="h2">Subnets in {vpc.id}</Header>}
            columnDefinitions={[
              { id: "name", header: "Name", isRowHeader: true, cell: (subnet) => subnet.name },
              { id: "id", header: "Subnet ID", cell: (subnet) => subnet.id },
              { id: "az", header: "Availability Zone", cell: (subnet) => subnet.az },
              { id: "cidr", header: "IPv4 CIDR", cell: (subnet) => subnet.cidr },
              {
                id: "type",
                header: "Type",
                cell: (subnet) => <StatusIndicator type={subnet.public ? "info" : "success"}>{subnet.public ? "Public" : "Private"}</StatusIndicator>,
              },
            ]}
          />
        )}
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Dialogs                                                                */
/* ---------------------------------------------------------------------- */

function DialogError({ error }: { error: string | null }) {
  return error ? <Alert type="error">{error}</Alert> : null;
}

function ApplyManifestDialog({ onClose, onApply }: { onClose: () => void; onApply: (yaml: string) => string | null }) {
  const [yaml, setYaml] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      visible
      size="large"
      header="Apply manifest"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button onClick={() => { setYaml(manifestTemplate()); setError(null); }}>Insert manifest template</Button>
            <Button
              variant="primary"
              onClick={() => {
                const problem = onApply(yaml);
                if (problem) setError(problem);
                else onClose();
              }}
            >
              Apply
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box variant="p" color="text-body-secondary">
          Apply Kubernetes YAML to the shop cluster. Start from the template, which includes the shop namespace, both Deployments, probes, resource requests and both Services. Use image tags from ECR, never :latest.
        </Box>
        <DialogError error={error} />
        <FormField label="Manifest (YAML)">
          <Textarea value={yaml} onChange={({ detail }) => setYaml(detail.value)} rows={18} spellcheck={false} />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

function CreateMeshDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string) => string | null }) {
  const [name, setName] = useState(MESH_NAME);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      visible
      header="Create mesh"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const problem = onCreate(name);
                if (problem) setError(problem);
                else onClose();
              }}
            >
              Create
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <DialogError error={error} />
        <FormField label="Mesh name" description="The App Mesh service mesh that holds the shop's virtual nodes, services, routers and gateway.">
          <Input value={name} onChange={({ detail }) => setName(detail.value)} autoComplete={false} />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

function CreateVirtualNodeDialog({
  sim,
  onClose,
  onCreate,
}: {
  sim: KubeState;
  onClose: () => void;
  onCreate: (input: Parameters<typeof createVirtualNode>[1]) => string | null;
}) {
  const [meshName, setMeshName] = useState(sim.meshes[0]?.name ?? MESH_NAME);
  const [name, setName] = useState("");
  const [dns, setDns] = useState("");
  const [port, setPort] = useState("8080");
  const [healthCheckPath, setHealthCheckPath] = useState("/healthz");
  const [backends, setBackends] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const meshOptions = sim.meshes.length ? sim.meshes.map((mesh) => option(mesh.name)) : [option(MESH_NAME)];
  return (
    <Modal
      visible
      size="large"
      header="Create virtual node"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const problem = onCreate({ meshName, name, dns, port: Number(port), healthCheckPath, backends });
                if (problem) setError(problem);
                else onClose();
              }}
            >
              Create virtual node
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <DialogError error={error} />
        <FormField label="Mesh">
          <Select selectedOption={option(meshName)} options={meshOptions} onChange={({ detail }) => setMeshName(detail.selectedOption.value ?? MESH_NAME)} />
        </FormField>
        <FormField label="Name" description="catalog-vn for catalog and checkout-vn for checkout.">
          <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="catalog-vn" autoComplete={false} />
        </FormField>
        <FormField label="Service discovery DNS name" description="The Kubernetes service DNS name for this workload.">
          <Input value={dns} onChange={({ detail }) => setDns(detail.value)} placeholder={CATALOG_SERVICE_DNS} autoComplete={false} />
        </FormField>
        <FormField label="Listener port">
          <Input type="number" value={port} onChange={({ detail }) => setPort(detail.value)} />
        </FormField>
        <FormField label="Health check path">
          <Input value={healthCheckPath} onChange={({ detail }) => setHealthCheckPath(detail.value)} />
        </FormField>
        <FormField label="Backends" description="Other virtual services this workload calls. checkout calls catalog through the mesh.">
          <SpaceBetween size="xs">
            {[CATALOG_SERVICE_DNS, CHECKOUT_SERVICE_DNS].map((service) => (
              <Checkbox
                key={service}
                checked={backends.includes(service)}
                onChange={({ detail }) => setBackends((current) => (detail.checked ? [...current, service] : current.filter((entry) => entry !== service)))}
              >
                {service}
              </Checkbox>
            ))}
          </SpaceBetween>
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

function CreateVirtualServiceDialog({
  sim,
  onClose,
  onCreate,
}: {
  sim: KubeState;
  onClose: () => void;
  onCreate: (input: Parameters<typeof createVirtualService>[1]) => string | null;
}) {
  const [meshName, setMeshName] = useState(sim.meshes[0]?.name ?? MESH_NAME);
  const [name, setName] = useState("");
  const [providerType, setProviderType] = useState<VirtualServiceProvider>("virtualNode");
  const [providerName, setProviderName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const meshOptions = sim.meshes.length ? sim.meshes.map((mesh) => option(mesh.name)) : [option(MESH_NAME)];
  return (
    <Modal
      visible
      header="Create virtual service"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const problem = onCreate({ meshName, name, providerType, providerName });
                if (problem) setError(problem);
                else onClose();
              }}
            >
              Create virtual service
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <DialogError error={error} />
        <FormField label="Mesh">
          <Select selectedOption={option(meshName)} options={meshOptions} onChange={({ detail }) => setMeshName(detail.selectedOption.value ?? MESH_NAME)} />
        </FormField>
        <FormField label="Virtual service name" description="Use the Kubernetes DNS name, for example catalog.shop.svc.cluster.local.">
          <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder={CATALOG_SERVICE_DNS} autoComplete={false} />
        </FormField>
        <FormField label="Provider type">
          <RadioGroup
            value={providerType}
            onChange={({ detail }) => setProviderType(detail.value as VirtualServiceProvider)}
            items={[
              { value: "virtualNode", label: "Virtual node", description: "Send traffic directly to one virtual node." },
              { value: "virtualRouter", label: "Virtual router", description: "Use weighted routes across versions." },
            ]}
          />
        </FormField>
        <FormField label="Provider name" description="The virtual node or virtual router that serves this name.">
          <Input value={providerName} onChange={({ detail }) => setProviderName(detail.value)} placeholder="catalog-vn" autoComplete={false} />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

function CreateVirtualRouterDialog({
  sim,
  onClose,
  onCreate,
}: {
  sim: KubeState;
  onClose: () => void;
  onCreate: (input: Parameters<typeof createVirtualRouter>[1]) => string | null;
}) {
  const [meshName, setMeshName] = useState(sim.meshes[0]?.name ?? MESH_NAME);
  const [name, setName] = useState("checkout-router");
  const [routeName, setRouteName] = useState("checkout-v1");
  const [matchPrefix, setMatchPrefix] = useState("/");
  const [targetVirtualNode, setTargetVirtualNode] = useState("checkout-vn");
  const [weight, setWeight] = useState("100");
  const [error, setError] = useState<string | null>(null);
  const meshOptions = sim.meshes.length ? sim.meshes.map((mesh) => option(mesh.name)) : [option(MESH_NAME)];
  return (
    <Modal
      visible
      size="large"
      header="Create virtual router"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const problem = onCreate({ meshName, name, routeName, matchPrefix, targetVirtualNode, weight: Number(weight) });
                if (problem) setError(problem);
                else onClose();
              }}
            >
              Create virtual router
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <DialogError error={error} />
        <FormField label="Mesh">
          <Select selectedOption={option(meshName)} options={meshOptions} onChange={({ detail }) => setMeshName(detail.selectedOption.value ?? MESH_NAME)} />
        </FormField>
        <FormField label="Virtual router name">
          <Input value={name} onChange={({ detail }) => setName(detail.value)} autoComplete={false} />
        </FormField>
        <FormField label="Route name">
          <Input value={routeName} onChange={({ detail }) => setRouteName(detail.value)} autoComplete={false} />
        </FormField>
        <FormField label="Match prefix">
          <Input value={matchPrefix} onChange={({ detail }) => setMatchPrefix(detail.value)} />
        </FormField>
        <FormField label="Target virtual node">
          <Input value={targetVirtualNode} onChange={({ detail }) => setTargetVirtualNode(detail.value)} placeholder="checkout-vn" autoComplete={false} />
        </FormField>
        <FormField label="Weight" description="The percentage of traffic this route sends to the target.">
          <Input type="number" value={weight} onChange={({ detail }) => setWeight(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

function CreateVirtualGatewayDialog({
  sim,
  onClose,
  onCreate,
}: {
  sim: KubeState;
  onClose: () => void;
  onCreate: (input: Parameters<typeof createVirtualGateway>[1]) => string | null;
}) {
  const [meshName, setMeshName] = useState(sim.meshes[0]?.name ?? MESH_NAME);
  const [name, setName] = useState("ingress-gw");
  const [namespace, setNamespace] = useState(NAMESPACE);
  const [listenerPort, setListenerPort] = useState("8080");
  const [scheme, setScheme] = useState<"internet-facing" | "internal">("internet-facing");
  const [gatewayRouteName, setGatewayRouteName] = useState("checkout-route");
  const [matchPrefix, setMatchPrefix] = useState("/");
  const [targetVirtualService, setTargetVirtualService] = useState(CHECKOUT_SERVICE_DNS);
  const [error, setError] = useState<string | null>(null);
  const meshOptions = sim.meshes.length ? sim.meshes.map((mesh) => option(mesh.name)) : [option(MESH_NAME)];
  return (
    <Modal
      visible
      size="large"
      header="Create virtual gateway"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const problem = onCreate({
                  meshName,
                  name,
                  namespace,
                  listenerPort: Number(listenerPort),
                  scheme,
                  gatewayRouteName,
                  matchPrefix,
                  targetVirtualService,
                });
                if (problem) setError(problem);
                else onClose();
              }}
            >
              Create virtual gateway
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box variant="p" color="text-body-secondary">
          The virtual gateway runs an Envoy ingress path in the cluster. An internet-facing Application Load Balancer forwards public requests to it.
        </Box>
        <DialogError error={error} />
        <FormField label="Mesh">
          <Select selectedOption={option(meshName)} options={meshOptions} onChange={({ detail }) => setMeshName(detail.selectedOption.value ?? MESH_NAME)} />
        </FormField>
        <FormField label="Virtual gateway name">
          <Input value={name} onChange={({ detail }) => setName(detail.value)} autoComplete={false} />
        </FormField>
        <FormField label="Namespace">
          <Input value={namespace} onChange={({ detail }) => setNamespace(detail.value)} autoComplete={false} />
        </FormField>
        <FormField label="Listener port">
          <Input type="number" value={listenerPort} onChange={({ detail }) => setListenerPort(detail.value)} />
        </FormField>
        <FormField label="Load balancer scheme">
          <RadioGroup
            value={scheme}
            onChange={({ detail }) => setScheme(detail.value as "internet-facing" | "internal")}
            items={[
              { value: "internet-facing", label: "Internet-facing", description: "A public ALB with a DNS name in the public subnets." },
              { value: "internal", label: "Internal", description: "A private load balancer for traffic inside the VPC." },
            ]}
          />
        </FormField>
        <FormField label="Gateway route name">
          <Input value={gatewayRouteName} onChange={({ detail }) => setGatewayRouteName(detail.value)} autoComplete={false} />
        </FormField>
        <FormField label="Match prefix">
          <Input value={matchPrefix} onChange={({ detail }) => setMatchPrefix(detail.value)} />
        </FormField>
        <FormField label="Target virtual service">
          <Input value={targetVirtualService} onChange={({ detail }) => setTargetVirtualService(detail.value)} autoComplete={false} />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

function ApplyPolicyDialog({
  onClose,
  onApply,
}: {
  onClose: () => void;
  onApply: (input: { kind: NetworkPolicyKind; yaml: string }) => string | null;
}) {
  const [kind, setKind] = useState<NetworkPolicyKind>("default-deny");
  const [yaml, setYaml] = useState(NETWORK_POLICY_TEMPLATES["default-deny"].yaml);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      visible
      size="large"
      header="Apply network policy"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const problem = onApply({ kind, yaml });
                if (problem) setError(problem);
                else onClose();
              }}
            >
              Apply
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box variant="p" color="text-body-secondary">
          Start with default deny, then add the two allow rules. The checkout-to-catalog rule is an ingress rule on catalog, so catalog only accepts calls from checkout.
        </Box>
        <DialogError error={error} />
        <FormField label="Policy template">
          <Select
            selectedOption={option(kind, policyLabel[kind])}
            options={(Object.keys(NETWORK_POLICY_TEMPLATES) as NetworkPolicyKind[]).map((entry) => option(entry, policyLabel[entry]))}
            onChange={({ detail }) => {
              const next = (detail.selectedOption.value ?? "default-deny") as NetworkPolicyKind;
              setKind(next);
              setYaml(NETWORK_POLICY_TEMPLATES[next].yaml);
              setError(null);
            }}
          />
        </FormField>
        <FormField label="Network policy (YAML)">
          <Textarea value={yaml} onChange={({ detail }) => setYaml(detail.value)} rows={16} spellcheck={false} />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

function HpaDialog({ sim, onClose, onSave }: { sim: KubeState; onClose: () => void; onSave: (input: { minReplicas: number; maxReplicas: number; targetCpuUtilization: number }) => string | null }) {
  const hpa = findHpa(sim, "checkout");
  const [minReplicas, setMinReplicas] = useState(String(hpa?.minReplicas ?? 2));
  const [maxReplicas, setMaxReplicas] = useState(String(hpa?.maxReplicas ?? 10));
  const [targetCpu, setTargetCpu] = useState(String(hpa?.targetCpuUtilization ?? 60));
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      visible
      header={hpa ? "Edit Horizontal Pod Autoscaler" : "Create Horizontal Pod Autoscaler"}
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const problem = onSave({ minReplicas: Number(minReplicas), maxReplicas: Number(maxReplicas), targetCpuUtilization: Number(targetCpu) });
                if (problem) setError(problem);
                else onClose();
              }}
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <DialogError error={error} />
        <FormField label="Target Deployment">
          <Input value="checkout" disabled />
        </FormField>
        <FormField label="Minimum replicas">
          <Input type="number" value={minReplicas} onChange={({ detail }) => setMinReplicas(detail.value)} />
        </FormField>
        <FormField label="Maximum replicas">
          <Input type="number" value={maxReplicas} onChange={({ detail }) => setMaxReplicas(detail.value)} />
        </FormField>
        <FormField label="Target CPU utilization (%)" description="The HPA adds replicas when average CPU exceeds this percentage of each pod's request.">
          <Input type="number" value={targetCpu} onChange={({ detail }) => setTargetCpu(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

function ShiftTrafficDialog({
  sim,
  onClose,
  onShift,
}: {
  sim: KubeState;
  onClose: () => void;
  onShift: (input: { stableWeight: number; candidateWeight: number }) => string | null;
}) {
  const canary = sim.canary;
  const [stableWeight, setStableWeight] = useState(String(canary.candidateWeight > 0 ? canary.stableWeight : 90));
  const [candidateWeight, setCandidateWeight] = useState(String(canary.candidateWeight > 0 ? canary.candidateWeight : 10));
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      visible
      header="Shift traffic"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const problem = onShift({ stableWeight: Number(stableWeight), candidateWeight: Number(candidateWeight) });
                if (problem) setError(problem);
                else onClose();
              }}
            >
              Apply weights
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box variant="p" color="text-body-secondary">
          Stable is checkout:{canary.stableTag}. Candidate is checkout:{canary.candidateTag}. Both weights must be whole numbers from 1 to 99 and add up to 100.
        </Box>
        <DialogError error={error} />
        <FormField label="Stable weight (%)">
          <Input type="number" value={stableWeight} onChange={({ detail }) => setStableWeight(detail.value)} />
        </FormField>
        <FormField label="Candidate weight (%)">
          <Input type="number" value={candidateWeight} onChange={({ detail }) => setCandidateWeight(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}