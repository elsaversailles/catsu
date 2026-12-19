"use client";
/**
 * Lab 9 on AWS: a secure three-tier network for a booking app. One Cloudscape
 * console covers the VPC console (VPCs, subnets, route tables, NAT gateways,
 * security groups, Reachability Analyzer), EC2 (instances, load balancers,
 * target groups) and Aurora and RDS (databases, subnet groups). The side
 * navigation switches with the service, like the real console.
 */
import Alert from "@cloudscape-design/components/alert";
import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import Autosuggest from "@cloudscape-design/components/autosuggest";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import Multiselect from "@cloudscape-design/components/multiselect";
import Pagination from "@cloudscape-design/components/pagination";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TextFilter from "@cloudscape-design/components/text-filter";
import Textarea from "@cloudscape-design/components/textarea";
import Tiles from "@cloudscape-design/components/tiles";
import Wizard from "@cloudscape-design/components/wizard";
import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  allocateElasticIp,
  AZS,
  browseResponse,
  createAndAnalyzePath,
  createDatabase,
  createDbSubnetGroup,
  createInitialThreeTierState,
  createLoadBalancer,
  createNatGateway,
  createSecurityGroup,
  createTargetGroup,
  createVpcAndMore,
  createVpcOnly,
  DEFAULT_USER_DATA,
  deleteDatabase,
  deleteLoadBalancer,
  deletePath,
  deleteSecurityGroup,
  deleteVpc,
  deregisterTargets,
  ENDPOINT_TYPES,
  ENGINE_VERSIONS,
  findDatabase,
  findGroup,
  findLoadBalancer,
  findSubnet,
  findTargetGroup,
  findVpc,
  groupNames,
  groupsIn,
  INSTANCE_CLASSES,
  isPublicSubnet,
  launchInstance,
  loadBalancersFor,
  modifyDatabase,
  MY_IP,
  NEW_SUBNET_GROUP,
  pathEndpoints,
  planSubnets,
  reanalyzePath,
  recordVisit,
  refreshDatabases,
  refreshLoadBalancers,
  refreshNatGateways,
  registerTargets,
  REGION_LABEL,
  routeTableFor,
  RULE_TYPES,
  rulePortLabel,
  ruleSourceLabel,
  setHealthCheckPath,
  setInboundRules,
  setRoutes,
  subnetLabel,
  subnetsIn,
  targetHealth,
  targetLabel,
  terminateInstance,
  threeTierAppAwsResources,
  threeTierAppAwsTasks,
  type Az,
  type Database,
  type DbDeployment,
  type DbTemplate,
  type EndpointType,
  type Instance,
  type LoadBalancer,
  type NatOption,
  type PathAnalysis,
  type RouteTable,
  type RuleInput,
  type RuleType,
  type SecurityGroup,
  type SimResult,
  type Subnet,
  type ThreeTierState,
  type Vpc,
} from "@/lib/console/wave2/three-tier-app-aws-sim";
import { AwsConsoleFrame } from "../aws/aws-frame";
import { ConfirmModal, Crumbs, Details, NOT_IN_LAB, WebsitePreviewModal } from "../aws/aws-ui";
import type { NavGroup } from "../console-shell";
import { useConsole, useLabState, type Flash } from "../kit";

type View =
  | { name: "vpcs" }
  | { name: "create-vpc" }
  | { name: "subnets" }
  | { name: "route-tables" }
  | { name: "route-table"; id: string }
  | { name: "edit-routes"; id: string }
  | { name: "igws" }
  | { name: "nat-gateways" }
  | { name: "create-nat" }
  | { name: "security-groups" }
  | { name: "create-sg" }
  | { name: "sg"; id: string }
  | { name: "edit-inbound"; id: string }
  | { name: "reachability" }
  | { name: "create-path" }
  | { name: "path"; id: string }
  | { name: "instances" }
  | { name: "launch" }
  | { name: "load-balancers" }
  | { name: "lb-types" }
  | { name: "create-alb" }
  | { name: "lb"; lb: string }
  | { name: "target-groups" }
  | { name: "create-tg"; returnToAlb: boolean }
  | { name: "tg"; arn: string }
  | { name: "databases" }
  | { name: "create-db" }
  | { name: "db"; id: string }
  | { name: "modify-db"; id: string }
  | { name: "subnet-groups" }
  | { name: "create-subnet-group" };

type Area = "vpc" | "ec2" | "rds";
type Go = (view: View, flash?: Flash) => void;
type Run = (result: SimResult, success?: string, next?: View) => string | null;

const AREAS: Record<Area, { product: string; nav: string }> = {
  vpc: { product: "VPC", nav: "VPC dashboard" },
  ec2: { product: "EC2", nav: "EC2" },
  rds: { product: "Aurora and RDS", nav: "Aurora and RDS" },
};

const EC2_VIEWS = new Set(["instances", "launch", "load-balancers", "lb-types", "create-alb", "lb", "target-groups", "create-tg", "tg"]);
const RDS_VIEWS = new Set(["databases", "create-db", "db", "modify-db", "subnet-groups", "create-subnet-group"]);
const areaOf = (view: View): Area => (EC2_VIEWS.has(view.name) ? "ec2" : RDS_VIEWS.has(view.name) ? "rds" : "vpc");

/** The side navigation item each page sits under. */
const NAV_FOR: Record<View["name"], string> = {
  vpcs: "Your VPCs",
  "create-vpc": "Your VPCs",
  subnets: "Subnets",
  "route-tables": "Route tables",
  "route-table": "Route tables",
  "edit-routes": "Route tables",
  igws: "Internet gateways",
  "nat-gateways": "NAT gateways",
  "create-nat": "NAT gateways",
  "security-groups": "Security groups",
  "create-sg": "Security groups",
  sg: "Security groups",
  "edit-inbound": "Security groups",
  reachability: "Reachability Analyzer",
  "create-path": "Reachability Analyzer",
  path: "Reachability Analyzer",
  instances: "Instances",
  launch: "Instances",
  "load-balancers": "Load Balancers",
  "lb-types": "Load Balancers",
  "create-alb": "Load Balancers",
  lb: "Load Balancers",
  "target-groups": "Target Groups",
  "create-tg": "Target Groups",
  tg: "Target Groups",
  databases: "Databases",
  "create-db": "Databases",
  db: "Databases",
  "modify-db": "Databases",
  "subnet-groups": "Subnet groups",
  "create-subnet-group": "Subnet groups",
};

const dash = "–";
/** For read-only selects that show the one value this lab supports. */
const noop = () => {};
const info = <Link variant="info">Info</Link>;

type Option = { value: string; label: string; description?: string; disabled?: boolean };

function ValueSelect({
  value,
  options,
  onChange,
  ariaLabel,
  disabled,
  placeholder,
}: {
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <Select
      selectedOption={options.find((option) => option.value === value) ?? null}
      onChange={({ detail }) => onChange(detail.selectedOption.value ?? "")}
      options={options}
      ariaLabel={ariaLabel}
      disabled={disabled}
      placeholder={placeholder ?? "Choose an option"}
    />
  );
}

function MultiValueSelect({
  values,
  options,
  onChange,
  placeholder,
  ariaLabel,
}: {
  values: string[];
  options: Option[];
  onChange: (values: string[]) => void;
  placeholder: string;
  ariaLabel?: string;
}) {
  return (
    <Multiselect
      selectedOptions={options.filter((option) => values.includes(option.value))}
      onChange={({ detail }) => onChange(detail.selectedOptions.map((option) => option.value ?? ""))}
      options={options}
      placeholder={placeholder}
      ariaLabel={ariaLabel}
      deselectAriaLabel={(option) => `Remove ${option.label}`}
      filteringType="auto"
    />
  );
}

/** The Cancel / submit row at the bottom of a create page. */
function FormButtons({ onCancel, submitLabel }: { onCancel: () => void; submitLabel: string }) {
  return (
    <SpaceBetween direction="horizontal" size="xs">
      <Button formAction="none" variant="link" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant="primary">{submitLabel}</Button>
    </SpaceBetween>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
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

/** A resource list like the console's: counter, actions, a filter box, selection and pagination. */
function ResourceTable<T>({
  title,
  description,
  items,
  columns,
  itemName,
  filterText,
  actions,
  selected,
  onSelect,
  multi = false,
  empty,
  variant = "full-page",
}: {
  title: string;
  description?: ReactNode;
  items: T[];
  columns: TableProps.ColumnDefinition<T>[];
  itemName: (item: T) => string;
  filterText: (item: T) => string;
  actions?: ReactNode;
  selected?: T[];
  onSelect?: (items: T[]) => void;
  multi?: boolean;
  empty: ReactNode;
  variant?: "full-page" | "container";
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const rows = term ? items.filter((item) => filterText(item).toLowerCase().includes(term)) : items;
  return (
    <Table
      variant={variant}
      items={rows}
      trackBy={(item) => itemName(item)}
      selectionType={onSelect ? (multi ? "multi" : "single") : undefined}
      selectedItems={selected ?? []}
      onSelectionChange={({ detail }) => onSelect?.(detail.selectedItems)}
      ariaLabels={{
        tableLabel: title,
        selectionGroupLabel: `${title} selection`,
        itemSelectionLabel: (_, item) => `Select ${itemName(item)}`,
        allItemsSelectionLabel: () => "Select all",
      }}
      header={
        <Header variant={variant === "full-page" ? "awsui-h1-sticky" : "h2"} counter={`(${items.length})`} info={info} description={description} actions={actions}>
          {title}
        </Header>
      }
      filter={
        <TextFilter
          filteringText={query}
          onChange={({ detail }) => setQuery(detail.filteringText)}
          filteringPlaceholder={`Find ${title.toLowerCase()}`}
          filteringAriaLabel={`Find ${title.toLowerCase()}`}
          countText={term ? `${rows.length} match${rows.length === 1 ? "" : "es"}` : undefined}
        />
      }
      pagination={<Pagination currentPageIndex={1} pagesCount={1} ariaLabels={{ nextPageLabel: "Next page", previousPageLabel: "Previous page", pageLabel: (page) => `Page ${page}` }} />}
      columnDefinitions={columns}
      empty={term ? <Box textAlign="center">No matches for &quot;{query}&quot;.</Box> : empty}
    />
  );
}

const vpcName = (vpc: Vpc | undefined) => (vpc ? vpc.name || (vpc.isDefault ? "(default)" : vpc.id) : dash);
const vpcOptions = (sim: ThreeTierState): Option[] =>
  sim.vpcs.map((vpc) => ({ value: vpc.id, label: vpc.name ? `${vpc.id} (${vpc.name})` : `${vpc.id}${vpc.isDefault ? " (default)" : ""}`, description: vpc.cidr }));
const groupOptions = (sim: ThreeTierState, vpcId: string): Option[] =>
  groupsIn(sim, vpcId).map((group) => ({ value: group.id, label: group.name, description: group.id }));
const subnetOption = (sim: ThreeTierState, subnet: Subnet): Option => ({
  value: subnet.id,
  label: subnet.name || subnet.id,
  description: `${subnet.id} · ${subnet.az} · ${subnet.cidr}${isPublicSubnet(sim, subnet.id) ? " · public" : ""}`,
});
const tableName = (table: RouteTable) => table.name || dash;

interface AlbDraft {
  name: string;
  scheme: "internet-facing" | "internal";
  vpcId: string;
  zones: Az[];
  subnetByZone: Partial<Record<Az, string>>;
  securityGroupIds: string[];
  listenerPort: string;
  targetGroupArn: string;
}

function newAlbDraft(sim: ThreeTierState, vpcId = sim.vpcs[0].id): AlbDraft {
  const fallback = groupsIn(sim, vpcId).find((group) => group.isDefault);
  return { name: "", scheme: "internet-facing", vpcId, zones: [], subnetByZone: {}, securityGroupIds: fallback ? [fallback.id] : [], listenerPort: "80", targetGroupArn: "" };
}

type Dialog =
  | { kind: "delete-vpc"; id: string }
  | { kind: "delete-db"; id: string }
  | { kind: "terminate"; id: string }
  | { kind: "browse"; lb: string }
  | null;

export function ThreeTierAppAwsConsole() {
  const [sim, setSim] = useLabState<ThreeTierState>(createInitialThreeTierState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [albDraft, setAlbDraft] = useState<AlbDraft | null>(null);
  const state = useConsole<View>(
    { name: "vpcs" },
    { entries: { vpc: { name: "vpcs" }, ec2: { name: "instances" }, rds: { name: "databases" } } },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => threeTierAppAwsTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  const run: Run = useCallback(
    (result, success, next) => {
      if (!result.ok) {
        return result.error;
      }
      setSim(result.state);
      const message: Flash = success ? { kind: "success", message: success } : null;
      if (next) {
        go(next, message);
      } else {
        setFlash(message);
      }
      return null;
    },
    [go, setFlash, setSim],
  );

  const area = areaOf(view);
  const active = NAV_FOR[view.name];
  const item = (label: string, target?: View) => ({ label, active: label === active, onSelect: target ? () => go(target) : undefined });
  const navGroups: NavGroup[] =
    area === "vpc"
      ? [
          { label: "", items: [item("VPC dashboard")] },
          {
            label: "Virtual private cloud",
            items: [
              item("Your VPCs", { name: "vpcs" }),
              item("Subnets", { name: "subnets" }),
              item("Route tables", { name: "route-tables" }),
              item("Internet gateways", { name: "igws" }),
              item("Elastic IPs"),
              item("Managed prefix lists"),
              item("NAT gateways", { name: "nat-gateways" }),
              item("Peering connections"),
            ],
          },
          { label: "Security", items: [item("Network ACLs"), item("Security groups", { name: "security-groups" })] },
          { label: "Network Analysis", items: [item("Reachability Analyzer", { name: "reachability" }), item("Network Access Analyzer")] },
        ]
      : area === "ec2"
        ? [
            { label: "", items: [item("EC2 Dashboard"), item("EC2 Global View"), item("Events")] },
            { label: "Instances", items: [item("Instances", { name: "instances" }), item("Instance Types"), item("Launch Templates")] },
            { label: "Images", items: [item("AMIs")] },
            { label: "Network & Security", items: [item("Security Groups"), item("Elastic IPs"), item("Key Pairs"), item("Network Interfaces")] },
            { label: "Load Balancing", items: [item("Load Balancers", { name: "load-balancers" }), item("Target Groups", { name: "target-groups" })] },
          ]
        : [
            {
              label: "",
              items: [
                item("Dashboard"),
                item("Databases", { name: "databases" }),
                item("Query editor"),
                item("Performance insights"),
                item("Snapshots"),
                item("Automated backups"),
                item("Proxies"),
                item("Subnet groups", { name: "subnet-groups" }),
                item("Parameter groups"),
                item("Option groups"),
                item("Events"),
              ],
            },
          ];

  let content: ReactNode;
  switch (view.name) {
    case "vpcs":
      content = <VpcsView sim={sim} go={go} onDelete={(id) => setDialog({ kind: "delete-vpc", id })} />;
      break;
    case "create-vpc":
      content = <CreateVpcView sim={sim} go={go} run={run} />;
      break;
    case "subnets":
      content = <SubnetsView sim={sim} />;
      break;
    case "route-tables":
      content = <RouteTablesView sim={sim} go={go} />;
      break;
    case "route-table":
      content = <RouteTableView sim={sim} go={go} id={view.id} />;
      break;
    case "edit-routes":
      content = <EditRoutesView sim={sim} go={go} run={run} id={view.id} />;
      break;
    case "igws":
      content = <InternetGatewaysView sim={sim} />;
      break;
    case "nat-gateways":
      content = <NatGatewaysView sim={sim} go={go} onRefresh={() => setSim(refreshNatGateways)} />;
      break;
    case "create-nat":
      content = <CreateNatView sim={sim} go={go} run={run} setSim={setSim} />;
      break;
    case "security-groups":
      content = <SecurityGroupsView sim={sim} go={go} run={run} />;
      break;
    case "create-sg":
      content = <CreateSecurityGroupView sim={sim} go={go} run={run} />;
      break;
    case "sg":
      content = <SecurityGroupView sim={sim} go={go} id={view.id} />;
      break;
    case "edit-inbound":
      content = <EditInboundView sim={sim} go={go} run={run} id={view.id} />;
      break;
    case "reachability":
      content = <ReachabilityView sim={sim} go={go} run={run} setSim={setSim} />;
      break;
    case "create-path":
      content = <CreatePathView sim={sim} go={go} run={run} />;
      break;
    case "path":
      content = <PathView sim={sim} go={go} run={run} id={view.id} />;
      break;
    case "instances":
      content = <InstancesView sim={sim} go={go} onTerminate={(id) => setDialog({ kind: "terminate", id })} />;
      break;
    case "launch":
      content = <LaunchView sim={sim} go={go} run={run} />;
      break;
    case "load-balancers":
      content = (
        <LoadBalancersView
          sim={sim}
          go={go}
          run={run}
          onRefresh={() => setSim(refreshLoadBalancers)}
          onCreate={() => {
            setAlbDraft(null);
            go({ name: "lb-types" });
          }}
        />
      );
      break;
    case "lb-types":
      content = <LoadBalancerTypesView go={go} />;
      break;
    case "create-alb":
      content = <CreateAlbView sim={sim} go={go} run={run} draft={albDraft ?? newAlbDraft(sim)} setDraft={setAlbDraft} />;
      break;
    case "lb":
      content = <LoadBalancerView sim={sim} go={go} name={view.lb} onBrowse={() => {
        setSim((current) => recordVisit(current, view.lb));
        setDialog({ kind: "browse", lb: view.lb });
      }} />;
      break;
    case "target-groups":
      content = <TargetGroupsView sim={sim} go={go} />;
      break;
    case "create-tg":
      content = (
        <CreateTargetGroupView
          sim={sim}
          go={go}
          initialVpcId={view.returnToAlb ? albDraft?.vpcId : undefined}
          onCreate={(result, name) => {
            if (!result.ok) return result.error;
            const created = result.state.targetGroups.find((group) => group.name === name)!;
            setSim(result.state);
            const message: Flash = { kind: "success", message: `Successfully created target group: ${name}` };
            if (view.returnToAlb) {
              setAlbDraft((draft) => ({ ...(draft ?? newAlbDraft(result.state)), targetGroupArn: created.arn }));
              go({ name: "create-alb" }, message);
            } else {
              go({ name: "tg", arn: created.arn }, message);
            }
            return null;
          }}
          onCancel={() => go(view.returnToAlb ? { name: "create-alb" } : { name: "target-groups" })}
        />
      );
      break;
    case "tg":
      content = <TargetGroupView sim={sim} go={go} run={run} arn={view.arn} />;
      break;
    case "databases":
      content = <DatabasesView sim={sim} go={go} onRefresh={() => setSim(refreshDatabases)} onDelete={(id) => setDialog({ kind: "delete-db", id })} />;
      break;
    case "create-db":
      content = <CreateDatabaseView sim={sim} go={go} run={run} />;
      break;
    case "db":
      content = <DatabaseView sim={sim} go={go} id={view.id} onRefresh={() => setSim(refreshDatabases)} onDelete={() => setDialog({ kind: "delete-db", id: view.id })} />;
      break;
    case "modify-db":
      content = <ModifyDatabaseView sim={sim} go={go} run={run} id={view.id} />;
      break;
    case "subnet-groups":
      content = <SubnetGroupsView sim={sim} go={go} />;
      break;
    case "create-subnet-group":
      content = <CreateSubnetGroupView sim={sim} go={go} run={run} />;
      break;
  }

  const browsing = dialog?.kind === "browse" ? findLoadBalancer(sim, dialog.lb) : undefined;
  return (
    <AwsConsoleFrame
      labId="three-tier-app"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel={AREAS[area].product}
      navTitle={AREAS[area].nav}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => threeTierAppAwsResources(sim)}
    >
      {content}
      {browsing && (
        <WebsitePreviewModal
          title="Browse site (simulated)"
          url={`http://${browsing.dnsName}/`}
          response={browseResponse(sim, browsing.name)}
          siteTitle="Booking app"
          tagline="Served by the app tier in private subnets, through the load balancer."
          successMessage="The booking app loaded through the load balancer's DNS name."
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "delete-vpc" && (
        <ConfirmModal
          title={`Delete VPC ${dialog.id}`}
          description="Deleting the VPC also deletes its subnets, route tables, internet gateway, NAT gateways and security groups."
          phrase="delete"
          confirmLabel="Delete"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const error = run(deleteVpc(sim, dialog.id), `Deleted VPC ${dialog.id}.`);
            if (error) setFlash({ kind: "error", message: error });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "delete-db" && (
        <ConfirmModal
          title={`Delete ${dialog.id} instance?`}
          description="The DB instance and its automated backups are deleted. In this lab no final snapshot is kept."
          phrase="delete me"
          confirmLabel="Delete"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const error = run(deleteDatabase(sim, dialog.id), `Deleted DB instance ${dialog.id}.`, { name: "databases" });
            if (error) setFlash({ kind: "error", message: error });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "terminate" && (
        <Modal
          visible
          header="Terminate (delete) instance?"
          closeAriaLabel="Close dialog"
          onDismiss={() => setDialog(null)}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDialog(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    run(terminateInstance(sim, dialog.id), `Successfully terminated (deleted) ${dialog.id}.`);
                    setDialog(null);
                  }}
                >
                  Terminate (delete)
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          Terminating {dialog.id} deletes it and its root volume. It&apos;s also removed from its target groups.
        </Modal>
      )}
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* VPC: Your VPCs and Create VPC                                           */
/* ---------------------------------------------------------------------- */

function VpcsView({ sim, go, onDelete }: { sim: ThreeTierState; go: Go; onDelete: (id: string) => void }) {
  const [selected, setSelected] = useState<Vpc[]>([]);
  const current = selected[0] ? findVpc(sim, selected[0].id) : undefined;
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "VPC" }, { label: "Your VPCs" }]} />}>
      <ResourceTable
        title="Your VPCs"
        items={sim.vpcs}
        itemName={(vpc) => vpc.id}
        filterText={(vpc) => `${vpc.name} ${vpc.id} ${vpc.cidr}`}
        selected={current ? [current] : []}
        onSelect={setSelected}
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <ButtonDropdown
              disabled={!current}
              items={[
                { id: "delete", text: "Delete VPC" },
                { id: "settings", text: "Edit VPC settings", disabled: true, disabledReason: NOT_IN_LAB },
                { id: "cidrs", text: "Edit CIDRs", disabled: true, disabledReason: NOT_IN_LAB },
              ]}
              onItemClick={({ detail }) => detail.id === "delete" && current && onDelete(current.id)}
            >
              Actions
            </ButtonDropdown>
            <Button variant="primary" onClick={() => go({ name: "create-vpc" })}>
              Create VPC
            </Button>
          </SpaceBetween>
        }
        columns={[
          { id: "name", header: "Name", isRowHeader: true, cell: (vpc) => vpc.name || dash },
          { id: "id", header: "VPC ID", cell: (vpc) => vpc.id },
          { id: "state", header: "State", cell: () => <StatusIndicator type="success">Available</StatusIndicator> },
          { id: "cidr", header: "IPv4 CIDR", cell: (vpc) => vpc.cidr },
          { id: "main", header: "Main route table", cell: (vpc) => sim.routeTables.find((table) => table.vpcId === vpc.id && table.main)?.id ?? dash },
          { id: "default", header: "Default VPC", cell: (vpc) => (vpc.isDefault ? "Yes" : "No") },
          { id: "subnets", header: "Subnets", cell: (vpc) => subnetsIn(sim, vpc.id).length },
        ]}
        empty={<EmptyState title="No VPCs" body="You don't have any VPCs in this Region." />}
      />
    </ContentLayout>
  );
}

function CreateVpcView({ sim, go, run }: { sim: ThreeTierState; go: Go; run: Run }) {
  const [mode, setMode] = useState<"vpc-only" | "vpc-and-more">("vpc-only");
  const [nameTag, setNameTag] = useState("project");
  const [autoGenerate, setAutoGenerate] = useState(true);
  const [cidr, setCidr] = useState("10.0.0.0/16");
  const [azCount, setAzCount] = useState(2);
  const [azs, setAzs] = useState<Az[]>(["us-east-1a", "us-east-1b", "us-east-1c"]);
  const [publicCount, setPublicCount] = useState(2);
  const [privateCount, setPrivateCount] = useState(2);
  const [nat, setNat] = useState<NatOption>("none");
  const [s3Endpoint, setS3Endpoint] = useState(true);
  const [dnsHostnames, setDnsHostnames] = useState(true);
  const [dnsResolution, setDnsResolution] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const chosenAzs = azs.slice(0, azCount);
  const natPossible = publicCount > 0 && privateCount > 0;
  const plan = planSubnets({ nameTag, autoGenerate, cidr, azs: chosenAzs, publicSubnets: publicCount, privateSubnets: privateCount });
  const tag = nameTag.trim();
  const named = (text: string) => (autoGenerate && tag ? `${tag}-${text}` : "(no name)");
  const routeTables = [
    ...(publicCount > 0 ? [named("rtb-public")] : []),
    ...plan.filter((item) => item.tier === "private").map((item) => item.name || "(no name)").map((name) => name.replace("subnet-", "rtb-")),
  ];
  const natCount = !natPossible || nat === "none" ? 0 : nat === "1az" ? 1 : azCount;
  const connections = [
    ...(publicCount > 0 ? [named("igw")] : []),
    ...Array.from({ length: natCount }, (_, index) => named(`nat-public${index + 1}-${chosenAzs[index]}`)),
    ...(s3Endpoint ? [named("vpce-s3")] : []),
  ];

  function changeAzCount(next: number) {
    setPrivateCount((count) => (count === 0 ? 0 : count > azCount ? next * 2 : next));
    setPublicCount((count) => (count === 0 ? 0 : next));
    setAzCount(next);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (mode === "vpc-only") {
      const result = createVpcOnly(sim, { name: nameTag, cidr });
      if (!result.ok) return setError(result.error);
      const vpc = result.state.vpcs[result.state.vpcs.length - 1];
      setError(run(result, `You successfully created ${vpc.id}${vpc.name ? ` / ${vpc.name}` : ""}.`, { name: "vpcs" }));
      return;
    }
    const result = createVpcAndMore(sim, {
      nameTag,
      autoGenerate,
      cidr,
      azs: chosenAzs,
      publicSubnets: publicCount,
      privateSubnets: privateCount,
      nat: natPossible ? nat : "none",
      s3Endpoint,
      dnsHostnames,
      dnsResolution,
    });
    if (!result.ok) return setError(result.error);
    const vpc = result.state.vpcs[result.state.vpcs.length - 1];
    const subnets = subnetsIn(result.state, vpc.id).length;
    setError(
      run(
        result,
        `Your VPC is ready: ${vpc.name || vpc.id} (${vpc.id}) with ${subnets} subnets${publicCount > 0 ? ", an internet gateway" : ""}${natCount > 0 ? ` and ${natCount} NAT gateway${natCount === 1 ? "" : "s"}` : ", and no NAT gateway"}.`,
        { name: "vpcs" },
      ),
    );
  }

  const countOptions = (values: number[]) => values.map((value) => ({ id: String(value), text: String(value) }));
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "VPC", onClick: () => go({ name: "vpcs" }) }, { label: "Your VPCs", onClick: () => go({ name: "vpcs" }) }, { label: "Create VPC" }]} />}
      header={
        <Header variant="h1" info={info} description="A VPC is an isolated portion of the AWS Cloud populated by AWS objects, such as Amazon EC2 instances.">
          Create VPC
        </Header>
      }
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={() => go({ name: "vpcs" })} submitLabel="Create VPC" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">VPC settings</Header>}>
              <SpaceBetween size="l">
                <FormField label="Resources to create" info={info} description="Create only the VPC resource or the VPC and other networking resources.">
                  <Tiles
                    value={mode}
                    onChange={({ detail }) => setMode(detail.value as "vpc-only" | "vpc-and-more")}
                    items={[
                      { value: "vpc-only", label: "VPC only" },
                      { value: "vpc-and-more", label: "VPC and more" },
                    ]}
                  />
                </FormField>
                {mode === "vpc-only" ? (
                  <FormField label="Name tag - optional" description="Creates a tag with a key of 'Name' and a value that you specify.">
                    <Input value={nameTag} onChange={({ detail }) => setNameTag(detail.value)} placeholder="my-vpc-01" />
                  </FormField>
                ) : (
                  <FormField
                    label="Name tag auto-generation"
                    info={info}
                    description="Enter a value for the Name tag. This value will be used to auto-generate Name tags for all resources in the VPC."
                  >
                    <SpaceBetween size="xs">
                      <Checkbox checked={autoGenerate} onChange={({ detail }) => setAutoGenerate(detail.checked)}>
                        Auto-generate
                      </Checkbox>
                      <Input value={nameTag} onChange={({ detail }) => setNameTag(detail.value)} ariaLabel="Name tag auto-generation" />
                    </SpaceBetween>
                  </FormField>
                )}
                <FormField label="IPv4 CIDR block" info={info} description="Determine the starting IP and the size of your VPC using CIDR notation." constraintText="CIDR block size must be between /16 and /28.">
                  <Input value={cidr} onChange={({ detail }) => setCidr(detail.value)} />
                </FormField>
                <FormField label="IPv6 CIDR block" info={info}>
                  <RadioGroup
                    value="none"
                    items={[
                      { value: "none", label: "No IPv6 CIDR block" },
                      { value: "ipam", label: "IPAM-allocated IPv6 CIDR block", disabled: true },
                      { value: "amazon", label: "Amazon-provided IPv6 CIDR block", disabled: true },
                    ]}
                  />
                </FormField>
                <FormField label="Tenancy" info={info}>
                  <Select onChange={noop} selectedOption={{ value: "default", label: "Default" }} options={[{ value: "default", label: "Default" }]} disabled />
                </FormField>
                {mode === "vpc-and-more" && (
                  <>
                    <FormField label="Number of Availability Zones (AZs)" info={info} description="Choose the number of AZs in which to provision subnets. We recommend at least two AZs for high availability.">
                      <SegmentedControl label="Number of Availability Zones (AZs)" selectedId={String(azCount)} onChange={({ detail }) => changeAzCount(Number(detail.selectedId))} options={countOptions([1, 2, 3])} />
                    </FormField>
                    <ExpandableSection headerText="Customize AZs">
                      <SpaceBetween size="s">
                        {chosenAzs.map((az, index) => (
                          <FormField key={index} label={["First", "Second", "Third"][index] + " availability zone"}>
                            <ValueSelect
                              value={az}
                              onChange={(value) => setAzs((current) => current.map((item, position) => (position === index ? (value as Az) : item)))}
                              options={AZS.map((zone) => ({ value: zone, label: zone }))}
                            />
                          </FormField>
                        ))}
                      </SpaceBetween>
                    </ExpandableSection>
                    <FormField label="Number of public subnets" info={info} description="The number of public subnets to add to your VPC. Use public subnets for web applications that need to be publicly accessible over the internet.">
                      <SegmentedControl label="Number of public subnets" selectedId={String(publicCount)} onChange={({ detail }) => setPublicCount(Number(detail.selectedId))} options={countOptions([0, azCount])} />
                    </FormField>
                    <FormField label="Number of private subnets" info={info} description="The number of private subnets to add to your VPC. Use private subnets to secure backend resources that don't need public access.">
                      <SegmentedControl
                        label="Number of private subnets"
                        selectedId={String(privateCount)}
                        onChange={({ detail }) => setPrivateCount(Number(detail.selectedId))}
                        options={countOptions([0, azCount, azCount * 2])}
                      />
                    </FormField>
                    <FormField label="NAT gateways ($)" info={info} description="Choose the number of AZs in which to create NAT gateways. Note that there is a charge for each NAT gateway.">
                      <SegmentedControl
                        label="NAT gateways ($)"
                        selectedId={natPossible ? nat : "none"}
                        onChange={({ detail }) => setNat(detail.selectedId as NatOption)}
                        options={[
                          { id: "none", text: "None" },
                          { id: "1az", text: "In 1 AZ", disabled: !natPossible },
                          { id: "per-az", text: "1 per AZ", disabled: !natPossible },
                        ]}
                      />
                    </FormField>
                    <FormField label="VPC endpoints" info={info} description="Endpoints can help reduce NAT gateway charges and improve security by accessing S3 directly from the VPC.">
                      <SegmentedControl
                        label="VPC endpoints"
                        selectedId={s3Endpoint ? "s3" : "none"}
                        onChange={({ detail }) => setS3Endpoint(detail.selectedId === "s3")}
                        options={[
                          { id: "none", text: "None" },
                          { id: "s3", text: "S3 Gateway" },
                        ]}
                      />
                    </FormField>
                    <FormField label="DNS options" info={info}>
                      <SpaceBetween size="xxs">
                        <Checkbox checked={dnsHostnames} onChange={({ detail }) => setDnsHostnames(detail.checked)}>
                          Enable DNS hostnames
                        </Checkbox>
                        <Checkbox checked={dnsResolution} onChange={({ detail }) => setDnsResolution(detail.checked)}>
                          Enable DNS resolution
                        </Checkbox>
                      </SpaceBetween>
                    </FormField>
                  </>
                )}
              </SpaceBetween>
            </Container>
            {mode === "vpc-and-more" && (
              <Container header={<Header variant="h2">Preview</Header>}>
                <ColumnLayout columns={4} variant="text-grid">
                  <SpaceBetween size="xs">
                    <Box variant="awsui-key-label">VPC</Box>
                    <Box>{named("vpc")}</Box>
                    <Box color="text-body-secondary">{cidr}</Box>
                  </SpaceBetween>
                  <SpaceBetween size="xs">
                    <Box variant="awsui-key-label">Subnets ({plan.length})</Box>
                    {chosenAzs.map((az) => (
                      <SpaceBetween key={az} size="xxs">
                        <Box variant="small">{az}</Box>
                        {plan
                          .filter((subnet) => subnet.az === az)
                          .map((subnet) => (
                            <Box key={subnet.cidr} fontSize="body-s">
                              {subnet.name || "(no name)"} · {subnet.cidr}
                            </Box>
                          ))}
                      </SpaceBetween>
                    ))}
                  </SpaceBetween>
                  <SpaceBetween size="xs">
                    <Box variant="awsui-key-label">Route tables ({routeTables.length})</Box>
                    {routeTables.map((name, index) => (
                      <Box key={`${name}-${index}`} fontSize="body-s">
                        {name}
                      </Box>
                    ))}
                  </SpaceBetween>
                  <SpaceBetween size="xs">
                    <Box variant="awsui-key-label">Network connections ({connections.length})</Box>
                    {connections.map((name, index) => (
                      <Box key={`${name}-${index}`} fontSize="body-s">
                        {name}
                      </Box>
                    ))}
                  </SpaceBetween>
                </ColumnLayout>
              </Container>
            )}
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* VPC: subnets, route tables, internet and NAT gateways                   */
/* ---------------------------------------------------------------------- */

const vpcCrumbs = (go: Go, page: string, extra: Array<{ label: string; onClick?: () => void }> = [], target: View = { name: "vpcs" }) => (
  <Crumbs items={[{ label: "VPC", onClick: () => go({ name: "vpcs" }) }, { label: page, onClick: extra.length ? () => go(target) : undefined }, ...extra]} />
);

function SubnetsView({ sim }: { sim: ThreeTierState }) {
  return (
    <ContentLayout>
      <ResourceTable
        title="Subnets"
        items={sim.subnets}
        itemName={(subnet) => subnet.id}
        filterText={(subnet) => `${subnet.name} ${subnet.id} ${subnet.cidr} ${subnet.az}`}
        actions={
          <Button variant="primary" disabled disabledReason="VPC and more already created the subnets for this lab.">
            Create subnet
          </Button>
        }
        columns={[
          { id: "name", header: "Name", isRowHeader: true, cell: (subnet) => subnet.name || dash },
          { id: "id", header: "Subnet ID", cell: (subnet) => subnet.id },
          { id: "state", header: "State", cell: () => <StatusIndicator type="success">Available</StatusIndicator> },
          { id: "vpc", header: "VPC", cell: (subnet) => `${subnet.vpcId} | ${vpcName(findVpc(sim, subnet.vpcId))}` },
          { id: "cidr", header: "IPv4 CIDR", cell: (subnet) => subnet.cidr },
          { id: "az", header: "Availability Zone", cell: (subnet) => subnet.az },
          { id: "rtb", header: "Route table", cell: (subnet) => { const table = routeTableFor(sim, subnet.id); return table ? `${table.id}${table.name ? ` | ${table.name}` : ""}` : dash; } },
          { id: "type", header: "Type (simulated)", cell: (subnet) => (isPublicSubnet(sim, subnet.id) ? "Public: route to an internet gateway" : "Private") },
          { id: "auto", header: "Auto-assign public IPv4 address", cell: (subnet) => (subnet.autoAssignPublicIp ? "Yes" : "No") },
        ]}
        empty={<EmptyState title="No subnets" body="You don't have any subnets." />}
      />
    </ContentLayout>
  );
}

function RouteTablesView({ sim, go }: { sim: ThreeTierState; go: Go }) {
  return (
    <ContentLayout>
      <ResourceTable
        title="Route tables"
        items={sim.routeTables}
        itemName={(table) => table.id}
        filterText={(table) => `${table.name} ${table.id} ${table.vpcId}`}
        actions={
          <Button variant="primary" disabled disabledReason={NOT_IN_LAB}>
            Create route table
          </Button>
        }
        columns={[
          { id: "name", header: "Name", isRowHeader: true, cell: (table) => tableName(table) },
          {
            id: "id",
            header: "Route table ID",
            cell: (table) => (
              <Button variant="inline-link" onClick={() => go({ name: "route-table", id: table.id })}>
                {table.id}
              </Button>
            ),
          },
          { id: "assoc", header: "Explicit subnet associations", cell: (table) => (table.subnetIds.length ? table.subnetIds.map((id) => subnetLabel(findSubnet(sim, id)!)).join(", ") : dash) },
          { id: "main", header: "Main", cell: (table) => (table.main ? "Yes" : "No") },
          { id: "vpc", header: "VPC", cell: (table) => `${table.vpcId} | ${vpcName(findVpc(sim, table.vpcId))}` },
          { id: "default", header: "Default route (0.0.0.0/0)", cell: (table) => { const route = table.routes.find((item) => item.destination === "0.0.0.0/0"); return route ? targetLabel(sim, route.target) : dash; } },
        ]}
        empty={<EmptyState title="No route tables" body="You don't have any route tables." />}
      />
    </ContentLayout>
  );
}

function RouteTableView({ sim, go, id }: { sim: ThreeTierState; go: Go; id: string }) {
  const [tab, setTab] = useState("routes");
  const table = sim.routeTables.find((item) => item.id === id);
  if (!table) {
    return <Alert type="error" header="Route table not found">It may have been deleted with its VPC.</Alert>;
  }
  const label = `${table.id}${table.name ? ` / ${table.name}` : ""}`;
  return (
    <ContentLayout breadcrumbs={vpcCrumbs(go, "Route tables", [{ label: table.id }], { name: "route-tables" })} header={<Header variant="h1">{label}</Header>}>
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Details</Header>}>
          <Details
            columns={4}
            items={[
              { label: "Route table ID", value: table.id },
              { label: "Main", value: table.main ? "Yes" : "No" },
              { label: "Explicit subnet associations", value: table.subnetIds.length ? table.subnetIds.map((subnetId) => subnetLabel(findSubnet(sim, subnetId)!)).join(", ") : dash },
              { label: "VPC", value: `${table.vpcId} | ${vpcName(findVpc(sim, table.vpcId))}` },
            ]}
          />
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          tabs={[
            {
              id: "routes",
              label: "Routes",
              content: (
                <Table
                  items={table.routes}
                  trackBy="destination"
                  ariaLabels={{ tableLabel: "Routes" }}
                  header={
                    <Header variant="h2" counter={`(${table.routes.length})`} actions={<Button onClick={() => go({ name: "edit-routes", id: table.id })}>Edit routes</Button>}>
                      Routes
                    </Header>
                  }
                  columnDefinitions={[
                    { id: "dest", header: "Destination", isRowHeader: true, cell: (route) => route.destination },
                    { id: "target", header: "Target", cell: (route) => targetLabel(sim, route.target) },
                    { id: "status", header: "Status", cell: () => <StatusIndicator type="success">Active</StatusIndicator> },
                    { id: "prop", header: "Propagated", cell: () => "No" },
                  ]}
                />
              ),
            },
            {
              id: "assoc",
              label: "Subnet associations",
              content: (
                <Table
                  items={table.subnetIds.map((subnetId) => findSubnet(sim, subnetId)!).filter(Boolean)}
                  trackBy="id"
                  ariaLabels={{ tableLabel: "Explicit subnet associations" }}
                  header={<Header variant="h2" counter={`(${table.subnetIds.length})`} actions={<Button disabled disabledReason={NOT_IN_LAB}>Edit subnet associations</Button>}>Explicit subnet associations</Header>}
                  columnDefinitions={[
                    { id: "name", header: "Name", isRowHeader: true, cell: (subnet) => subnet.name || dash },
                    { id: "id", header: "Subnet ID", cell: (subnet) => subnet.id },
                    { id: "cidr", header: "IPv4 CIDR", cell: (subnet) => subnet.cidr },
                  ]}
                  empty={<Box textAlign="center">{table.main ? "Subnets without an explicit association use this main route table." : "No explicit associations."}</Box>}
                />
              ),
            },
            { id: "propagation", label: "Route propagation", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "tags", label: "Tags", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function EditRoutesView({ sim, go, run, id }: { sim: ThreeTierState; go: Go; run: Run; id: string }) {
  const table = sim.routeTables.find((item) => item.id === id);
  const [rows, setRows] = useState(() => (table?.routes ?? []).filter((route) => route.target !== "local").map((route, index) => ({ key: index, ...route })));
  const [nextKey, setNextKey] = useState(100);
  const [error, setError] = useState<string | null>(null);
  if (!table) {
    return <Alert type="error" header="Route table not found">It may have been deleted with its VPC.</Alert>;
  }
  const vpc = findVpc(sim, table.vpcId)!;
  const targets: Option[] = [
    ...sim.internetGateways.filter((igw) => igw.vpcId === vpc.id).map((igw) => ({ value: igw.id, label: targetLabel(sim, igw.id), description: "Internet Gateway" })),
    ...sim.natGateways.filter((nat) => nat.vpcId === vpc.id).map((nat) => ({ value: nat.id, label: targetLabel(sim, nat.id), description: `NAT Gateway · ${nat.state}` })),
    ...sim.endpoints.filter((endpoint) => endpoint.vpcId === vpc.id).map((endpoint) => ({ value: endpoint.id, label: endpoint.id, description: "Gateway Load Balancer Endpoint / VPC endpoint" })),
  ];
  const back = () => go({ name: "route-table", id: table.id });
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(run(setRoutes(sim, table!.id, rows.map(({ destination, target }) => ({ destination, target }))), `Updated routes for ${table!.id} / ${table!.name || dash} successfully.`, { name: "route-table", id: table!.id }));
  }
  return (
    <ContentLayout breadcrumbs={vpcCrumbs(go, "Route tables", [{ label: table.id, onClick: back }, { label: "Edit routes" }], { name: "route-tables" })} header={<Header variant="h1">Edit routes</Header>}>
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={back} submitLabel="Save changes" />}>
          <Container>
            <SpaceBetween size="m">
              <ColumnLayout columns={3}>
                <FormField label="Destination">
                  <Input value={vpc.cidr} disabled ariaLabel="Destination, local route" />
                </FormField>
                <FormField label="Target">
                  <Input value="local" disabled ariaLabel="Target, local route" />
                </FormField>
                <FormField label="Status">
                  <StatusIndicator type="success">Active</StatusIndicator>
                </FormField>
              </ColumnLayout>
              <AttributeEditor
                items={rows}
                addButtonText="Add route"
                removeButtonText="Remove"
                empty="No other routes."
                onAddButtonClick={() => {
                  setRows((current) => [...current, { key: nextKey, destination: "", target: "" }]);
                  setNextKey((value) => value + 1);
                }}
                onRemoveButtonClick={({ detail }) => setRows((current) => current.filter((_, index) => index !== detail.itemIndex))}
                definition={[
                  {
                    label: "Destination",
                    control: (row, index) => (
                      <Input
                        ariaLabel={`Destination, route ${index + 1}`}
                        value={row.destination}
                        placeholder="0.0.0.0/0"
                        onChange={({ detail }) => setRows((current) => current.map((item) => (item.key === row.key ? { ...item, destination: detail.value } : item)))}
                      />
                    ),
                  },
                  {
                    label: "Target",
                    control: (row, index) => (
                      <ValueSelect
                        ariaLabel={`Target, route ${index + 1}`}
                        value={row.target}
                        options={targets}
                        placeholder="Choose a target"
                        onChange={(value) => setRows((current) => current.map((item) => (item.key === row.key ? { ...item, target: value } : item)))}
                      />
                    ),
                  },
                ]}
              />
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function InternetGatewaysView({ sim }: { sim: ThreeTierState }) {
  return (
    <ContentLayout>
      <ResourceTable
        title="Internet gateways"
        items={sim.internetGateways}
        itemName={(igw) => igw.id}
        filterText={(igw) => `${igw.name} ${igw.id}`}
        actions={<Button variant="primary" disabled disabledReason={NOT_IN_LAB}>Create internet gateway</Button>}
        columns={[
          { id: "name", header: "Name", isRowHeader: true, cell: (igw) => igw.name || dash },
          { id: "id", header: "Internet gateway ID", cell: (igw) => igw.id },
          { id: "state", header: "State", cell: () => <StatusIndicator type="success">Attached</StatusIndicator> },
          { id: "vpc", header: "VPC ID", cell: (igw) => `${igw.vpcId} | ${vpcName(findVpc(sim, igw.vpcId))}` },
        ]}
        empty={<EmptyState title="No internet gateways" body="You don't have any internet gateways." />}
      />
    </ContentLayout>
  );
}

function NatGatewaysView({ sim, go, onRefresh }: { sim: ThreeTierState; go: Go; onRefresh: () => void }) {
  return (
    <ContentLayout>
      <ResourceTable
        title="NAT gateways"
        items={sim.natGateways}
        itemName={(nat) => nat.id}
        filterText={(nat) => `${nat.name} ${nat.id}`}
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <Button iconName="refresh" ariaLabel="Refresh NAT gateways" onClick={onRefresh} />
            <Button variant="primary" onClick={() => go({ name: "create-nat" })}>
              Create NAT gateway
            </Button>
          </SpaceBetween>
        }
        columns={[
          { id: "name", header: "Name", isRowHeader: true, cell: (nat) => nat.name || dash },
          { id: "id", header: "NAT gateway ID", cell: (nat) => nat.id },
          { id: "type", header: "Connectivity type", cell: (nat) => (nat.connectivity === "public" ? "Public" : "Private") },
          { id: "state", header: "State", cell: (nat) => <StatusIndicator type={nat.state === "Available" ? "success" : "pending"}>{nat.state}</StatusIndicator> },
          { id: "public", header: "Primary public IPv4 address", cell: (nat) => nat.publicIp ?? dash },
          { id: "private", header: "Primary private IPv4 address", cell: (nat) => nat.privateIp },
          { id: "subnet", header: "Subnet", cell: (nat) => subnetLabel(findSubnet(sim, nat.subnetId)!) },
          { id: "vpc", header: "VPC", cell: (nat) => vpcName(findVpc(sim, nat.vpcId)) },
        ]}
        empty={
          <EmptyState
            title="No NAT gateways"
            body="Private subnets need a NAT gateway in a public subnet to reach the internet."
            action={<Button onClick={() => go({ name: "create-nat" })}>Create NAT gateway</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

function CreateNatView({ sim, go, run, setSim }: { sim: ThreeTierState; go: Go; run: Run; setSim: (state: ThreeTierState) => void }) {
  const [name, setName] = useState("");
  const [subnetId, setSubnetId] = useState("");
  const [connectivity, setConnectivity] = useState<"public" | "private">("public");
  const [allocationId, setAllocationId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const back = () => go({ name: "nat-gateways" });
  function submit(event: FormEvent) {
    event.preventDefault();
    const result = createNatGateway(sim, { name, subnetId, connectivity, allocationId });
    const created = result.ok ? result.state.natGateways[result.state.natGateways.length - 1] : null;
    setError(run(result, `NAT gateway ${created?.id ?? ""} | ${name || dash} was created successfully. It's Pending: choose Refresh, then add a 0.0.0.0/0 route to it in each private route table.`, { name: "nat-gateways" }));
  }
  return (
    <ContentLayout breadcrumbs={vpcCrumbs(go, "NAT gateways", [{ label: "Create NAT gateway" }], { name: "nat-gateways" })} header={<Header variant="h1" description="A highly available, managed Network Address Translation (NAT) service that instances in private subnets can use to connect to services in other VPCs, on-premises networks, or the internet.">Create NAT gateway</Header>}>
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={back} submitLabel="Create NAT gateway" />}>
          <Container header={<Header variant="h2">NAT gateway settings</Header>}>
            <SpaceBetween size="l">
              <FormField label="Name - optional">
                <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="my-nat-gateway-01" />
              </FormField>
              <FormField label="Subnet" description="Select a subnet in which to create the NAT gateway. A public NAT gateway must be in a public subnet.">
                <ValueSelect value={subnetId} onChange={setSubnetId} options={sim.subnets.map((subnet) => subnetOption(sim, subnet))} placeholder="Select a subnet" />
              </FormField>
              <FormField label="Connectivity type">
                <RadioGroup
                  value={connectivity}
                  onChange={({ detail }) => setConnectivity(detail.value as "public" | "private")}
                  items={[
                    { value: "public", label: "Public" },
                    { value: "private", label: "Private" },
                  ]}
                />
              </FormField>
              {connectivity === "public" && (
                <FormField label="Elastic IP allocation ID" description="Assign an Elastic IP address to the NAT gateway.">
                  <SpaceBetween direction="horizontal" size="xs">
                    <ValueSelect value={allocationId} onChange={setAllocationId} options={sim.elasticIps.map((id) => ({ value: id, label: id }))} placeholder="Choose an Elastic IP" ariaLabel="Elastic IP allocation ID" />
                    <Button
                      formAction="none"
                      onClick={() => {
                        const allocated = allocateElasticIp(sim);
                        setSim(allocated.state);
                        setAllocationId(allocated.allocationId);
                      }}
                    >
                      Allocate Elastic IP
                    </Button>
                  </SpaceBetween>
                </FormField>
              )}
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* VPC: security groups                                                    */
/* ---------------------------------------------------------------------- */

type SourceType = "custom" | "anywhere" | "myip";
interface RuleRow {
  key: number;
  id?: string;
  type: RuleType;
  portRange: string;
  sourceType: SourceType;
  source: string;
  description: string;
}

const SOURCE_TYPES: Option[] = [
  { value: "custom", label: "Custom" },
  { value: "anywhere", label: "Anywhere-IPv4" },
  { value: "myip", label: "My IP" },
];

function rowsFrom(group: SecurityGroup | undefined): RuleRow[] {
  return (group?.inbound ?? []).map((rule, index) => {
    const source = rule.source.kind === "sg" ? rule.source.groupId : rule.source.cidr;
    const sourceType: SourceType = source === "0.0.0.0/0" ? "anywhere" : source === MY_IP ? "myip" : "custom";
    return { key: index, id: rule.id, type: rule.type, portRange: rulePortLabel(rule), sourceType, source, description: rule.description };
  });
}

const toRuleInputs = (rows: RuleRow[]): RuleInput[] => rows.map(({ id, type, portRange, source, description }) => ({ id, type, portRange, source, description }));

/** The inbound rules editor: Type, Protocol, Port range, Source type, Source (CIDR or security group), Description. */
function RulesEditor({ sim, vpcId, rows, setRows }: { sim: ThreeTierState; vpcId: string; rows: RuleRow[]; setRows: (update: (rows: RuleRow[]) => RuleRow[]) => void }) {
  const [nextKey, setNextKey] = useState(1000);
  const update = (key: number, patch: Partial<RuleRow>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const sgSuggestions = groupsIn(sim, vpcId).map((group) => ({ value: group.id, label: group.id, description: group.name, tags: [group.name] }));
  return (
    <AttributeEditor
      items={rows}
      addButtonText="Add rule"
      removeButtonText="Delete"
      removeButtonAriaLabel={(row) => `Delete rule ${rows.indexOf(row) + 1}`}
      empty="This security group has no inbound rules."
      onAddButtonClick={() => {
        setRows((current) => [...current, { key: nextKey, type: "custom-tcp", portRange: "0", sourceType: "custom", source: "", description: "" }]);
        setNextKey((value) => value + 1);
      }}
      onRemoveButtonClick={({ detail }) => setRows((current) => current.filter((_, index) => index !== detail.itemIndex))}
      definition={[
        {
          label: "Type",
          control: (row, index) => (
            <ValueSelect
              ariaLabel={`Type, rule ${index + 1}`}
              value={row.type}
              onChange={(value) => update(row.key, { type: value as RuleType, portRange: RULE_TYPES[value as RuleType].port ?? "" })}
              options={(Object.keys(RULE_TYPES) as RuleType[]).map((type) => ({ value: type, label: RULE_TYPES[type].label }))}
            />
          ),
        },
        { label: "Protocol", control: (row, index) => <Input ariaLabel={`Protocol, rule ${index + 1}`} value={RULE_TYPES[row.type].protocol} disabled /> },
        {
          label: "Port range",
          control: (row, index) => {
            const fixed = RULE_TYPES[row.type].port;
            return <Input ariaLabel={`Port range, rule ${index + 1}`} value={fixed ?? row.portRange} disabled={fixed !== null} onChange={({ detail }) => update(row.key, { portRange: detail.value })} />;
          },
        },
        {
          label: "Source type",
          control: (row, index) => (
            <ValueSelect
              ariaLabel={`Source type, rule ${index + 1}`}
              value={row.sourceType}
              options={SOURCE_TYPES}
              onChange={(value) => update(row.key, { sourceType: value as SourceType, source: value === "anywhere" ? "0.0.0.0/0" : value === "myip" ? MY_IP : "" })}
            />
          ),
        },
        {
          label: "Source",
          control: (row, index) => (
            <Autosuggest
              ariaLabel={`Source, rule ${index + 1}`}
              value={row.source}
              onChange={({ detail }) => update(row.key, { source: detail.value, sourceType: detail.value === "0.0.0.0/0" ? "anywhere" : detail.value === MY_IP ? "myip" : "custom" })}
              options={row.sourceType === "custom" ? sgSuggestions : []}
              enteredTextLabel={(value) => `Use: "${value}"`}
              placeholder="CIDR block or security group"
              filteringType="auto"
              empty="No matching security groups"
              disabled={row.sourceType !== "custom"}
            />
          ),
        },
        {
          label: "Description - optional",
          control: (row, index) => <Input ariaLabel={`Description, rule ${index + 1}`} value={row.description} onChange={({ detail }) => update(row.key, { description: detail.value })} />,
        },
      ]}
    />
  );
}

function SecurityGroupsView({ sim, go, run }: { sim: ThreeTierState; go: Go; run: Run }) {
  const [selected, setSelected] = useState<SecurityGroup[]>([]);
  const [error, setError] = useState<string | null>(null);
  const current = selected[0] ? findGroup(sim, selected[0].id) : undefined;
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "VPC" }, { label: "Security groups" }]} />}>
      <SpaceBetween size="m">
        {error && <Alert type="error" dismissible onDismiss={() => setError(null)}>{error}</Alert>}
        <ResourceTable
          title="Security Groups"
          items={sim.securityGroups}
          itemName={(group) => group.id}
          filterText={(group) => `${group.name} ${group.id} ${group.description} ${group.vpcId}`}
          selected={current ? [current] : []}
          onSelect={setSelected}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <ButtonDropdown
                disabled={!current}
                items={[
                  { id: "inbound", text: "Edit inbound rules" },
                  { id: "delete", text: "Delete security groups" },
                ]}
                onItemClick={({ detail }) => {
                  if (!current) return;
                  if (detail.id === "inbound") go({ name: "edit-inbound", id: current.id });
                  if (detail.id === "delete") setError(run(deleteSecurityGroup(sim, current.id), `Deleted security group ${current.name}.`));
                }}
              >
                Actions
              </ButtonDropdown>
              <Button variant="primary" onClick={() => go({ name: "create-sg" })}>
                Create security group
              </Button>
            </SpaceBetween>
          }
          columns={[
            {
              id: "name",
              header: "Security group name",
              isRowHeader: true,
              cell: (group) => (
                <Button variant="inline-link" onClick={() => go({ name: "sg", id: group.id })}>
                  {group.name}
                </Button>
              ),
            },
            { id: "id", header: "Security group ID", cell: (group) => group.id },
            { id: "vpc", header: "VPC ID", cell: (group) => `${group.vpcId} | ${vpcName(findVpc(sim, group.vpcId))}` },
            { id: "description", header: "Description", cell: (group) => group.description },
            { id: "inbound", header: "Inbound rules count", cell: (group) => `${group.inbound.length} Permission ${group.inbound.length === 1 ? "entry" : "entries"}` },
          ]}
          empty={<EmptyState title="No security groups" body="You don't have any security groups." />}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function CreateSecurityGroupView({ sim, go, run }: { sim: ThreeTierState; go: Go; run: Run }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [vpcId, setVpcId] = useState(sim.vpcs[0].id);
  const [rows, setRows] = useState<RuleRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const back = () => go({ name: "security-groups" });
  function submit(event: FormEvent) {
    event.preventDefault();
    const result = createSecurityGroup(sim, { name, description, vpcId, inbound: toRuleInputs(rows) });
    const created = result.ok ? result.state.securityGroups[result.state.securityGroups.length - 1] : null;
    setError(run(result, `Security group (${created?.id} | ${name.trim()}) was created successfully.`, created ? { name: "sg", id: created.id } : undefined));
  }
  return (
    <ContentLayout
      breadcrumbs={vpcCrumbs(go, "Security groups", [{ label: "Create security group" }], { name: "security-groups" })}
      header={<Header variant="h1" info={info} description="A security group acts as a virtual firewall for your instance to control inbound and outbound traffic.">Create security group</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={back} submitLabel="Create security group" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Basic details</Header>}>
              <SpaceBetween size="l">
                <FormField label="Security group name" info={info} constraintText="Name cannot be edited after creation.">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="MyWebServerGroup" />
                </FormField>
                <FormField label="Description" info={info}>
                  <Input value={description} onChange={({ detail }) => setDescription(detail.value)} placeholder="Allows SSH access to developers" />
                </FormField>
                <FormField label="VPC" info={info}>
                  <ValueSelect
                    value={vpcId}
                    onChange={(value) => {
                      setVpcId(value);
                      setRows((current) => current.map((row) => (row.sourceType === "custom" ? { ...row, source: "" } : row)));
                    }}
                    options={vpcOptions(sim)}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" info={info}>Inbound rules</Header>}>
              <RulesEditor sim={sim} vpcId={vpcId} rows={rows} setRows={setRows} />
            </Container>
            <Container header={<Header variant="h2" info={info}>Outbound rules</Header>}>
              <Box variant="p">All traffic · All · All · 0.0.0.0/0. New security groups allow all outbound traffic. You don&apos;t need to change this for the lab.</Box>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function SecurityGroupView({ sim, go, id }: { sim: ThreeTierState; go: Go; id: string }) {
  const [tab, setTab] = useState("inbound");
  const group = findGroup(sim, id);
  if (!group) {
    return <Alert type="error" header="Security group not found">It may have been deleted.</Alert>;
  }
  return (
    <ContentLayout breadcrumbs={vpcCrumbs(go, "Security groups", [{ label: group.id }], { name: "security-groups" })} header={<Header variant="h1">{`${group.id} - ${group.name}`}</Header>}>
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Details</Header>}>
          <Details
            columns={4}
            items={[
              { label: "Security group name", value: group.name },
              { label: "Security group ID", value: group.id },
              { label: "Description", value: group.description },
              { label: "VPC ID", value: `${group.vpcId} | ${vpcName(findVpc(sim, group.vpcId))}` },
              { label: "Inbound rules count", value: `${group.inbound.length} Permission ${group.inbound.length === 1 ? "entry" : "entries"}` },
              { label: "Outbound rules count", value: "1 Permission entry" },
            ]}
          />
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          tabs={[
            {
              id: "inbound",
              label: "Inbound rules",
              content: (
                <Table
                  items={group.inbound}
                  trackBy="id"
                  ariaLabels={{ tableLabel: "Inbound rules" }}
                  header={
                    <Header variant="h2" counter={`(${group.inbound.length})`} actions={<Button onClick={() => go({ name: "edit-inbound", id: group.id })}>Edit inbound rules</Button>}>
                      Inbound rules
                    </Header>
                  }
                  columnDefinitions={[
                    { id: "id", header: "Security group rule ID", isRowHeader: true, cell: (rule) => rule.id },
                    { id: "type", header: "Type", cell: (rule) => RULE_TYPES[rule.type].label },
                    { id: "protocol", header: "Protocol", cell: (rule) => RULE_TYPES[rule.type].protocol },
                    { id: "port", header: "Port range", cell: (rule) => rulePortLabel(rule) },
                    { id: "source", header: "Source", cell: (rule) => ruleSourceLabel(sim, rule.source) },
                    { id: "description", header: "Description", cell: (rule) => rule.description || dash },
                  ]}
                  empty={<EmptyState title="No inbound rules" body="Nothing can connect to resources in this group." action={<Button onClick={() => go({ name: "edit-inbound", id: group.id })}>Edit inbound rules</Button>} />}
                />
              ),
            },
            {
              id: "outbound",
              label: "Outbound rules",
              content: (
                <Table
                  items={[{ id: "all" }]}
                  trackBy="id"
                  ariaLabels={{ tableLabel: "Outbound rules" }}
                  header={<Header variant="h2" counter="(1)" actions={<Button disabled disabledReason={NOT_IN_LAB}>Edit outbound rules</Button>}>Outbound rules</Header>}
                  columnDefinitions={[
                    { id: "type", header: "Type", isRowHeader: true, cell: () => "All traffic" },
                    { id: "protocol", header: "Protocol", cell: () => "All" },
                    { id: "port", header: "Port range", cell: () => "All" },
                    { id: "dest", header: "Destination", cell: () => "0.0.0.0/0" },
                  ]}
                />
              ),
            },
            { id: "sharing", label: "Sharing", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "tags", label: "Tags", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function EditInboundView({ sim, go, run, id }: { sim: ThreeTierState; go: Go; run: Run; id: string }) {
  const group = findGroup(sim, id);
  const [rows, setRows] = useState<RuleRow[]>(() => rowsFrom(group));
  const [error, setError] = useState<string | null>(null);
  if (!group) {
    return <Alert type="error" header="Security group not found">It may have been deleted.</Alert>;
  }
  const back = () => go({ name: "sg", id: group.id });
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(run(setInboundRules(sim, group!.id, toRuleInputs(rows)), `Inbound security group rules successfully modified on security group (${group!.id} | ${group!.name})`, { name: "sg", id: group!.id }));
  }
  return (
    <ContentLayout
      breadcrumbs={vpcCrumbs(go, "Security groups", [{ label: group.id, onClick: back }, { label: "Edit inbound rules" }], { name: "security-groups" })}
      header={<Header variant="h1" info={info} description="Inbound rules control the incoming traffic that's allowed to reach the instance.">Edit inbound rules</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={back} submitLabel="Save rules" />}>
          <Container header={<Header variant="h2">Inbound rules</Header>}>
            <RulesEditor sim={sim} vpcId={group.vpcId} rows={rows} setRows={setRows} />
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* VPC: Reachability Analyzer                                              */
/* ---------------------------------------------------------------------- */

function Reachability({ path }: { path: PathAnalysis }) {
  return path.reachable ? <StatusIndicator type="success">Reachable</StatusIndicator> : <StatusIndicator type="error">Not reachable</StatusIndicator>;
}

const analysisMessage = (path: PathAnalysis) =>
  `Analysis of path ${path.id} succeeded: ${path.sourceLabel} → ${path.destinationLabel} on port ${path.port} is ${path.reachable ? "reachable" : "not reachable"}.`;

function ReachabilityView({ sim, go, run, setSim }: { sim: ThreeTierState; go: Go; run: Run; setSim: (state: ThreeTierState) => void }) {
  const [selected, setSelected] = useState<PathAnalysis[]>([]);
  const [error, setError] = useState<string | null>(null);
  const current = selected[0] ? sim.paths.find((path) => path.id === selected[0].id) : undefined;
  function analyze() {
    if (!current) return;
    const result = reanalyzePath(sim, current.id);
    const updated = result.ok ? result.state.paths.find((path) => path.id === current.id) : undefined;
    setError(run(result, updated ? analysisMessage(updated) : undefined));
  }
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "VPC" }, { label: "Reachability Analyzer" }]} />}
      header={
        <Header variant="h1" info={info} description="Reachability Analyzer checks whether traffic can flow between a source and a destination in your VPC, and explains which component blocks it. It reads your configuration: it doesn't send packets.">
          Reachability Analyzer
        </Header>
      }
    >
      <SpaceBetween size="m">
        {error && <Alert type="error" dismissible onDismiss={() => setError(null)}>{error}</Alert>}
        <ResourceTable
          variant="container"
          title="Paths"
          items={sim.paths}
          itemName={(path) => path.id}
          filterText={(path) => `${path.name} ${path.id} ${path.sourceLabel} ${path.destinationLabel} ${path.port}`}
          selected={current ? [current] : []}
          onSelect={setSelected}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button disabled={!current} onClick={() => { if (current) { setSim(deletePath(sim, current.id)); setSelected([]); } }}>
                Delete
              </Button>
              <Button disabled={!current} disabledReason="Select a path first, or choose Create and analyze path." onClick={analyze}>
                Analyze path
              </Button>
              <Button variant="primary" onClick={() => go({ name: "create-path" })}>
                Create and analyze path
              </Button>
            </SpaceBetween>
          }
          columns={[
            { id: "name", header: "Name", cell: (path) => path.name || dash },
            {
              id: "id",
              header: "Path ID",
              isRowHeader: true,
              cell: (path) => (
                <Button variant="inline-link" onClick={() => go({ name: "path", id: path.id })}>
                  {path.id}
                </Button>
              ),
            },
            { id: "source", header: "Source", cell: (path) => path.sourceLabel },
            { id: "destination", header: "Destination", cell: (path) => path.destinationLabel },
            { id: "port", header: "Destination port", cell: (path) => path.port },
            { id: "protocol", header: "Protocol", cell: () => "TCP" },
            { id: "status", header: "Last analysis status", cell: () => <StatusIndicator type="success">Succeeded</StatusIndicator> },
            { id: "reach", header: "Reachability status", cell: (path) => <Reachability path={path} /> },
          ]}
          empty={
            <EmptyState
              title="No paths"
              body="Create a path from a source to a destination, then analyze it."
              action={<Button onClick={() => go({ name: "create-path" })}>Create and analyze path</Button>}
            />
          }
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function CreatePathView({ sim, go, run }: { sim: ThreeTierState; go: Go; run: Run }) {
  const endpoints = pathEndpoints(sim);
  const [name, setName] = useState("");
  const [sourceType, setSourceType] = useState<EndpointType | "">("");
  const [sourceId, setSourceId] = useState("");
  const [destinationType, setDestinationType] = useState<EndpointType | "">("");
  const [destinationId, setDestinationId] = useState("");
  const [port, setPort] = useState("");
  const [error, setError] = useState<string | null>(null);
  const back = () => go({ name: "reachability" });
  const choices = (type: EndpointType | "") =>
    endpoints.filter((endpoint) => endpoint.type === type).map((endpoint) => ({ value: endpoint.id, label: endpoint.label, description: endpoint.description }));
  function submit(event: FormEvent) {
    event.preventDefault();
    const result = createAndAnalyzePath(sim, { name, sourceId, destinationId, port });
    const created = result.ok ? result.state.paths[result.state.paths.length - 1] : undefined;
    setError(run(result, created ? analysisMessage(created) : undefined, created ? { name: "path", id: created.id } : undefined));
  }
  return (
    <ContentLayout breadcrumbs={vpcCrumbs(go, "Reachability Analyzer", [{ label: "Create and analyze path" }], { name: "reachability" })} header={<Header variant="h1" info={info}>Create and analyze path</Header>}>
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={back} submitLabel="Create and analyze path" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Path configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="Name tag - optional">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="internet-to-alb" />
                </FormField>
                <ColumnLayout columns={2}>
                  <SpaceBetween size="l">
                    <FormField label="Source type">
                      <ValueSelect value={sourceType} onChange={(value) => { setSourceType(value as EndpointType); setSourceId(""); }} options={ENDPOINT_TYPES} placeholder="Choose a source type" />
                    </FormField>
                    <FormField label="Source">
                      <ValueSelect value={sourceId} onChange={setSourceId} options={choices(sourceType)} placeholder="Choose a source" disabled={!sourceType} />
                    </FormField>
                  </SpaceBetween>
                  <SpaceBetween size="l">
                    <FormField label="Destination type">
                      <ValueSelect value={destinationType} onChange={(value) => { setDestinationType(value as EndpointType); setDestinationId(""); }} options={ENDPOINT_TYPES} placeholder="Choose a destination type" />
                    </FormField>
                    <FormField label="Destination">
                      <ValueSelect value={destinationId} onChange={setDestinationId} options={choices(destinationType)} placeholder="Choose a destination" disabled={!destinationType} />
                    </FormField>
                  </SpaceBetween>
                </ColumnLayout>
                <ColumnLayout columns={2}>
                  <FormField label="Destination port" constraintText="For example 80 for HTTP, 8080 for the app, 3306 for MySQL.">
                    <Input value={port} onChange={({ detail }) => setPort(detail.value)} inputMode="numeric" placeholder="80" />
                  </FormField>
                  <FormField label="Protocol">
                    <RadioGroup value="tcp" items={[{ value: "tcp", label: "TCP" }, { value: "udp", label: "UDP", disabled: true }]} />
                  </FormField>
                </ColumnLayout>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function PathView({ sim, go, run, id }: { sim: ThreeTierState; go: Go; run: Run; id: string }) {
  const [error, setError] = useState<string | null>(null);
  const path = sim.paths.find((item) => item.id === id);
  if (!path) {
    return <Alert type="error" header="Path not found">It may have been deleted.</Alert>;
  }
  function analyze() {
    const result = reanalyzePath(sim, path!.id);
    const updated = result.ok ? result.state.paths.find((item) => item.id === path!.id) : undefined;
    setError(run(result, updated ? analysisMessage(updated) : undefined));
  }
  return (
    <ContentLayout
      breadcrumbs={vpcCrumbs(go, "Reachability Analyzer", [{ label: path.id }], { name: "reachability" })}
      header={<Header variant="h1" actions={<Button onClick={analyze}>Analyze path</Button>}>{path.name || path.id}</Header>}
    >
      <SpaceBetween size="l">
        {error && <Alert type="error">{error}</Alert>}
        <Container header={<Header variant="h2">Path details</Header>}>
          <Details
            columns={4}
            items={[
              { label: "Path ID", value: path.id },
              { label: "Source", value: path.sourceLabel },
              { label: "Destination", value: path.destinationLabel },
              { label: "Destination port", value: `TCP ${path.port}` },
              { label: "Last analysis status", value: <StatusIndicator type="success">Succeeded</StatusIndicator> },
              { label: "Reachability status", value: <Reachability path={path} /> },
              { label: "Analyses run", value: path.analysisCount },
            ]}
          />
        </Container>
        <Container header={<Header variant="h2" description="The components the traffic passes through, in order.">Analysis</Header>}>
          <SpaceBetween size="m">
            {path.explanation && (
              <Alert type="error" header="Explanations">
                {path.explanation}
              </Alert>
            )}
            <ol>
              {path.hops.map((hop, index) => (
                <li key={`${index}-${hop}`}>
                  <Box variant="span">{hop}</Box>
                </li>
              ))}
            </ol>
            {path.reachable && <StatusIndicator type="success">Traffic can reach {path.destinationLabel} on port {path.port}.</StatusIndicator>}
          </SpaceBetween>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* EC2: instances                                                          */
/* ---------------------------------------------------------------------- */

const ec2Crumbs = (go: Go, page: string, target: View, extra: Array<{ label: string; onClick?: () => void }> = []) => (
  <Crumbs items={[{ label: "EC2", onClick: () => go({ name: "instances" }) }, { label: page, onClick: extra.length ? () => go(target) : undefined }, ...extra]} />
);

function InstancesView({ sim, go, onTerminate }: { sim: ThreeTierState; go: Go; onTerminate: (id: string) => void }) {
  const [selected, setSelected] = useState<Instance[]>([]);
  const current = selected[0] ? sim.instances.find((instance) => instance.id === selected[0].id) : undefined;
  return (
    <ContentLayout>
      <ResourceTable
        title="Instances"
        items={sim.instances}
        itemName={(instance) => instance.name || instance.id}
        filterText={(instance) => `${instance.name} ${instance.id} ${instance.privateIp}`}
        selected={current ? [current] : []}
        onSelect={setSelected}
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <ButtonDropdown
              disabled={!current}
              items={[
                { id: "stop", text: "Stop instance", disabled: true, disabledReason: NOT_IN_LAB },
                { id: "reboot", text: "Reboot instance", disabled: true, disabledReason: "User data only runs at first boot. Terminate and launch again instead." },
                { id: "terminate", text: "Terminate (delete) instance" },
              ]}
              onItemClick={({ detail }) => detail.id === "terminate" && current && onTerminate(current.id)}
            >
              Instance state
            </ButtonDropdown>
            <Button variant="primary" onClick={() => go({ name: "launch" })}>
              Launch instances
            </Button>
          </SpaceBetween>
        }
        columns={[
          { id: "name", header: "Name", isRowHeader: true, cell: (instance) => instance.name || dash },
          { id: "id", header: "Instance ID", cell: (instance) => instance.id },
          { id: "state", header: "Instance state", cell: () => <StatusIndicator type="success">Running</StatusIndicator> },
          { id: "type", header: "Instance type", cell: (instance) => instance.instanceType },
          { id: "app", header: "App (simulated)", cell: (instance) => (instance.appInstalled ? <StatusIndicator type="success">Listening on 8080</StatusIndicator> : <StatusIndicator type="error">Install failed</StatusIndicator>) },
          { id: "az", header: "Availability Zone", cell: (instance) => instance.az },
          { id: "public", header: "Public IPv4 address", cell: (instance) => instance.publicIp ?? dash },
          { id: "private", header: "Private IPv4 addresses", cell: (instance) => instance.privateIp },
          { id: "subnet", header: "Subnet", cell: (instance) => subnetLabel(findSubnet(sim, instance.subnetId)!) },
          { id: "sg", header: "Security group name", cell: (instance) => groupNames(sim, instance.securityGroupIds) },
        ]}
        empty={<EmptyState title="No instances" body="You don't have any instances in this Region." action={<Button onClick={() => go({ name: "launch" })}>Launch instances</Button>} />}
      />
    </ContentLayout>
  );
}

const INSTANCE_TYPES: Option[] = [
  { value: "t3.micro", label: "t3.micro", description: "2 vCPU · 1 GiB Memory · Free tier eligible" },
  { value: "t3.small", label: "t3.small", description: "2 vCPU · 2 GiB Memory" },
  { value: "t3.medium", label: "t3.medium", description: "2 vCPU · 4 GiB Memory" },
];

function LaunchView({ sim, go, run }: { sim: ThreeTierState; go: Go; run: Run }) {
  const [name, setName] = useState("");
  const [instanceType, setInstanceType] = useState("t3.micro");
  const [vpcId, setVpcId] = useState(sim.vpcs[0].id);
  const [subnetId, setSubnetId] = useState("");
  const [publicIp, setPublicIp] = useState(findVpc(sim, sim.vpcs[0].id)?.isDefault ? "enable" : "disable");
  const [firewall, setFirewall] = useState<"create" | "existing">("create");
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [userData, setUserData] = useState(DEFAULT_USER_DATA);
  const [error, setError] = useState<string | null>(null);
  const back = () => go({ name: "instances" });
  const subnet = findSubnet(sim, subnetId);
  function submit(event: FormEvent) {
    event.preventDefault();
    const result = launchInstance(sim, { name, instanceType, vpcId, subnetId, autoAssignPublicIp: publicIp === "enable", firewall, securityGroupIds: groupIds, userData });
    const created = result.ok ? result.state.instances[result.state.instances.length - 1] : undefined;
    setError(run(result, `Successfully initiated launch of instance (${created?.id}${name.trim() ? ` · ${name.trim()}` : ""}).`, { name: "instances" }));
  }
  return (
    <ContentLayout
      breadcrumbs={ec2Crumbs(go, "Instances", { name: "instances" }, [{ label: "Launch an instance" }])}
      header={<Header variant="h1" info={info} description="Amazon EC2 allows you to create virtual machines, or instances, that run on the AWS Cloud.">Launch an instance</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={back} submitLabel="Launch instance" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2" info={info}>Name and tags</Header>}>
              <FormField label="Name">
                <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="e.g. My Web Server" />
              </FormField>
            </Container>
            <Container header={<Header variant="h2" info={info}>Application and OS Images (Amazon Machine Image)</Header>}>
              <SpaceBetween size="xs">
                <Box variant="strong">Amazon Linux 2023 AMI</Box>
                <Box color="text-body-secondary">ami-0c2b8ca1dad447f8a (64-bit (x86)) · Free tier eligible</Box>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" info={info}>Instance type</Header>}>
              <FormField label="Instance type">
                <ValueSelect value={instanceType} onChange={setInstanceType} options={INSTANCE_TYPES} />
              </FormField>
            </Container>
            <Container header={<Header variant="h2" info={info}>Key pair (login)</Header>}>
              <FormField label="Key pair name - required" description="The app servers are private. You don't need a key pair for this lab.">
                <Select onChange={noop} selectedOption={{ value: "none", label: "Proceed without a key pair (Not recommended)" }} options={[{ value: "none", label: "Proceed without a key pair (Not recommended)" }]} />
              </FormField>
            </Container>
            <Container header={<Header variant="h2" info={info}>Network settings</Header>}>
              <SpaceBetween size="l">
                <FormField label="VPC - required">
                  <ValueSelect
                    value={vpcId}
                    onChange={(value) => {
                      setVpcId(value);
                      setSubnetId("");
                      setGroupIds([]);
                      setPublicIp(findVpc(sim, value)?.isDefault ? "enable" : "disable");
                    }}
                    options={vpcOptions(sim)}
                  />
                </FormField>
                <FormField label="Subnet" info={info}>
                  <ValueSelect
                    value={subnetId}
                    onChange={(value) => {
                      setSubnetId(value);
                      setPublicIp(findSubnet(sim, value)?.autoAssignPublicIp ? "enable" : "disable");
                    }}
                    options={subnetsIn(sim, vpcId).map((item) => subnetOption(sim, item))}
                    placeholder="Select a subnet"
                  />
                </FormField>
                {subnet && <Box color="text-body-secondary">{isPublicSubnet(sim, subnet.id) ? "This subnet is public: its route table sends 0.0.0.0/0 to an internet gateway." : "This subnet is private: it has no route from the internet."}</Box>}
                <FormField label="Auto-assign public IP" info={info}>
                  <ValueSelect
                    value={publicIp}
                    onChange={setPublicIp}
                    options={[
                      { value: "enable", label: "Enable" },
                      { value: "disable", label: "Disable" },
                    ]}
                  />
                </FormField>
                <FormField label="Firewall (security groups)" info={info} description="A security group is a set of firewall rules that control the traffic for your instance.">
                  <Tiles
                    value={firewall}
                    onChange={({ detail }) => setFirewall(detail.value as "create" | "existing")}
                    items={[
                      { value: "create", label: "Create security group" },
                      { value: "existing", label: "Select existing security group" },
                    ]}
                  />
                </FormField>
                {firewall === "create" ? (
                  <Alert type="info">We&apos;ll create a new security group called launch-wizard-{sim.securityGroups.filter((group) => group.name.startsWith("launch-wizard-")).length + 1} with this rule: Allow SSH traffic from Anywhere (0.0.0.0/0).</Alert>
                ) : (
                  <FormField label="Common security groups" info={info}>
                    <MultiValueSelect values={groupIds} onChange={setGroupIds} options={groupOptions(sim, vpcId)} placeholder="Select security groups" />
                  </FormField>
                )}
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" info={info}>Configure storage</Header>}>
              <Box>1x 8 GiB gp3 Root volume (Not encrypted)</Box>
            </Container>
            <ExpandableSection variant="container" headerText="Advanced details">
              <FormField label="User data - optional" description="The script runs once, at first boot. It downloads the app, so the subnet needs a route to the internet (simulated).">
                <Textarea value={userData} onChange={({ detail }) => setUserData(detail.value)} rows={5} />
              </FormField>
            </ExpandableSection>
            <Container header={<Header variant="h2">Summary</Header>}>
              <Details
                columns={4}
                items={[
                  { label: "Number of instances", value: "1" },
                  { label: "Software Image (AMI)", value: "Amazon Linux 2023 AMI" },
                  { label: "Virtual server type (instance type)", value: instanceType },
                  { label: "Firewall (security group)", value: firewall === "create" ? "New security group" : groupNames(sim, groupIds) || dash },
                ]}
              />
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* EC2: load balancers                                                     */
/* ---------------------------------------------------------------------- */

const lbZones = (sim: ThreeTierState, lb: LoadBalancer) => lb.subnetIds.map((id) => findSubnet(sim, id)?.az).join(", ");

function LoadBalancersView({ sim, go, run, onRefresh, onCreate }: { sim: ThreeTierState; go: Go; run: Run; onRefresh: () => void; onCreate: () => void }) {
  const [selected, setSelected] = useState<LoadBalancer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const current = selected[0] ? findLoadBalancer(sim, selected[0].name) : undefined;
  return (
    <ContentLayout>
      <SpaceBetween size="m">
        {error && <Alert type="error" dismissible onDismiss={() => setError(null)}>{error}</Alert>}
        <ResourceTable
          title="Load balancers"
          description="Elastic Load Balancing scales your load balancer capacity automatically in response to changes in incoming traffic."
          items={sim.loadBalancers}
          itemName={(lb) => lb.name}
          filterText={(lb) => `${lb.name} ${lb.dnsName}`}
          selected={current ? [current] : []}
          onSelect={setSelected}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh load balancers" onClick={onRefresh} />
              <ButtonDropdown
                disabled={!current}
                items={[{ id: "delete", text: "Delete load balancer" }]}
                onItemClick={({ detail }) => {
                  if (detail.id === "delete" && current) {
                    setError(run(deleteLoadBalancer(sim, current.name), `Successfully deleted load balancer: ${current.name}`));
                    setSelected([]);
                  }
                }}
              >
                Actions
              </ButtonDropdown>
              <Button variant="primary" onClick={onCreate}>
                Create load balancer
              </Button>
            </SpaceBetween>
          }
          columns={[
            {
              id: "name",
              header: "Name",
              isRowHeader: true,
              cell: (lb) => (
                <Button variant="inline-link" onClick={() => go({ name: "lb", lb: lb.name })}>
                  {lb.name}
                </Button>
              ),
            },
            { id: "dns", header: "DNS name", cell: (lb) => lb.dnsName },
            { id: "state", header: "State", cell: (lb) => <StatusIndicator type={lb.state === "Active" ? "success" : "pending"}>{lb.state}</StatusIndicator> },
            { id: "vpc", header: "VPC ID", cell: (lb) => lb.vpcId },
            { id: "azs", header: "Availability Zones", cell: (lb) => lbZones(sim, lb) },
            { id: "type", header: "Type", cell: () => "application" },
            { id: "scheme", header: "Scheme", cell: (lb) => lb.scheme },
          ]}
          empty={<EmptyState title="No load balancers" body="You don't have any load balancers in this Region." action={<Button onClick={onCreate}>Create load balancer</Button>} />}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function LoadBalancerTypesView({ go }: { go: Go }) {
  const card = (title: string, body: string, enabled: boolean) => (
    <Container header={<Header variant="h2">{title}</Header>} footer={<Button variant="primary" ariaLabel={`Create ${title}`} disabled={!enabled} disabledReason={NOT_IN_LAB} onClick={() => go({ name: "create-alb" })}>Create</Button>}>
      <Box variant="p">{body}</Box>
    </Container>
  );
  return (
    <ContentLayout breadcrumbs={ec2Crumbs(go, "Load balancers", { name: "load-balancers" }, [{ label: "Compare and select load balancer type" }])} header={<Header variant="h1" info={info}>Compare and select load balancer type</Header>}>
      <ColumnLayout columns={3}>
        {card("Application Load Balancer", "Choose an Application Load Balancer when you need a flexible feature set for your applications with HTTP and HTTPS traffic. It operates at the request level.", true)}
        {card("Network Load Balancer", "Choose a Network Load Balancer when you need ultra-high performance and static IP addresses. It operates at the connection level.", false)}
        {card("Gateway Load Balancer", "Choose a Gateway Load Balancer when you need to deploy and manage a fleet of third-party virtual appliances.", false)}
      </ColumnLayout>
    </ContentLayout>
  );
}

function CreateAlbView({ sim, go, run, draft, setDraft }: { sim: ThreeTierState; go: Go; run: Run; draft: AlbDraft; setDraft: (draft: AlbDraft) => void }) {
  const [error, setError] = useState<string | null>(null);
  const patch = (next: Partial<AlbDraft>) => setDraft({ ...draft, ...next });
  const subnets = subnetsIn(sim, draft.vpcId);
  const zones = AZS.filter((az) => subnets.some((subnet) => subnet.az === az));
  const targetGroups = sim.targetGroups.filter((group) => group.vpcId === draft.vpcId);
  const back = () => go({ name: "load-balancers" });
  function submit(event: FormEvent) {
    event.preventDefault();
    const subnetIds = draft.zones.map((az) => draft.subnetByZone[az] ?? "").filter(Boolean);
    if (draft.zones.some((az) => !draft.subnetByZone[az])) {
      setError("Choose a subnet for each Availability Zone you selected.");
      return;
    }
    const result = createLoadBalancer(sim, {
      name: draft.name,
      scheme: draft.scheme,
      vpcId: draft.vpcId,
      subnetIds,
      securityGroupIds: draft.securityGroupIds,
      listeners: [{ protocol: "HTTP", port: draft.listenerPort, targetGroupArn: draft.targetGroupArn }],
    });
    setError(run(result, `Successfully created load balancer: ${draft.name.trim()}. It's Provisioning: choose Refresh to see it become Active.`, { name: "load-balancers" }));
  }
  return (
    <ContentLayout
      breadcrumbs={ec2Crumbs(go, "Load balancers", { name: "load-balancers" }, [{ label: "Create Application Load Balancer" }])}
      header={<Header variant="h1" info={info} description="The Application Load Balancer distributes incoming HTTP and HTTPS traffic across multiple targets such as EC2 instances, based on request attributes.">Create Application Load Balancer</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={back} submitLabel="Create load balancer" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Basic configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="Load balancer name" constraintText="A maximum of 32 alphanumeric characters including hyphens are allowed, but the name must not begin or end with a hyphen.">
                  <Input value={draft.name} onChange={({ detail }) => patch({ name: detail.value })} placeholder="booking-alb" />
                </FormField>
                <FormField label="Scheme" info={info} constraintText="Scheme can't be changed after the load balancer is created.">
                  <RadioGroup
                    value={draft.scheme}
                    onChange={({ detail }) => patch({ scheme: detail.value as AlbDraft["scheme"] })}
                    items={[
                      { value: "internet-facing", label: "Internet-facing", description: "Serves internet-facing traffic. Has public IP addresses. Requires a public subnet." },
                      { value: "internal", label: "Internal", description: "Serves internal traffic. Has private IP addresses only." },
                    ]}
                  />
                </FormField>
                <FormField label="Load balancer IP address type" info={info}>
                  <RadioGroup value="ipv4" items={[{ value: "ipv4", label: "IPv4" }, { value: "dualstack", label: "Dualstack", disabled: true }]} />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" description="The load balancer routes traffic to targets in the selected subnets.">Network mapping</Header>}>
              <SpaceBetween size="l">
                <FormField label="VPC" info={info}>
                  <ValueSelect
                    value={draft.vpcId}
                    onChange={(value) => setDraft(newAlbDraftFor(sim, draft, value))}
                    options={vpcOptions(sim)}
                  />
                </FormField>
                <FormField label="Availability Zones and subnets" info={info} description="Select at least two Availability Zones and one subnet per zone.">
                  <SpaceBetween size="s">
                    {zones.map((az) => {
                      const checked = draft.zones.includes(az);
                      const options = subnets.filter((subnet) => subnet.az === az).map((subnet) => subnetOption(sim, subnet));
                      return (
                        <SpaceBetween key={az} size="xs">
                          <Checkbox
                            checked={checked}
                            onChange={({ detail }) =>
                              patch({
                                zones: detail.checked ? [...draft.zones, az] : draft.zones.filter((zone) => zone !== az),
                                subnetByZone: { ...draft.subnetByZone, [az]: detail.checked && options.length === 1 ? options[0].value : draft.subnetByZone[az] },
                              })
                            }
                          >
                            {az}
                          </Checkbox>
                          {checked && (
                            <ValueSelect
                              ariaLabel={`Subnet, ${az}`}
                              value={draft.subnetByZone[az] ?? ""}
                              onChange={(value) => patch({ subnetByZone: { ...draft.subnetByZone, [az]: value } })}
                              options={options}
                              placeholder="Select a subnet"
                            />
                          )}
                        </SpaceBetween>
                      );
                    })}
                  </SpaceBetween>
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" description="A security group is a set of firewall rules that control the traffic to your load balancer.">Security groups</Header>}>
              <FormField label="Security groups">
                <MultiValueSelect values={draft.securityGroupIds} onChange={(values) => patch({ securityGroupIds: values })} options={groupOptions(sim, draft.vpcId)} placeholder="Select up to 5 security groups" />
              </FormField>
            </Container>
            <Container header={<Header variant="h2" description="A listener checks for connection requests on its port and protocol. Traffic is forwarded to the target group of its default action.">Listeners and routing</Header>}>
              <SpaceBetween size="l">
                <ColumnLayout columns={2}>
                  <FormField label="Protocol">
                    <Select onChange={noop} selectedOption={{ value: "HTTP", label: "HTTP" }} options={[{ value: "HTTP", label: "HTTP" }, { value: "HTTPS", label: "HTTPS", disabled: true, description: "Needs a certificate. Not part of this lab." }]} />
                  </FormField>
                  <FormField label="Port">
                    <Input value={draft.listenerPort} onChange={({ detail }) => patch({ listenerPort: detail.value })} inputMode="numeric" />
                  </FormField>
                </ColumnLayout>
                <FormField label="Default action" description="Forward to target group">
                  <SpaceBetween direction="horizontal" size="xs">
                    <ValueSelect
                      ariaLabel="Default action, forward to target group"
                      value={draft.targetGroupArn}
                      onChange={(value) => patch({ targetGroupArn: value })}
                      options={targetGroups.map((group) => ({ value: group.arn, label: group.name, description: `Target type: Instance, ${group.protocol}:${group.port}` }))}
                      placeholder="Select a target group"
                    />
                    <Button formAction="none" onClick={() => go({ name: "create-tg", returnToAlb: true })}>
                      Create target group
                    </Button>
                  </SpaceBetween>
                </FormField>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function newAlbDraftFor(sim: ThreeTierState, draft: AlbDraft, vpcId: string): AlbDraft {
  return { ...newAlbDraft(sim, vpcId), name: draft.name, scheme: draft.scheme, listenerPort: draft.listenerPort };
}

function LoadBalancerView({ sim, go, name, onBrowse }: { sim: ThreeTierState; go: Go; name: string; onBrowse: () => void }) {
  const [tab, setTab] = useState("listeners");
  const lb = findLoadBalancer(sim, name);
  if (!lb) {
    return <Alert type="error" header="Load balancer not found">It may have been deleted.</Alert>;
  }
  return (
    <ContentLayout
      breadcrumbs={ec2Crumbs(go, "Load balancers", { name: "load-balancers" }, [{ label: lb.name }])}
      header={<Header variant="h1" actions={<Button iconName="external" onClick={onBrowse}>Browse site (simulated)</Button>}>{lb.name}</Header>}
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Details</Header>}>
          <Details
            columns={3}
            items={[
              { label: "Load balancer type", value: "Application" },
              { label: "Status", value: <StatusIndicator type={lb.state === "Active" ? "success" : "pending"}>{lb.state}</StatusIndicator> },
              { label: "Scheme", value: lb.scheme === "internet-facing" ? "Internet-facing" : "Internal" },
              { label: "VPC", value: `${lb.vpcId} | ${vpcName(findVpc(sim, lb.vpcId))}` },
              { label: "Availability Zones", value: lb.subnetIds.map((id) => { const subnet = findSubnet(sim, id)!; return `${subnetLabel(subnet)} (${subnet.az})`; }).join(", ") },
              { label: "DNS name", value: lb.dnsName },
              { label: "Load balancer ARN", value: lb.arn },
              { label: "Security groups", value: groupNames(sim, lb.securityGroupIds) },
            ]}
          />
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          tabs={[
            {
              id: "listeners",
              label: "Listeners and rules",
              content: (
                <Table
                  items={lb.listeners}
                  trackBy={(listener) => String(listener.port)}
                  ariaLabels={{ tableLabel: "Listeners and rules" }}
                  header={<Header variant="h2" counter={`(${lb.listeners.length})`}>Listeners and rules</Header>}
                  columnDefinitions={[
                    { id: "port", header: "Protocol:Port", isRowHeader: true, cell: (listener) => `${listener.protocol}:${listener.port}` },
                    {
                      id: "action",
                      header: "Default action",
                      cell: (listener) => {
                        const group = findTargetGroup(sim, listener.targetGroupArn);
                        return group ? (
                          <SpaceBetween direction="horizontal" size="xxs">
                            <span>Forward to target group</span>
                            <Button variant="inline-link" onClick={() => go({ name: "tg", arn: group.arn })}>
                              {group.name}
                            </Button>
                          </SpaceBetween>
                        ) : (
                          dash
                        );
                      },
                    },
                  ]}
                />
              ),
            },
            {
              id: "network",
              label: "Network mapping",
              content: (
                <Table
                  items={lb.subnetIds.map((id) => findSubnet(sim, id)!).filter(Boolean)}
                  trackBy="id"
                  ariaLabels={{ tableLabel: "Network mapping" }}
                  header={<Header variant="h2">Network mapping</Header>}
                  columnDefinitions={[
                    { id: "az", header: "Zone", isRowHeader: true, cell: (subnet) => subnet.az },
                    { id: "subnet", header: "Subnet", cell: (subnet) => `${subnet.id} (${subnet.name || dash})` },
                    { id: "type", header: "Subnet type (simulated)", cell: (subnet) => (isPublicSubnet(sim, subnet.id) ? "Public" : "Private") },
                  ]}
                />
              ),
            },
            { id: "security", label: "Security", content: <Container header={<Header variant="h2">Security groups</Header>}><Box>{groupNames(sim, lb.securityGroupIds)}</Box></Container> },
            { id: "monitoring", label: "Monitoring", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "attributes", label: "Attributes", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* EC2: target groups                                                      */
/* ---------------------------------------------------------------------- */

const HEALTH_TYPE = { healthy: "success", unhealthy: "error", unused: "stopped", initial: "pending" } as const;

function TargetGroupsView({ sim, go }: { sim: ThreeTierState; go: Go }) {
  return (
    <ContentLayout>
      <ResourceTable
        title="Target groups"
        items={sim.targetGroups}
        itemName={(group) => group.name}
        filterText={(group) => `${group.name} ${group.arn}`}
        actions={
          <Button variant="primary" onClick={() => go({ name: "create-tg", returnToAlb: false })}>
            Create target group
          </Button>
        }
        columns={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (group) => (
              <Button variant="inline-link" onClick={() => go({ name: "tg", arn: group.arn })}>
                {group.name}
              </Button>
            ),
          },
          { id: "port", header: "Port", cell: (group) => group.port },
          { id: "protocol", header: "Protocol", cell: (group) => group.protocol },
          { id: "type", header: "Target type", cell: () => "Instance" },
          { id: "lb", header: "Load balancer", cell: (group) => loadBalancersFor(sim, group.arn).map((lb) => lb.name).join(", ") || "None associated" },
          { id: "vpc", header: "VPC ID", cell: (group) => group.vpcId },
        ]}
        empty={<EmptyState title="No target groups" body="You don't have any target groups in this Region." action={<Button onClick={() => go({ name: "create-tg", returnToAlb: false })}>Create target group</Button>} />}
      />
    </ContentLayout>
  );
}

function CreateTargetGroupView({
  sim,
  go,
  initialVpcId,
  onCreate,
  onCancel,
}: {
  sim: ThreeTierState;
  go: Go;
  initialVpcId?: string;
  onCreate: (result: SimResult, name: string) => string | null;
  onCancel: () => void;
}) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [port, setPort] = useState("80");
  const [vpcId, setVpcId] = useState(initialVpcId ?? sim.vpcs[0].id);
  const [healthPath, setHealthPath] = useState("/");
  const [picked, setPicked] = useState<Instance[]>([]);
  const [targetPort, setTargetPort] = useState("80");
  const [pending, setPending] = useState<Array<{ instanceId: string; port: number }>>([]);
  const [error, setError] = useState<string | null>(null);
  const available = sim.instances.filter((instance) => instance.vpcId === vpcId);
  function navigate(target: number) {
    if (target > step && !name.trim()) {
      setError("Enter a target group name.");
      return;
    }
    setError(null);
    if (target === 1 && step === 0) {
      setTargetPort(port);
    }
    setStep(target);
  }
  return (
    <ContentLayout breadcrumbs={ec2Crumbs(go, "Target groups", { name: "target-groups" }, [{ label: "Create target group" }])}>
      <Wizard
        activeStepIndex={step}
        onNavigate={({ detail }) => navigate(detail.requestedStepIndex)}
        onCancel={onCancel}
        onSubmit={() => setError(onCreate(createTargetGroup(sim, { name, port, vpcId, healthPath, targets: pending }), name.trim()))}
        i18nStrings={{
          stepNumberLabel: (number) => `Step ${number}`,
          collapsedStepsLabel: (number, count) => `Step ${number} of ${count}`,
          skipToButtonLabel: (target) => `Skip to ${target.title}`,
          navigationAriaLabel: "Steps",
          cancelButton: "Cancel",
          previousButton: "Previous",
          nextButton: "Next",
          submitButton: "Create target group",
          optional: "optional",
        }}
        steps={[
          {
            title: "Specify group details",
            errorText: step === 0 ? (error ?? undefined) : undefined,
            content: (
              <SpaceBetween size="l">
                <Container header={<Header variant="h2">Basic configuration</Header>}>
                  <SpaceBetween size="l">
                    <FormField label="Choose a target type">
                      <Tiles
                        value="instance"
                        items={[
                          { value: "instance", label: "Instances", description: "Supports load balancing to instances within a specific VPC." },
                          { value: "ip", label: "IP addresses", disabled: true },
                          { value: "lambda", label: "Lambda function", disabled: true },
                          { value: "alb", label: "Application Load Balancer", disabled: true },
                        ]}
                      />
                    </FormField>
                    <FormField label="Target group name" constraintText="A maximum of 32 alphanumeric characters including hyphens are allowed, but the name must not begin or end with a hyphen.">
                      <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="booking-tg" />
                    </FormField>
                    <ColumnLayout columns={2}>
                      <FormField label="Protocol">
                        <Select onChange={noop} selectedOption={{ value: "HTTP", label: "HTTP" }} options={[{ value: "HTTP", label: "HTTP" }]} />
                      </FormField>
                      <FormField label="Port" description="The port your targets listen on.">
                        <Input value={port} onChange={({ detail }) => setPort(detail.value)} inputMode="numeric" />
                      </FormField>
                    </ColumnLayout>
                    <FormField label="VPC" description="Select the VPC with the instances that you want to include in the target group.">
                      <ValueSelect value={vpcId} onChange={(value) => { setVpcId(value); setPending([]); setPicked([]); }} options={vpcOptions(sim)} />
                    </FormField>
                    <FormField label="Protocol version">
                      <RadioGroup value="HTTP1" items={[{ value: "HTTP1", label: "HTTP1" }, { value: "HTTP2", label: "HTTP2", disabled: true }, { value: "gRPC", label: "gRPC", disabled: true }]} />
                    </FormField>
                  </SpaceBetween>
                </Container>
                <Container header={<Header variant="h2" description="The load balancer sends requests to this path on each target. A target is healthy when it answers 200.">Health checks</Header>}>
                  <SpaceBetween size="l">
                    <FormField label="Health check protocol">
                      <Select onChange={noop} selectedOption={{ value: "HTTP", label: "HTTP" }} options={[{ value: "HTTP", label: "HTTP" }]} />
                    </FormField>
                    <FormField label="Health check path" constraintText="Use the default path of '/' to perform health checks on the root, or specify a custom path if preferred.">
                      <Input value={healthPath} onChange={({ detail }) => setHealthPath(detail.value)} />
                    </FormField>
                  </SpaceBetween>
                </Container>
              </SpaceBetween>
            ),
          },
          {
            title: "Register targets",
            errorText: step === 1 ? (error ?? undefined) : undefined,
            content: (
              <SpaceBetween size="l">
                <Table
                  variant="container"
                  items={available}
                  trackBy="id"
                  selectionType="multi"
                  selectedItems={picked}
                  onSelectionChange={({ detail }) => setPicked(detail.selectedItems)}
                  ariaLabels={{
                    tableLabel: "Available instances",
                    selectionGroupLabel: "Instance selection",
                    itemSelectionLabel: (_, instance) => `Select ${instance.name || instance.id}`,
                    allItemsSelectionLabel: () => "Select all instances",
                  }}
                  header={<Header variant="h2" counter={`(${available.length})`}>Available instances</Header>}
                  columnDefinitions={[
                    { id: "id", header: "Instance ID", cell: (instance) => instance.id },
                    { id: "name", header: "Name", isRowHeader: true, cell: (instance) => instance.name || dash },
                    { id: "az", header: "Zone", cell: (instance) => instance.az },
                    { id: "sg", header: "Security groups", cell: (instance) => groupNames(sim, instance.securityGroupIds) },
                    { id: "subnet", header: "Subnet ID", cell: (instance) => instance.subnetId },
                  ]}
                  empty={<Box textAlign="center">No instances in this VPC. Launch the app instances first.</Box>}
                />
                <SpaceBetween direction="horizontal" size="xs" alignItems="end">
                  <FormField label="Ports for the selected instances">
                    <Input value={targetPort} onChange={({ detail }) => setTargetPort(detail.value)} inputMode="numeric" />
                  </FormField>
                  <Button
                    disabled={picked.length === 0}
                    onClick={() => {
                      setPending((current) => [...current, ...picked.map((instance) => ({ instanceId: instance.id, port: Number(targetPort) }))]);
                      setPicked([]);
                    }}
                  >
                    Include as pending below
                  </Button>
                </SpaceBetween>
                <Table
                  variant="container"
                  items={pending}
                  trackBy={(target) => `${target.instanceId}:${target.port}`}
                  ariaLabels={{ tableLabel: "Review targets" }}
                  header={<Header variant="h2" counter={`(${pending.length})`}>Review targets</Header>}
                  columnDefinitions={[
                    { id: "name", header: "Name", isRowHeader: true, cell: (target) => sim.instances.find((instance) => instance.id === target.instanceId)?.name || target.instanceId },
                    { id: "port", header: "Port", cell: (target) => target.port },
                    { id: "health", header: "Health status", cell: () => <StatusIndicator type="pending">Pending</StatusIndicator> },
                    {
                      id: "remove",
                      header: "Remove",
                      cell: (target) => (
                        <Button variant="icon" iconName="close" ariaLabel={`Remove ${target.instanceId}`} onClick={() => setPending((current) => current.filter((item) => item !== target))} />
                      ),
                    },
                  ]}
                  empty={<Box textAlign="center">No pending targets. Select instances above and choose Include as pending below.</Box>}
                />
              </SpaceBetween>
            ),
          },
        ]}
      />
    </ContentLayout>
  );
}

function TargetGroupView({ sim, go, run, arn }: { sim: ThreeTierState; go: Go; run: Run; arn: string }) {
  const [tab, setTab] = useState("targets");
  const [selected, setSelected] = useState<Array<{ instanceId: string; port: number }>>([]);
  const [modal, setModal] = useState<"register" | "health" | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [registerIds, setRegisterIds] = useState<string[]>([]);
  const [registerPort, setRegisterPort] = useState("");
  const [path, setPath] = useState("");
  const group = findTargetGroup(sim, arn);
  if (!group) {
    return <Alert type="error" header="Target group not found">It may have been deleted.</Alert>;
  }
  const health = group.targets.map((target) => ({ target, health: targetHealth(sim, group, target) }));
  const count = (state: string) => health.filter((item) => item.health.state === state).length;
  const lbs = loadBalancersFor(sim, group.arn);
  const close = () => {
    setModal(null);
    setModalError(null);
  };
  return (
    <ContentLayout breadcrumbs={ec2Crumbs(go, "Target groups", { name: "target-groups" }, [{ label: group.name }])} header={<Header variant="h1">{group.name}</Header>}>
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Details</Header>}>
          <Details
            columns={4}
            items={[
              { label: "Target type", value: "Instance" },
              { label: "Protocol : Port", value: `${group.protocol}: ${group.port}` },
              { label: "VPC", value: `${group.vpcId} | ${vpcName(findVpc(sim, group.vpcId))}` },
              { label: "Load balancer", value: lbs.map((lb) => lb.name).join(", ") || "None associated" },
              { label: "Total targets", value: group.targets.length },
              { label: "Healthy", value: count("healthy") },
              { label: "Unhealthy", value: count("unhealthy") },
              { label: "Unused", value: count("unused") },
            ]}
          />
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          tabs={[
            {
              id: "targets",
              label: "Targets",
              content: (
                <Table
                  items={group.targets}
                  trackBy={(target) => `${target.instanceId}:${target.port}`}
                  selectionType="multi"
                  selectedItems={selected}
                  onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
                  ariaLabels={{
                    tableLabel: "Registered targets",
                    selectionGroupLabel: "Target selection",
                    itemSelectionLabel: (_, target) => `Select ${target.instanceId}`,
                    allItemsSelectionLabel: () => "Select all targets",
                  }}
                  header={
                    <Header
                      variant="h2"
                      counter={`(${group.targets.length})`}
                      actions={
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button
                            disabled={selected.length === 0}
                            onClick={() => {
                              run(deregisterTargets(sim, group.arn, selected.map((target) => target.instanceId)), `Deregistered ${selected.length} target(s) from ${group.name}.`);
                              setSelected([]);
                            }}
                          >
                            Deregister
                          </Button>
                          <Button
                            onClick={() => {
                              setRegisterIds([]);
                              setRegisterPort(String(group.port));
                              setModal("register");
                            }}
                          >
                            Register targets
                          </Button>
                        </SpaceBetween>
                      }
                    >
                      Registered targets
                    </Header>
                  }
                  columnDefinitions={[
                    { id: "id", header: "Instance ID", cell: (target) => target.instanceId },
                    { id: "name", header: "Name", isRowHeader: true, cell: (target) => sim.instances.find((instance) => instance.id === target.instanceId)?.name || dash },
                    { id: "port", header: "Port", cell: (target) => target.port },
                    { id: "zone", header: "Zone", cell: (target) => sim.instances.find((instance) => instance.id === target.instanceId)?.az ?? dash },
                    {
                      id: "health",
                      header: "Health status",
                      cell: (target) => {
                        const result = targetHealth(sim, group, target);
                        return <StatusIndicator type={HEALTH_TYPE[result.state]}>{result.state}</StatusIndicator>;
                      },
                    },
                    { id: "details", header: "Health status details", cell: (target) => targetHealth(sim, group, target).description ?? dash },
                  ]}
                  empty={<Box textAlign="center">No targets are registered. Choose Register targets.</Box>}
                />
              ),
            },
            {
              id: "health",
              label: "Health checks",
              content: (
                <Container
                  header={
                    <Header
                      variant="h2"
                      actions={
                        <Button
                          onClick={() => {
                            setPath(group.healthPath);
                            setModal("health");
                          }}
                        >
                          Edit
                        </Button>
                      }
                    >
                      Health check settings
                    </Header>
                  }
                >
                  <Details
                    columns={4}
                    items={[
                      { label: "Protocol", value: "HTTP" },
                      { label: "Path", value: group.healthPath },
                      { label: "Port", value: "Traffic port" },
                      { label: "Healthy threshold", value: "5 consecutive health check successes" },
                      { label: "Unhealthy threshold", value: "2 consecutive health check failures" },
                      { label: "Timeout", value: "5 seconds" },
                      { label: "Interval", value: "30 seconds" },
                      { label: "Success codes", value: "200" },
                    ]}
                  />
                </Container>
              ),
            },
            { id: "monitoring", label: "Monitoring", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "attributes", label: "Attributes", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
      {modal === "register" && (
        <Modal
          visible
          header="Register targets"
          closeAriaLabel="Close dialog"
          onDismiss={close}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={close}>Cancel</Button>
                <Button variant="primary" onClick={() => { const problem = run(registerTargets(sim, group.arn, registerIds, registerPort), `Registered ${registerIds.length} target(s) in ${group.name}.`); setModalError(problem); if (!problem) close(); }}>
                  Register pending targets
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Instances" errorText={modalError}>
              <MultiValueSelect values={registerIds} onChange={setRegisterIds} options={sim.instances.filter((instance) => instance.vpcId === group.vpcId).map((instance) => ({ value: instance.id, label: instance.name || instance.id, description: `${instance.id} · ${instance.az}` }))} placeholder="Choose instances" />
            </FormField>
            <FormField label="Ports for the selected instances">
              <Input value={registerPort} onChange={({ detail }) => setRegisterPort(detail.value)} inputMode="numeric" />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}
      {modal === "health" && (
        <Modal
          visible
          header="Edit health check settings"
          closeAriaLabel="Close dialog"
          onDismiss={close}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={close}>Cancel</Button>
                <Button variant="primary" onClick={() => { const problem = run(setHealthCheckPath(sim, group.arn, path), `Health check settings for ${group.name} were saved.`); setModalError(problem); if (!problem) close(); }}>
                  Save changes
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Health check path" errorText={modalError}>
            <Input value={path} onChange={({ detail }) => setPath(detail.value)} />
          </FormField>
        </Modal>
      )}
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Aurora and RDS: databases                                               */
/* ---------------------------------------------------------------------- */

const rdsCrumbs = (go: Go, page: string, target: View, extra: Array<{ label: string; onClick?: () => void }> = []) => (
  <Crumbs items={[{ label: "Aurora and RDS", onClick: () => go({ name: "databases" }) }, { label: page, onClick: extra.length ? () => go(target) : undefined }, ...extra]} />
);
const DB_STATUS = { Creating: "pending", Modifying: "pending", Available: "success" } as const;
const deploymentLabel = (db: Database) => (db.deployment === "multi-az-instance" ? "Yes" : "No");

function DatabasesView({ sim, go, onRefresh, onDelete }: { sim: ThreeTierState; go: Go; onRefresh: () => void; onDelete: (id: string) => void }) {
  const [selected, setSelected] = useState<Database[]>([]);
  const current = selected[0] ? findDatabase(sim, selected[0].identifier) : undefined;
  return (
    <ContentLayout>
      <ResourceTable
        title="Databases"
        items={sim.databases}
        itemName={(db) => db.identifier}
        filterText={(db) => `${db.identifier} ${db.engine}`}
        selected={current ? [current] : []}
        onSelect={setSelected}
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <Button iconName="refresh" ariaLabel="Refresh databases" onClick={onRefresh} />
            <Button disabled={!current} onClick={() => current && go({ name: "modify-db", id: current.identifier })}>
              Modify
            </Button>
            <ButtonDropdown
              disabled={!current}
              items={[
                { id: "stop", text: "Stop temporarily", disabled: true, disabledReason: NOT_IN_LAB },
                { id: "reboot", text: "Reboot", disabled: true, disabledReason: NOT_IN_LAB },
                { id: "delete", text: "Delete" },
              ]}
              onItemClick={({ detail }) => detail.id === "delete" && current && onDelete(current.identifier)}
            >
              Actions
            </ButtonDropdown>
            <Button variant="primary" onClick={() => go({ name: "create-db" })}>
              Create database
            </Button>
          </SpaceBetween>
        }
        columns={[
          {
            id: "id",
            header: "DB identifier",
            isRowHeader: true,
            cell: (db) => (
              <Button variant="inline-link" onClick={() => go({ name: "db", id: db.identifier })}>
                {db.identifier}
              </Button>
            ),
          },
          { id: "status", header: "Status", cell: (db) => <StatusIndicator type={DB_STATUS[db.status]}>{db.status}</StatusIndicator> },
          { id: "role", header: "Role", cell: () => "Instance" },
          { id: "engine", header: "Engine", cell: () => "MySQL Community" },
          { id: "az", header: "Region & AZ", cell: (db) => db.primaryAz },
          { id: "size", header: "Size", cell: (db) => db.instanceClass },
          { id: "vpc", header: "VPC", cell: (db) => db.vpcId },
          { id: "multi", header: "Multi-AZ", cell: (db) => deploymentLabel(db) },
        ]}
        empty={<EmptyState title="No databases" body="You don't have any databases in this Region." action={<Button onClick={() => go({ name: "create-db" })}>Create database</Button>} />}
      />
    </ContentLayout>
  );
}

const ENGINE_TILES = [
  { value: "aurora-mysql", label: "Aurora (MySQL Compatible)", disabled: true },
  { value: "aurora-postgresql", label: "Aurora (PostgreSQL Compatible)", disabled: true },
  { value: "mysql", label: "MySQL" },
  { value: "postgres", label: "PostgreSQL", disabled: true },
  { value: "mariadb", label: "MariaDB", disabled: true },
  { value: "oracle", label: "Oracle", disabled: true },
  { value: "sqlserver", label: "Microsoft SQL Server", disabled: true },
  { value: "db2", label: "IBM Db2", disabled: true },
];
const HOURLY: Record<string, number> = { "db.t4g.micro": 0.016, "db.t4g.medium": 0.065, "db.m7g.large": 0.168, "db.r7g.large": 0.239 };

function defaultSubnetGroup(sim: ThreeTierState, vpcId: string) {
  return sim.subnetGroups.find((group) => group.vpcId === vpcId)?.name ?? NEW_SUBNET_GROUP;
}
const defaultGroupIds = (sim: ThreeTierState, vpcId: string) => groupsIn(sim, vpcId).filter((group) => group.isDefault).map((group) => group.id);

function CreateDatabaseView({ sim, go, run }: { sim: ThreeTierState; go: Go; run: Run }) {
  const [engineVersion, setEngineVersion] = useState(ENGINE_VERSIONS[0]);
  const [template, setTemplate] = useState<DbTemplate>("production");
  const [deployment, setDeployment] = useState<DbDeployment>("multi-az-instance");
  const [identifier, setIdentifier] = useState("database-1");
  const [masterUsername, setMasterUsername] = useState("admin");
  const [credentials, setCredentials] = useState<"secrets-manager" | "self-managed">("self-managed");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [instanceClass, setInstanceClass] = useState("db.m7g.large");
  const [storageGb, setStorageGb] = useState("100");
  const [vpcId, setVpcId] = useState(sim.vpcs[0].id);
  const [subnetGroup, setSubnetGroup] = useState(() => defaultSubnetGroup(sim, sim.vpcs[0].id));
  const [publicAccess, setPublicAccess] = useState(false);
  const [groupIds, setGroupIds] = useState<string[]>(() => defaultGroupIds(sim, sim.vpcs[0].id));
  const [port, setPort] = useState("3306");
  const [error, setError] = useState<string | null>(null);
  const back = () => go({ name: "databases" });
  const groups = sim.subnetGroups.filter((group) => group.vpcId === vpcId);
  const chosenGroup = sim.subnetGroups.find((group) => group.name === subnetGroup);
  const publicInGroup = (chosenGroup?.subnetIds ?? []).filter((id) => isPublicSubnet(sim, id)).map((id) => subnetLabel(findSubnet(sim, id)!));
  const multi = deployment === "multi-az-instance" ? 2 : 1;
  const monthly = ((HOURLY[instanceClass] ?? 0.1) * 730 + 0.115 * (Number(storageGb) || 0)) * multi;

  function pickTemplate(value: DbTemplate) {
    setTemplate(value);
    setDeployment(value === "production" ? "multi-az-instance" : "single-az");
    setInstanceClass(value === "production" ? "db.m7g.large" : value === "dev-test" ? "db.t4g.medium" : "db.t4g.micro");
    setStorageGb(value === "production" ? "100" : "20");
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const input = { engineVersion, template, deployment, identifier, masterUsername, credentials, password, confirmPassword, instanceClass, storageGb, vpcId, subnetGroup, publicAccess, securityGroupIds: groupIds, port };
    setError(run(createDatabase(sim, input), `Creating database ${identifier.trim().toLowerCase()}. Your database might take a few minutes to launch. Choose Refresh to update its status.`, { name: "databases" }));
  }
  return (
    <ContentLayout breadcrumbs={rdsCrumbs(go, "Databases", { name: "databases" }, [{ label: "Create database" }])} header={<Header variant="h1" info={info}>Create database</Header>}>
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={back} submitLabel="Create database" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Choose a database creation method</Header>}>
              <Tiles
                value="standard"
                ariaLabel="Choose a database creation method"
                items={[
                  { value: "standard", label: "Standard create", description: "You set all of the configuration options, including ones for availability, security, backups, and maintenance." },
                  { value: "easy", label: "Easy create", description: "Uses recommended defaults, including the default VPC. Not part of this lab.", disabled: true },
                ]}
              />
            </Container>
            <Container header={<Header variant="h2">Engine options</Header>}>
              <SpaceBetween size="l">
                <FormField label="Engine type" info={info}>
                  <Tiles value="mysql" columns={4} items={ENGINE_TILES} />
                </FormField>
                <FormField label="Engine version">
                  <ValueSelect value={engineVersion} onChange={setEngineVersion} options={ENGINE_VERSIONS.map((version) => ({ value: version, label: version }))} />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" description="Choose a sample template to meet your use case.">Templates</Header>}>
              <Tiles
                value={template}
                ariaLabel="Templates"
                onChange={({ detail }) => pickTemplate(detail.value as DbTemplate)}
                items={[
                  { value: "production", label: "Production", description: "Use defaults for high availability and fast, consistent performance." },
                  { value: "dev-test", label: "Dev/Test", description: "This instance is intended for development use outside of a production environment." },
                  { value: "free-tier", label: "Free tier", description: "Use RDS Free Tier to develop new applications, test existing applications, or gain hands-on experience with Amazon RDS." },
                ]}
              />
            </Container>
            <Container header={<Header variant="h2">Availability and durability</Header>}>
              <FormField label="Deployment options" info={info}>
                <Tiles
                  value={deployment}
                  ariaLabel="Deployment options"
                  onChange={({ detail }) => setDeployment(detail.value as DbDeployment)}
                  items={[
                    { value: "multi-az-cluster", label: "Multi-AZ DB cluster deployment (3 instances)", description: "Not part of this lab.", disabled: true },
                    {
                      value: "multi-az-instance",
                      label: "Multi-AZ DB instance deployment (2 instances)",
                      description: "Creates a primary DB instance and a standby DB instance in a different AZ. Provides high availability and data redundancy.",
                      disabled: template === "free-tier",
                    },
                    { value: "single-az", label: "Single-AZ DB instance deployment (1 instance)", description: "Creates a single DB instance with no standby DB instances." },
                  ]}
                />
              </FormField>
            </Container>
            <Container header={<Header variant="h2">Settings</Header>}>
              <SpaceBetween size="l">
                <FormField label="DB instance identifier" info={info} description="Type a name for your DB instance. The name must be unique across all DB instances owned by your AWS account in the current AWS Region." constraintText="1 to 63 alphanumeric characters or hyphens. First character must be a letter. Can't contain two consecutive hyphens. Can't end with a hyphen.">
                  <Input value={identifier} onChange={({ detail }) => setIdentifier(detail.value)} />
                </FormField>
                <ExpandableSection variant="footer" headerText="Credentials Settings" defaultExpanded>
                  <SpaceBetween size="l">
                    <FormField label="Master username" info={info} constraintText="1 to 16 alphanumeric characters. The first character must be a letter.">
                      <Input value={masterUsername} onChange={({ detail }) => setMasterUsername(detail.value)} />
                    </FormField>
                    <FormField label="Credentials management">
                      <RadioGroup
                        value={credentials}
                        onChange={({ detail }) => setCredentials(detail.value as "secrets-manager" | "self-managed")}
                        items={[
                          { value: "secrets-manager", label: "Managed in AWS Secrets Manager - most secure", description: "RDS generates a password for you and manages it throughout its lifecycle using AWS Secrets Manager." },
                          { value: "self-managed", label: "Self managed", description: "Create your own password or have RDS create a password that you manage." },
                        ]}
                      />
                    </FormField>
                    {credentials === "self-managed" && (
                      <>
                        <FormField label="Master password" constraintText="Minimum constraints: At least 8 printable ASCII characters. Can't contain any of the following symbols: / ' &quot; @">
                          <Input type="password" value={password} onChange={({ detail }) => setPassword(detail.value)} />
                        </FormField>
                        <FormField label="Confirm master password">
                          <Input type="password" value={confirmPassword} onChange={({ detail }) => setConfirmPassword(detail.value)} />
                        </FormField>
                      </>
                    )}
                  </SpaceBetween>
                </ExpandableSection>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Instance configuration</Header>}>
              <FormField label="DB instance class" info={info}>
                <ValueSelect value={instanceClass} onChange={setInstanceClass} options={INSTANCE_CLASSES} />
              </FormField>
            </Container>
            <Container header={<Header variant="h2">Storage</Header>}>
              <ColumnLayout columns={2}>
                <FormField label="Storage type">
                  <Select onChange={noop} selectedOption={{ value: "gp3", label: "General Purpose SSD (gp3)" }} options={[{ value: "gp3", label: "General Purpose SSD (gp3)" }]} disabled />
                </FormField>
                <FormField label="Allocated storage (GiB)" constraintText="The minimum value is 20 GiB and the maximum value is 65,536 GiB.">
                  <Input value={storageGb} onChange={({ detail }) => setStorageGb(detail.value)} inputMode="numeric" />
                </FormField>
              </ColumnLayout>
            </Container>
            <Container header={<Header variant="h2">Connectivity</Header>}>
              <SpaceBetween size="l">
                <FormField label="Compute resource" description="Choose whether to set up a connection to a compute resource for this database.">
                  <RadioGroup
                    value="none"
                    items={[
                      { value: "none", label: "Don't connect to an EC2 compute resource" },
                      { value: "ec2", label: "Connect to an EC2 compute resource", disabled: true },
                    ]}
                  />
                </FormField>
                <FormField label="Virtual private cloud (VPC)" info={info} description="Choose the VPC. The VPC defines the virtual networking environment for this DB instance." constraintText="After a database is created, you can't change its VPC.">
                  <ValueSelect
                    value={vpcId}
                    onChange={(value) => {
                      setVpcId(value);
                      setSubnetGroup(defaultSubnetGroup(sim, value));
                      setGroupIds(defaultGroupIds(sim, value));
                    }}
                    options={vpcOptions(sim)}
                  />
                </FormField>
                <FormField label="DB subnet group" info={info} description="Choose the DB subnet group. The DB subnet group defines which subnets and IP ranges the DB instance can use in the VPC.">
                  <ValueSelect
                    value={subnetGroup}
                    onChange={setSubnetGroup}
                    options={[
                      ...groups.map((group) => ({ value: group.name, label: group.name, description: `${group.subnetIds.length} subnets, ${new Set(group.subnetIds.map((id) => findSubnet(sim, id)?.az)).size} Availability Zones` })),
                      ...(groups.some((group) => group.name === `default-${vpcId}`) ? [] : [{ value: NEW_SUBNET_GROUP, label: "Create new DB Subnet Group" }]),
                    ]}
                  />
                </FormField>
                {subnetGroup === NEW_SUBNET_GROUP && (
                  <Alert type="info">A new DB subnet group is created with every subnet in this VPC, public subnets included. To keep the database in private subnets only, create a subnet group from Subnet groups first.</Alert>
                )}
                {publicInGroup.length > 0 && (
                  <Alert type="warning" header="This DB subnet group includes public subnets">
                    {publicInGroup.join(", ")} {publicInGroup.length === 1 ? "has" : "have"} a route to an internet gateway. A database belongs in private subnets.
                  </Alert>
                )}
                <FormField label="Public access" info={info}>
                  <RadioGroup
                    value={publicAccess ? "yes" : "no"}
                    onChange={({ detail }) => setPublicAccess(detail.value === "yes")}
                    items={[
                      { value: "yes", label: "Yes", description: "RDS assigns a public IP address to the database. Amazon EC2 instances and other resources outside of the VPC can connect to your database." },
                      { value: "no", label: "No", description: "RDS doesn't assign a public IP address to the database. Only Amazon EC2 instances and other resources inside the VPC can connect to your database." },
                    ]}
                  />
                </FormField>
                <FormField label="VPC security group (firewall)" info={info} description="Choose one or more VPC security groups to allow access to your database.">
                  <RadioGroup value="existing" items={[{ value: "existing", label: "Choose existing" }, { value: "new", label: "Create new", disabled: true }]} />
                </FormField>
                <FormField label="Existing VPC security groups">
                  <MultiValueSelect values={groupIds} onChange={setGroupIds} options={groupOptions(sim, vpcId)} placeholder="Choose one or more options" />
                </FormField>
                <FormField label="Availability Zone" info={info}>
                  <Select onChange={noop} selectedOption={{ value: "none", label: "No preference" }} options={[{ value: "none", label: "No preference" }]} disabled />
                </FormField>
                <ExpandableSection headerText="Additional configuration">
                  <FormField label="Database port" description="TCP/IP port that the database will use for application connections.">
                    <Input value={port} onChange={({ detail }) => setPort(detail.value)} inputMode="numeric" />
                  </FormField>
                </ExpandableSection>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Database authentication</Header>}>
              <Box>Password authentication: authenticates using database passwords.</Box>
            </Container>
            <Container header={<Header variant="h2">Estimated monthly costs (simulated)</Header>}>
              <Box>
                About ${monthly.toFixed(2)} USD per month for {instanceClass}
                {multi === 2 ? " with a standby in a second Availability Zone (you pay for both)" : ""} and {storageGb || 0} GiB of storage. Nothing is billed in this simulation.
              </Box>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function DatabaseView({ sim, go, id, onRefresh, onDelete }: { sim: ThreeTierState; go: Go; id: string; onRefresh: () => void; onDelete: () => void }) {
  const [tab, setTab] = useState("connectivity");
  const db = findDatabase(sim, id);
  if (!db) {
    return <Alert type="error" header="Database not found">It may have been deleted.</Alert>;
  }
  const group = sim.subnetGroups.find((item) => item.name === db.subnetGroup);
  return (
    <ContentLayout
      breadcrumbs={rdsCrumbs(go, "Databases", { name: "databases" }, [{ label: db.identifier }])}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh database" onClick={onRefresh} />
              <Button onClick={() => go({ name: "modify-db", id: db.identifier })}>Modify</Button>
              <ButtonDropdown items={[{ id: "delete", text: "Delete" }]} onItemClick={({ detail }) => detail.id === "delete" && onDelete()}>
                Actions
              </ButtonDropdown>
            </SpaceBetween>
          }
        >
          {db.identifier}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Summary</Header>}>
          <Details
            columns={4}
            items={[
              { label: "DB identifier", value: db.identifier },
              { label: "Status", value: <StatusIndicator type={DB_STATUS[db.status]}>{db.status}</StatusIndicator> },
              { label: "Role", value: "Instance" },
              { label: "Engine", value: "MySQL Community" },
              { label: "Class", value: db.instanceClass },
              { label: "Region & AZ", value: db.primaryAz },
              { label: "Multi-AZ", value: db.secondaryAz ? `Yes (standby in ${db.secondaryAz})` : "No" },
            ]}
          />
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          tabs={[
            {
              id: "connectivity",
              label: "Connectivity & security",
              content: (
                <Container>
                  <ColumnLayout columns={3} variant="text-grid">
                    <Details columns={1} items={[{ label: "Endpoint", value: db.endpoint }, { label: "Port", value: db.port }]} />
                    <Details
                      columns={1}
                      items={[
                        { label: "Availability Zone", value: db.primaryAz },
                        { label: "VPC", value: `${vpcName(findVpc(sim, db.vpcId))} (${db.vpcId})` },
                        { label: "Subnet group", value: db.subnetGroup },
                        { label: "Subnets", value: (group?.subnetIds ?? []).map((subnetId) => subnetLabel(findSubnet(sim, subnetId)!)).join(", ") || dash },
                      ]}
                    />
                    <Details columns={1} items={[{ label: "VPC security groups", value: groupNames(sim, db.securityGroupIds) }, { label: "Publicly accessible", value: db.publicAccess ? "Yes" : "No" }]} />
                  </ColumnLayout>
                </Container>
              ),
            },
            {
              id: "configuration",
              label: "Configuration",
              content: (
                <Container>
                  <Details
                    columns={3}
                    items={[
                      { label: "Engine version", value: db.engineVersion },
                      { label: "Instance class", value: db.instanceClass },
                      { label: "Storage", value: `${db.storageGb} GiB gp3` },
                      { label: "Master username", value: db.masterUsername },
                      { label: "Master credentials", value: db.credentials === "secrets-manager" ? "Managed in AWS Secrets Manager" : "Self managed" },
                      { label: "Template", value: db.template === "production" ? "Production" : db.template === "dev-test" ? "Dev/Test" : "Free tier" },
                    ]}
                  />
                </Container>
              ),
            },
            { id: "monitoring", label: "Monitoring", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "logs", label: "Logs & events", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "maintenance", label: "Maintenance & backups", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function ModifyDatabaseView({ sim, go, run, id }: { sim: ThreeTierState; go: Go; run: Run; id: string }) {
  const db = findDatabase(sim, id);
  const [deployment, setDeployment] = useState<DbDeployment>(db?.deployment ?? "single-az");
  const [publicAccess, setPublicAccess] = useState(db?.publicAccess ?? false);
  const [groupIds, setGroupIds] = useState<string[]>(db?.securityGroupIds ?? []);
  const [error, setError] = useState<string | null>(null);
  if (!db) {
    return <Alert type="error" header="Database not found">It may have been deleted.</Alert>;
  }
  const back = () => go({ name: "db", id: db.identifier });
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(run(modifyDatabase(sim, db!.identifier, { deployment, publicAccess, securityGroupIds: groupIds }), `Modifying DB instance ${db!.identifier}. The changes apply immediately. Choose Refresh to see it become Available.`, { name: "databases" }));
  }
  return (
    <ContentLayout breadcrumbs={rdsCrumbs(go, "Databases", { name: "databases" }, [{ label: db.identifier, onClick: back }, { label: "Modify" }])} header={<Header variant="h1">Modify DB instance: {db.identifier}</Header>}>
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={back} submitLabel="Modify DB instance" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Availability and durability</Header>}>
              <FormField label="Deployment options">
                <Tiles
                  value={deployment}
                  ariaLabel="Deployment options"
                  onChange={({ detail }) => setDeployment(detail.value as DbDeployment)}
                  items={[
                    { value: "multi-az-instance", label: "Multi-AZ DB instance deployment (2 instances)", disabled: db.template === "free-tier" },
                    { value: "single-az", label: "Single-AZ DB instance deployment (1 instance)" },
                  ]}
                />
              </FormField>
            </Container>
            <Container header={<Header variant="h2">Connectivity</Header>}>
              <SpaceBetween size="l">
                <FormField label="Public access">
                  <RadioGroup
                    value={publicAccess ? "yes" : "no"}
                    onChange={({ detail }) => setPublicAccess(detail.value === "yes")}
                    items={[
                      { value: "yes", label: "Publicly accessible" },
                      { value: "no", label: "Not publicly accessible" },
                    ]}
                  />
                </FormField>
                <FormField label="Security group">
                  <MultiValueSelect values={groupIds} onChange={setGroupIds} options={groupOptions(sim, db.vpcId)} placeholder="Choose security groups" />
                </FormField>
              </SpaceBetween>
            </Container>
            <Alert type="info">Changes apply immediately in this lab. In the real console you choose between applying now and during the next maintenance window.</Alert>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Aurora and RDS: subnet groups                                           */
/* ---------------------------------------------------------------------- */

function SubnetGroupsView({ sim, go }: { sim: ThreeTierState; go: Go }) {
  return (
    <ContentLayout>
      <ResourceTable
        title="Subnet groups"
        items={sim.subnetGroups}
        itemName={(group) => group.name}
        filterText={(group) => `${group.name} ${group.description}`}
        actions={
          <Button variant="primary" onClick={() => go({ name: "create-subnet-group" })}>
            Create DB subnet group
          </Button>
        }
        columns={[
          { id: "name", header: "Name", isRowHeader: true, cell: (group) => group.name },
          { id: "description", header: "Description", cell: (group) => group.description },
          { id: "status", header: "Status", cell: () => "Complete" },
          { id: "vpc", header: "VPC", cell: (group) => group.vpcId },
          { id: "subnets", header: "Subnets", cell: (group) => group.subnetIds.map((id) => subnetLabel(findSubnet(sim, id)!)).join(", ") },
        ]}
        empty={<EmptyState title="No DB subnet groups" body="A DB subnet group lists the subnets RDS can put a database in." action={<Button onClick={() => go({ name: "create-subnet-group" })}>Create DB subnet group</Button>} />}
      />
    </ContentLayout>
  );
}

function CreateSubnetGroupView({ sim, go, run }: { sim: ThreeTierState; go: Go; run: Run }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [vpcId, setVpcId] = useState(sim.vpcs[0].id);
  const [azs, setAzs] = useState<string[]>([]);
  const [subnetIds, setSubnetIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const back = () => go({ name: "subnet-groups" });
  const vpcSubnets = subnetsIn(sim, vpcId);
  const zones = AZS.filter((az) => vpcSubnets.some((subnet) => subnet.az === az));
  const publics = subnetIds.filter((id) => isPublicSubnet(sim, id)).map((id) => subnetLabel(findSubnet(sim, id)!));
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(run(createDbSubnetGroup(sim, { name, description, vpcId, subnetIds }), `Successfully created ${name.trim().toLowerCase()}. View subnet group.`, { name: "subnet-groups" }));
  }
  return (
    <ContentLayout
      breadcrumbs={rdsCrumbs(go, "Subnet groups", { name: "subnet-groups" }, [{ label: "Create DB subnet group" }])}
      header={<Header variant="h1" description="To create a new subnet group, give it a name and a description, and choose an existing VPC. You will then be able to add subnets related to that VPC.">Create DB subnet group</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={back} submitLabel="Create" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Subnet group details</Header>}>
              <SpaceBetween size="l">
                <FormField label="Name" constraintText="Must contain from 1 to 255 characters. Alphanumeric characters, spaces, hyphens, underscores, and periods are allowed.">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="booking-db-subnets" />
                </FormField>
                <FormField label="Description">
                  <Input value={description} onChange={({ detail }) => setDescription(detail.value)} placeholder="Private data subnets for booking-db" />
                </FormField>
                <FormField label="VPC" description="Choose a VPC identifier that corresponds to the subnets you want to use for your DB subnet group.">
                  <ValueSelect
                    value={vpcId}
                    onChange={(value) => {
                      setVpcId(value);
                      setAzs([]);
                      setSubnetIds([]);
                    }}
                    options={vpcOptions(sim)}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Add subnets</Header>}>
              <SpaceBetween size="l">
                <FormField label="Availability Zones" description="Choose the Availability Zones that include the subnets you want to add.">
                  <MultiValueSelect
                    values={azs}
                    onChange={(values) => {
                      setAzs(values);
                      setSubnetIds((current) => current.filter((id) => values.includes(findSubnet(sim, id)?.az ?? "")));
                    }}
                    options={zones.map((az) => ({ value: az, label: az }))}
                    placeholder="Choose an availability zone"
                  />
                </FormField>
                <FormField label="Subnets" description="Choose the subnets that you want to add. The list includes the subnets in the selected Availability Zones.">
                  <MultiValueSelect values={subnetIds} onChange={setSubnetIds} options={vpcSubnets.filter((subnet) => azs.includes(subnet.az)).map((subnet) => subnetOption(sim, subnet))} placeholder="Select subnets" />
                </FormField>
                {publics.length > 0 && (
                  <Alert type="warning" header="Public subnets selected">
                    {publics.join(", ")} {publics.length === 1 ? "is a public subnet" : "are public subnets"}: {publics.length === 1 ? "its" : "their"} route table sends traffic to an internet gateway. Databases belong in private subnets.
                  </Alert>
                )}
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}
