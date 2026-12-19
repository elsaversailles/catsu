"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  addOrigin,
  addObjectReplication,
  CONFLICT_LABELS,
  createCosmosAccount,
  createFrontDoorProfile,
  createInitialMultiRegionState,
  createOriginGroup,
  createRoute,
  createStorageAccount,
  defaultCosmosInput,
  defaultFrontDoorInput,
  defaultOriginGroupInput,
  defaultRouteInput,
  defaultStorageInput,
  findCosmos,
  findFrontDoor,
  findStorage,
  isGeoRedundant,
  LAB_ENDPOINT,
  LAB_ORIGIN_GROUP,
  multiRegionAppAzureProjectResources,
  multiRegionAppAzureTasks,
  originHealth,
  REDUNDANCY_LABELS,
  refreshGameDay,
  regionLabel,
  REGIONS,
  regionsServed,
  resourceId,
  restoreRegion,
  runTrafficTest,
  startGameDay,
  SUBSCRIPTION,
  trafficRunOk,
  updateCosmosGlobal,
  updateHealthProbe,
  updateOrigin,
  updateStorageRedundancy,
  validateCreateCosmos,
  validateCreateFrontDoor,
  validateCreateStorage,
  type ConflictResolution,
  type CosmosAccount,
  type CosmosGlobalInput,
  type CreateCosmosInput,
  type CreateFrontDoorInput,
  type CreateOriginGroupInput,
  type CreateRouteInput,
  type CreateStorageInput,
  type FdHealthProbe,
  type FdOrigin,
  type FdOriginGroup,
  type FdRoute,
  type FrontDoorProfile,
  type FrontDoorTier,
  type MultiRegionState,
  type OriginInput,
  type Region,
  type SimResult,
  type StorageAccount,
  type StorageRedundancy,
} from "@/lib/console/wave3/multi-region-app-azure-sim";
import type { NavGroup } from "../console-shell";
import { Modal } from "../dialogs";
import { GridIcon, NetworkGlyph, PlayIcon, PlusIcon, RefreshIcon, StorageGlyph, TableGlyph } from "../icons";
import {
  AzureCreateWizard,
  Checkbox,
  Command,
  CommandBar,
  DataTable,
  DeploymentComplete,
  DetailsCard,
  LabConsoleFrame,
  nowIso,
  PageHeading,
  RadioCards,
  ResourceHeader,
  RowLink,
  Select,
  StatusIndicator,
  Toggle,
  useConsole,
  useLabState,
} from "../kit";
import { Breadcrumbs, FormSection } from "../page-parts";
import { Alert, Button, Card, Field, KeyValue, StatusPill, TextInput } from "../ui";

type CosmosPage = "overview" | "activity" | "global";
type StoragePage = "overview" | "activity" | "configuration" | "object-replication";
type FdPage = "overview" | "frontend-manager" | "origin-groups" | "origins" | "health-probes" | "routes" | "activity";

type View =
  | { name: "home" }
  | { name: "cosmos-list" }
  | { name: "cosmos-create" }
  | { name: "cosmos-deployment"; account: string; deploymentName: string }
  | { name: "cosmos-account"; account: string; page: CosmosPage }
  | { name: "storage-list" }
  | { name: "storage-create" }
  | { name: "storage-deployment"; account: string; deploymentName: string }
  | { name: "storage-account"; account: string; page: StoragePage }
  | { name: "fd-list" }
  | { name: "fd-create" }
  | { name: "fd-deployment"; profile: string; deploymentName: string }
  | { name: "fd"; profile: string; page: FdPage }
  | { name: "fd-og-create"; profile: string }
  | { name: "fd-og-detail"; profile: string; group: string }
  | { name: "fd-route-create"; profile: string };

type Area = "home" | "cosmos" | "storage" | "fd";

type Dialog =
  | { kind: "origin"; profile: string; group: string; origin: FdOrigin | null }
  | null;

type Go = (view: View) => void;
type Run = (result: SimResult, success?: string, next?: View) => string | null;

const COSMOS_TYPE = "Azure Cosmos DB account";
const STORAGE_TYPE = "Storage account";
const FD_TYPE = "Front Door and CDN profile";

const COSMOS_PAGE_LABEL: Record<CosmosPage, string | null> = { overview: null, activity: "Activity log", global: "Replicate data globally" };
const STORAGE_PAGE_LABEL: Record<StoragePage, string | null> = {
  overview: null,
  activity: "Activity log",
  configuration: "Configuration",
  "object-replication": "Object replication",
};
const FD_PAGE_LABEL: Record<FdPage, string | null> = {
  overview: null,
  activity: "Activity log",
  "frontend-manager": "Frontend manager",
  "origin-groups": "Origin groups",
  origins: "Origins",
  "health-probes": "Health probes",
  routes: "Routes",
};

function areaOf(view: View): Area {
  switch (view.name) {
    case "home":
      return "home";
    case "cosmos-list":
    case "cosmos-create":
    case "cosmos-deployment":
    case "cosmos-account":
      return "cosmos";
    case "storage-list":
    case "storage-create":
    case "storage-deployment":
    case "storage-account":
      return "storage";
    default:
      return "fd";
  }
}

const deploymentNameFor = (iso: string) => `Microsoft.Deployment-${iso.slice(0, 19).replace(/\D/g, "")}`;
const endpointUrl = (hostName: string) => `https://${hostName}`;
const rtoLabel = (seconds: number) => (seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`);
const hostFor = (name: string) => `${name}.azurewebsites.net`;

export function MultiRegionAppAzureConsole() {
  const [sim, setSim] = useLabState(createInitialMultiRegionState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>(
    { name: "fd-list" },
    {
      entries: {
        "front-door": { name: "fd-list" },
        cosmos: { name: "cosmos-list" },
        storage: { name: "storage-list" },
      },
      isHome: (view) => view.name === "home",
    },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => multiRegionAppAzureTasks(sim), [sim]);

  const run: Run = (result, success, next) => {
    if (!result.ok) {
      return result.error;
    }
    setSim(result.state);
    if (next) {
      go(next, success ? { kind: "success", message: success } : null);
    } else {
      setFlash(success ? { kind: "success", message: success } : null);
    }
    return null;
  };

  /** Runs an action from a button, showing simulator teaching errors as a flash. */
  function act(result: SimResult, success?: string) {
    const error = run(result, success);
    if (error) {
      setFlash({ kind: "error", message: error });
    }
  }

  const area = areaOf(view);
  const profile = "profile" in view ? findFrontDoor(sim, view.profile) : undefined;
  const cosmos = view.name === "cosmos-account" ? findCosmos(sim, view.account) : undefined;
  const storage = view.name === "storage-account" ? findStorage(sim, view.account) : undefined;
  const group = view.name === "fd-og-detail" ? profile?.originGroups.find((item) => item.name === view.group) : undefined;

  const homeItem = { label: "Home", onSelect: () => go({ name: "home" }) };
  const serviceItems = [
    { label: "Azure Front Door", onSelect: () => go({ name: "fd-list" }) },
    { label: "Azure Cosmos DB", onSelect: () => go({ name: "cosmos-list" }) },
    { label: "Storage accounts", onSelect: () => go({ name: "storage-list" }) },
  ];

  const fdNav = (current: FdPage | "og-create" | "og-detail" | "route-create"): NavGroup[] => [
    {
      label: "",
      items: [
        { label: "Overview", active: current === "overview", onSelect: () => profile && go({ name: "fd", profile: profile.name, page: "overview" }) },
        { label: "Activity log", active: current === "activity", onSelect: () => profile && go({ name: "fd", profile: profile.name, page: "activity" }) },
        { label: "Access control (IAM)" },
        { label: "Tags" },
        {
          label: "Frontend manager",
          active: current === "frontend-manager",
          onSelect: () => profile && go({ name: "fd", profile: profile.name, page: "frontend-manager" }),
        },
      ],
    },
    {
      label: "Settings",
      items: [
        {
          label: "Origin groups",
          active: current === "origin-groups" || current === "og-create" || current === "og-detail",
          onSelect: () => profile && go({ name: "fd", profile: profile.name, page: "origin-groups" }),
        },
        { label: "Origins", active: current === "origins", onSelect: () => profile && go({ name: "fd", profile: profile.name, page: "origins" }) },
        {
          label: "Health probes",
          active: current === "health-probes",
          onSelect: () => profile && go({ name: "fd", profile: profile.name, page: "health-probes" }),
        },
        { label: "Routes", active: current === "routes" || current === "route-create", onSelect: () => profile && go({ name: "fd", profile: profile.name, page: "routes" }) },
      ],
    },
    { label: "Monitoring", items: [{ label: "Metrics" }, { label: "Alerts" }, { label: "Diagnostic settings" }] },
    {
      label: "Navigate",
      items: [
        { label: "All Front Door profiles", onSelect: () => go({ name: "fd-list" }) },
        homeItem,
      ],
    },
  ];

  let navTitle = "Home";
  let productLabel = "Home";
  let productIcon: ReactNode = <GridIcon width={14} height={14} />;
  let regionText = "Global";
  let navGroups: NavGroup[] = [];

  if (area === "cosmos") {
    productLabel = "Azure Cosmos DB";
    productIcon = <TableGlyph width={14} height={14} />;
    regionText = cosmos ? regionLabel(cosmos.location) : "Global";
    navTitle = cosmos ? cosmos.name : "Azure Cosmos DB";
    navGroups = cosmos
      ? [
          {
            label: "",
            items: [
              { label: "Overview", active: view.name === "cosmos-account" && view.page === "overview", onSelect: () => go({ name: "cosmos-account", account: cosmos.name, page: "overview" }) },
              { label: "Activity log", active: view.name === "cosmos-account" && view.page === "activity", onSelect: () => go({ name: "cosmos-account", account: cosmos.name, page: "activity" }) },
              { label: "Access control (IAM)" },
              { label: "Tags" },
              { label: "Data Explorer" },
            ],
          },
          {
            label: "Settings",
            items: [
              {
                label: "Replicate data globally",
                active: view.name === "cosmos-account" && view.page === "global",
                onSelect: () => go({ name: "cosmos-account", account: cosmos.name, page: "global" }),
              },
              {
                label: "Default consistency",
                active: view.name === "cosmos-account" && view.page === "global",
                onSelect: () => go({ name: "cosmos-account", account: cosmos.name, page: "global" }),
              },
              { label: "Backup & Restore" },
              { label: "Networking" },
              { label: "Keys" },
            ],
          },
          {
            label: "Navigate",
            items: [
              { label: "All Azure Cosmos DB accounts", onSelect: () => go({ name: "cosmos-list" }) },
              ...serviceItems.filter((item) => item.label !== "Azure Cosmos DB"),
              homeItem,
            ],
          },
        ]
      : [
          { label: "Services", items: serviceItems.map((item) => ({ ...item, active: item.label === "Azure Cosmos DB" })) },
          { label: "Navigate", items: [{ label: "All Azure Cosmos DB accounts", onSelect: () => go({ name: "cosmos-list" }) }, homeItem] },
        ];
  } else if (area === "storage") {
    productLabel = "Storage accounts";
    productIcon = <StorageGlyph width={14} height={14} />;
    regionText = storage ? regionLabel(storage.location) : "Global";
    navTitle = storage ? storage.name : "Storage accounts";
    navGroups = storage
      ? [
          {
            label: "",
            items: [
              { label: "Overview", active: view.name === "storage-account" && view.page === "overview", onSelect: () => go({ name: "storage-account", account: storage.name, page: "overview" }) },
              { label: "Activity log", active: view.name === "storage-account" && view.page === "activity", onSelect: () => go({ name: "storage-account", account: storage.name, page: "activity" }) },
              { label: "Access control (IAM)" },
              { label: "Tags" },
              { label: "Data storage" },
            ],
          },
          {
            label: "Data management",
            items: [
              {
                label: "Redundancy",
                active: view.name === "storage-account" && view.page === "configuration",
                onSelect: () => go({ name: "storage-account", account: storage.name, page: "configuration" }),
              },
              {
                label: "Object replication",
                active: view.name === "storage-account" && view.page === "object-replication",
                onSelect: () => go({ name: "storage-account", account: storage.name, page: "object-replication" }),
              },
              { label: "Blob inventory" },
              { label: "Lifecycle management" },
            ],
          },
          { label: "Settings", items: [{ label: "Configuration", active: view.name === "storage-account" && view.page === "configuration", onSelect: () => go({ name: "storage-account", account: storage.name, page: "configuration" }) }, { label: "Encryption" }, { label: "Networking" }] },
          {
            label: "Navigate",
            items: [
              { label: "All storage accounts", onSelect: () => go({ name: "storage-list" }) },
              ...serviceItems.filter((item) => item.label !== "Storage accounts"),
              homeItem,
            ],
          },
        ]
      : [
          { label: "Services", items: serviceItems.map((item) => ({ ...item, active: item.label === "Storage accounts" })) },
          { label: "Navigate", items: [{ label: "All storage accounts", onSelect: () => go({ name: "storage-list" }) }, homeItem] },
        ];
  } else if (area === "fd") {
    productLabel = "Azure Front Door";
    productIcon = <NetworkGlyph width={14} height={14} />;
    regionText = "Global";
    navTitle = profile ? profile.name : "Azure Front Door";
    const current: FdPage | "og-create" | "og-detail" | "route-create" =
      view.name === "fd"
        ? view.page
        : view.name === "fd-og-create"
          ? "og-create"
          : view.name === "fd-og-detail"
            ? "og-detail"
            : view.name === "fd-route-create"
              ? "route-create"
              : "overview";
    navGroups = profile
      ? fdNav(current)
      : [
          {
            label: "",
            items: [
              { label: "Overview", active: true, onSelect: () => go({ name: "fd-list" }) },
              { label: "Frontend manager", onSelect: () => go({ name: "fd-create" }) },
              { label: "Origin groups", onSelect: () => go({ name: "fd-create" }) },
              { label: "Origins", onSelect: () => go({ name: "fd-create" }) },
              { label: "Health probes", onSelect: () => go({ name: "fd-create" }) },
            ],
          },
          { label: "Services", items: serviceItems.map((item) => ({ ...item, active: item.label === "Azure Front Door" })) },
          { label: "Navigate", items: [homeItem] },
        ];
  }

  let content: ReactNode;
  if (view.name === "home") {
    content = <HomeView go={go} />;
  } else if (view.name === "cosmos-list") {
    content = <CosmosListView sim={sim} go={go} />;
  } else if (view.name === "cosmos-create") {
    content = (
      <CosmosCreateView
        sim={sim}
        go={go}
        onCreate={(input) => {
          const now = nowIso();
          return run(createCosmosAccount(sim, input, now), undefined, {
            name: "cosmos-deployment",
            account: input.name.trim(),
            deploymentName: deploymentNameFor(now),
          });
        }}
      />
    );
  } else if (view.name === "cosmos-deployment") {
    content = (
      <DeploymentComplete
        deploymentName={view.deploymentName}
        resourceGroup={RESOURCE_GROUP_LABEL}
        subscription={SUBSCRIPTION}
        resources={[{ name: view.account, type: "Microsoft.DocumentDB/databaseAccounts" }]}
        onOpen={() => go({ name: "cosmos-account", account: view.account, page: "overview" })}
      />
    );
  } else if (view.name === "cosmos-account" && cosmos) {
    content = (
      <CosmosAccountView
        sim={sim}
        account={cosmos}
        page={view.page}
        go={go}
        onSave={(input) => act(updateCosmosGlobal(sim, cosmos.name, input), `Successfully updated global distribution for ${cosmos.name}.`)}
      />
    );
  } else if (view.name === "storage-list") {
    content = <StorageListView sim={sim} go={go} />;
  } else if (view.name === "storage-create") {
    content = (
      <StorageCreateView
        sim={sim}
        go={go}
        onCreate={(input) => {
          const now = nowIso();
          return run(createStorageAccount(sim, input, now), undefined, {
            name: "storage-deployment",
            account: input.name.trim(),
            deploymentName: deploymentNameFor(now),
          });
        }}
      />
    );
  } else if (view.name === "storage-deployment") {
    content = (
      <DeploymentComplete
        deploymentName={view.deploymentName}
        resourceGroup={RESOURCE_GROUP_LABEL}
        subscription={SUBSCRIPTION}
        resources={[{ name: view.account, type: "Microsoft.Storage/storageAccounts" }]}
        onOpen={() => go({ name: "storage-account", account: view.account, page: "overview" })}
      />
    );
  } else if (view.name === "storage-account" && storage) {
    content = (
      <StorageAccountView
        account={storage}
        page={view.page}
        go={go}
        onRedundancy={(redundancy) => act(updateStorageRedundancy(sim, storage.name, redundancy), `Successfully updated ${storage.name} to ${REDUNDANCY_LABELS[redundancy]}.`)}
        onObjectReplication={() => act(addObjectReplication(sim, storage.name), `Object replication is enabled from ${storage.name} to its paired region.`)}
      />
    );
  } else if (view.name === "fd-list") {
    content = <FrontDoorListView sim={sim} go={go} />;
  } else if (view.name === "fd-create") {
    content = (
      <FrontDoorCreateView
        sim={sim}
        go={go}
        onCreate={(input) => {
          const now = nowIso();
          return run(createFrontDoorProfile(sim, input, now), undefined, {
            name: "fd-deployment",
            profile: input.name.trim(),
            deploymentName: deploymentNameFor(now),
          });
        }}
      />
    );
  } else if (view.name === "fd-deployment") {
    const created = findFrontDoor(sim, view.profile);
    content = (
      <DeploymentComplete
        deploymentName={view.deploymentName}
        resourceGroup={RESOURCE_GROUP_LABEL}
        subscription={SUBSCRIPTION}
        resources={[
          { name: view.profile, type: "Microsoft.Cdn/profiles" },
          { name: created?.endpoint.hostName ?? LAB_ENDPOINT, type: "Microsoft.Cdn/profiles/afdEndpoints" },
        ]}
        onOpen={() => go({ name: "fd", profile: view.profile, page: "overview" })}
      />
    );
  } else if (view.name === "fd-og-create" && profile) {
    content = (
      <OriginGroupCreateView
        profile={profile}
        onCancel={() => go({ name: "fd", profile: profile.name, page: "origin-groups" })}
        onCreate={(input) => {
          const error = run(createOriginGroup(sim, profile.name, input), `Successfully created origin group ${input.name.trim()}.`, {
            name: "fd",
            profile: profile.name,
            page: "origin-groups",
          });
          return error;
        }}
      />
    );
  } else if (view.name === "fd-og-detail" && profile && group) {
    content = (
      <OriginGroupDetailView
        profile={profile}
        group={group}
        go={go}
        onAddOrigin={() => setDialog({ kind: "origin", profile: profile.name, group: group.name, origin: null })}
        onEditOrigin={(origin) => setDialog({ kind: "origin", profile: profile.name, group: group.name, origin })}
        onSaveProbe={(probe) => act(updateHealthProbe(sim, profile.name, group.name, probe), `Successfully updated health probes for ${group.name}.`)}
      />
    );
  } else if (view.name === "fd-route-create" && profile) {
    content = (
      <RouteCreateView
        profile={profile}
        onCancel={() => go({ name: "fd", profile: profile.name, page: "routes" })}
        onCreate={(input) =>
          run(createRoute(sim, profile.name, input), `Successfully created route ${input.name.trim()}.`, {
            name: "fd",
            profile: profile.name,
            page: "routes",
          })
        }
      />
    );
  } else if (view.name === "fd" && profile) {
    content = (
      <FrontDoorView
        sim={sim}
        profile={profile}
        page={view.page}
        go={go}
        onRunTest={() => act(runTrafficTest(sim, profile.name, nowIso()))}
        onStartGameDay={() => act(startGameDay(sim, nowIso()), "Game day started. Choose Refresh to collect the health probe results.")}
        onRefresh={() => act(refreshGameDay(sim, nowIso()), "Health probes refreshed. East US is Unhealthy and Front Door moved traffic to West Europe.")}
        onRestore={() => act(restoreRegion(sim, nowIso()), "East US is healthy again. The recovery report is ready.")}
        onAddOrigin={(groupName) => setDialog({ kind: "origin", profile: profile.name, group: groupName, origin: null })}
        onEditOrigin={(groupName, origin) => setDialog({ kind: "origin", profile: profile.name, group: groupName, origin })}
        onSaveProbe={(groupName, probe) => act(updateHealthProbe(sim, profile.name, groupName, probe), `Successfully updated health probes for ${groupName}.`)}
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

  return (
    <LabConsoleFrame
      labId="multi-region-app"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel={productLabel}
      productIcon={productIcon}
      navTitle={navTitle}
      regionLabel={regionText}
      navGroups={navGroups}
      resources={() => multiRegionAppAzureProjectResources(sim)}
    >
      {content}
      {dialog?.kind === "origin" && (
        <OriginDialog
          profile={dialog.profile}
          group={dialog.group}
          origin={dialog.origin}
          onClose={() => setDialog(null)}
          onSave={(input) => {
            const result = dialog.origin
              ? updateOrigin(sim, dialog.profile, dialog.group, dialog.origin.name, input)
              : addOrigin(sim, dialog.profile, dialog.group, input);
            const error = run(result, dialog.origin ? `Successfully updated origin ${input.name}.` : `Successfully added origin ${input.name}.`);
            if (error) {
              return error;
            }
            setDialog(null);
            return null;
          }}
        />
      )}
    </LabConsoleFrame>
  );
}

const RESOURCE_GROUP_LABEL = "rg-global-shop";

/* ---------------------------------------------------------------------- */
/* Home                                                                   */
/* ---------------------------------------------------------------------- */

function HomeView({ go }: { go: Go }) {
  const cards = [
    { title: "Azure Front Door", body: "Global entry point, origin groups, health probes and traffic tests.", view: { name: "fd-list" } as View },
    { title: "Azure Cosmos DB", body: "NoSQL account with multi-region writes and conflict resolution.", view: { name: "cosmos-list" } as View },
    { title: "Storage accounts", body: "Geo-redundant storage for the shop's assets.", view: { name: "storage-list" } as View },
  ];
  return (
    <div>
      <PageHeading title="Home" description="Open a service to build the multi-Region shop." />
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
/* Cosmos DB                                                              */
/* ---------------------------------------------------------------------- */

function CosmosListView({ sim, go }: { sim: MultiRegionState; go: Go }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <div>
      <Breadcrumbs items={[{ label: "Home", onClick: () => go({ name: "home" }) }, { label: "Azure Cosmos DB" }]} />
      <PageHeading title="Azure Cosmos DB" description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" icon={<PlusIcon width={14} height={14} />} onClick={() => go({ name: "cosmos-create" })} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => setSelected([])} />
        <Command label="Manage view" />
        <Command label="Delete" disabled />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Azure Cosmos DB accounts"
        rows={sim.cosmosAccounts}
        rowKey={(account) => account.name}
        selectable
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No Azure Cosmos DB accounts to display"
        emptyBody="Create a NoSQL account, then replicate it to a second Region for the order data."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "cosmos-create" })}>
            Create Azure Cosmos DB account
          </Button>
        }
        columns={[
          {
            header: "Name",
            text: (account) => account.name,
            cell: (account) => (
              <RowLink onClick={() => go({ name: "cosmos-account", account: account.name, page: "overview" })}>{account.name}</RowLink>
            ),
          },
          { header: "API", cell: () => "NoSQL" },
          { header: "Resource group", text: (account) => account.resourceGroup, cell: (account) => account.resourceGroup },
          { header: "Location", text: (account) => regionLabel(account.location), cell: (account) => regionLabel(account.location) },
          { header: "Status", cell: () => <StatusPill tone="on">Online</StatusPill> },
        ]}
      />
    </div>
  );
}

type CosmosTab = "basics" | "global" | "review";

function CosmosCreateView({ sim, go, onCreate }: { sim: MultiRegionState; go: Go; onCreate: (input: CreateCosmosInput) => string | null }) {
  const [tab, setTab] = useState<CosmosTab>("basics");
  const [input, setInput] = useState<CreateCosmosInput>(defaultCosmosInput);
  const [regionToAdd, setRegionToAdd] = useState<Region>("westeurope");
  const [showErrors, setShowErrors] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateCreateCosmos(sim, input);
  const nameError = errors.find(([label]) => label === "Basics > Account name")?.[1] ?? null;
  const valid = errors.every(([, error]) => !error);
  const available = REGIONS.filter((region) => !input.regions.includes(region.value));
  const addRegion = () => {
    const region = available.some((item) => item.value === regionToAdd) ? regionToAdd : available[0]?.value;
    if (!region) return;
    setInput({ ...input, regions: [...input.regions, region] });
    const next = REGIONS.find((item) => item.value !== region && !input.regions.includes(item.value) && item.value !== region);
    if (next) setRegionToAdd(next.value);
  };
  const cancel = () => go({ name: "cosmos-list" });

  return (
    <AzureCreateWizard<CosmosTab>
      title="Create Azure Cosmos DB Account - Azure Cosmos DB for NoSQL"
      breadcrumbs={[
        { label: "Home", onClick: () => go({ name: "home" }) },
        { label: "Azure Cosmos DB", onClick: cancel },
        { label: "Create Azure Cosmos DB Account - NoSQL" },
      ]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "global", label: "Global Distribution", enabled: true },
        { id: "networking", label: "Networking", enabled: false },
        { id: "backup", label: "Backup Policy", enabled: false },
        { id: "encryption", label: "Encryption", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={(next) => {
        if (next === "review") setShowErrors(true);
        setTab(next);
      }}
      valid={valid}
      onCancel={cancel}
      onCreate={() => setSubmitError(onCreate(input))}
    >
      {submitError && <Alert kind="error">{submitError}</Alert>}
      {tab === "basics" && (
        <>
          <FormSection title="Project Details" description="Select the subscription and resource group for the account.">
            <Field id="cosmos-subscription" label="Subscription">
              <Select id="cosmos-subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
            </Field>
            <Field id="cosmos-rg" label="Resource Group">
              <Select id="cosmos-rg" value={input.resourceGroup} onChange={(resourceGroup) => setInput({ ...input, resourceGroup })} options={sim.resourceGroups.map((group) => ({ value: group, label: group }))} />
            </Field>
          </FormSection>
          <FormSection title="Instance Details">
            <Field id="cosmos-api" label="API" description="The API cannot be changed after the account is created.">
              <TextInput id="cosmos-api" value="Azure Cosmos DB for NoSQL" disabled readOnly />
            </Field>
            <Field
              id="cosmos-name"
              label="Account Name"
              description="3 to 44 characters: lowercase letters, numbers and hyphens. The name becomes part of the account URI, so it must be unique across Azure."
              error={input.name.trim() || showErrors ? nameError : null}
            >
              <TextInput
                id="cosmos-name"
                value={input.name}
                onChange={(event) => {
                  setInput({ ...input, name: event.target.value });
                  setSubmitError(null);
                }}
                placeholder="cosmos-shop-yourname"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(nameError && (input.name.trim() || showErrors))}
              />
            </Field>
            <Field id="cosmos-location" label="Location" description="The primary Region. Add a second Region on Global Distribution.">
              <Select
                id="cosmos-location"
                value={input.location}
                onChange={(location) => setInput({ ...input, location: location as Region })}
                options={REGIONS.map((region) => ({ value: region.value, label: region.label }))}
              />
            </Field>
            <RadioCards
              legend="Capacity mode"
              name="cosmos-capacity"
              value={input.capacityMode}
              onChange={(capacityMode) => setInput({ ...input, capacityMode })}
              options={[
                { value: "provisioned", label: "Provisioned throughput", description: "You reserve request units per second (RU/s). Best for steady traffic." },
                { value: "serverless", label: "Serverless", description: "You pay per operation. Best for light or occasional traffic." },
              ]}
            />
          </FormSection>
        </>
      )}
      {tab === "global" && (
        <FormSection
          title="Global Distribution"
          description="Replicate data globally adds a copy of the account in another Region. Multi-region writes let both Regions accept orders at the same time."
        >
          <div>
            <h3 className="text-[13px] font-semibold">Regions</h3>
            <ul className="mt-2 space-y-1.5">
              {input.regions.map((region) => (
                <li key={region} className="flex items-center gap-3 rounded-md border border-[#d7e2f2] px-3 py-2 text-[13px]">
                  <span className="font-medium">{regionLabel(region)}</span>
                  {region === input.location && <StatusPill tone="neutral">Primary</StatusPill>}
                  {region !== input.location && (
                    <Button
                      variant="link"
                      className="ml-auto"
                      onClick={() => setInput({ ...input, regions: input.regions.filter((item) => item !== region) })}
                      aria-label={`Remove ${regionLabel(region)}`}
                    >
                      Remove
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Field id="cosmos-add-region" label="Region to add">
              <Select
                id="cosmos-add-region"
                value={regionToAdd}
                onChange={(region) => setRegionToAdd(region as Region)}
                options={available.map((region) => ({ value: region.value, label: region.label }))}
              />
            </Field>
            <Button onClick={addRegion} disabled={available.length === 0}>
              Add region
            </Button>
          </div>
          <Toggle
            label="Multi-region writes"
            checked={input.multiRegionWrites}
            onChange={(multiRegionWrites) => setInput({ ...input, multiRegionWrites })}
          />
          <Toggle
            label="Automatic failover"
            checked={input.automaticFailover}
            onChange={(automaticFailover) => setInput({ ...input, automaticFailover })}
          />
          <Field id="cosmos-consistency" label="Default consistency" description="Session consistency keeps a shopper's reads consistent with their own writes.">
            <Select
              id="cosmos-consistency"
              value={input.defaultConsistency}
              onChange={(defaultConsistency) => setInput({ ...input, defaultConsistency: defaultConsistency as CreateCosmosInput["defaultConsistency"] })}
              options={["Strong", "Bounded staleness", "Session", "Consistent prefix", "Eventual"].map((level) => ({ value: level, label: level }))}
            />
          </Field>
          <RadioCards<ConflictResolution>
            legend="Conflict resolution"
            name="cosmos-conflict"
            value={input.conflictResolution}
            onChange={(conflictResolution) => setInput({ ...input, conflictResolution })}
            options={[
              { value: "LastWriterWins", label: "Last Writer Wins", description: "The write with the latest timestamp wins, using the _ts path by default." },
              { value: "Custom", label: "Custom (stored procedure)", description: "Your stored procedure decides how to merge conflicting writes." },
            ]}
          />
        </FormSection>
      )}
      {tab === "review" && (
        <DetailsCard
          title="Review + create"
          items={[
            { label: "Account name", value: input.name || "Not set" },
            { label: "API", value: "Azure Cosmos DB for NoSQL" },
            { label: "Primary location", value: regionLabel(input.location) },
            { label: "Regions", value: input.regions.map(regionLabel).join(", ") },
            { label: "Capacity mode", value: input.capacityMode === "serverless" ? "Serverless" : "Provisioned throughput" },
            { label: "Multi-region writes", value: input.multiRegionWrites ? "Enabled" : "Disabled" },
            { label: "Automatic failover", value: input.automaticFailover ? "Enabled" : "Disabled" },
            { label: "Default consistency", value: input.defaultConsistency },
            { label: "Conflict resolution", value: CONFLICT_LABELS[input.conflictResolution] },
          ]}
        />
      )}
    </AzureCreateWizard>
  );
}

function CosmosAccountView({
  sim,
  account,
  page,
  go,
  onSave,
}: {
  sim: MultiRegionState;
  account: CosmosAccount;
  page: CosmosPage;
  go: Go;
  onSave: (input: CosmosGlobalInput) => void;
}) {
  const [regions, setRegions] = useState<Region[]>(account.regions);
  const [multiRegionWrites, setMultiRegionWrites] = useState(account.multiRegionWrites);
  const [automaticFailover, setAutomaticFailover] = useState(account.automaticFailover);
  const [consistency, setConsistency] = useState(account.defaultConsistency);
  const [conflict, setConflict] = useState<ConflictResolution>(account.conflictResolution);
  const [regionToAdd, setRegionToAdd] = useState<Region>("westeurope");
  const available = REGIONS.filter((region) => !regions.includes(region.value));
  const title = page === "overview" ? account.name : `${account.name} | ${COSMOS_PAGE_LABEL[page]}`;
  return (
    <div>
      <ResourceHeader
        title={title}
        subtitle={COSMOS_TYPE}
        icon={<TableGlyph width={20} height={20} />}
        crumbs={[
          { label: "Home", onClick: () => go({ name: "home" }) },
          { label: "Azure Cosmos DB", onClick: () => go({ name: "cosmos-list" }) },
          { label: account.name },
        ]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
            <Command label="Delete" disabled />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            columns={3}
            items={[
              { label: "Resource group", value: account.resourceGroup },
              { label: "Status", value: <StatusIndicator tone="ok">Online</StatusIndicator> },
              { label: "Location", value: regionLabel(account.location) },
              { label: "API", value: "Azure Cosmos DB for NoSQL" },
              { label: "Capacity mode", value: account.capacityMode === "serverless" ? "Serverless" : "Provisioned throughput" },
              { label: "URI", value: `https://${account.name}.documents.azure.com:443/` },
              { label: "Regions", value: account.regions.map(regionLabel).join(", ") },
              { label: "Multi-region writes", value: account.multiRegionWrites ? "Enabled" : "Disabled" },
              { label: "Default consistency", value: account.defaultConsistency },
              { label: "Automatic failover", value: account.automaticFailover ? "Enabled" : "Disabled" },
              { label: "Conflict resolution", value: CONFLICT_LABELS[account.conflictResolution] },
              { label: "Resource ID", value: <span className="font-mono text-[11px]">{resourceId("Microsoft.DocumentDB/databaseAccounts", account.name)}</span> },
            ]}
          />
        </>
      )}
      {page === "activity" && (
        <Card title="Activity log">
          <div className="border-t border-[#eef2f7] px-5 py-6 text-[13px] text-[#536780]">
            Create/Update Azure Cosmos DB account succeeded for {account.name} at {account.createdAt}.
          </div>
        </Card>
      )}
      {page === "global" && (
        <Card title="Replicate data globally" description="Add or remove Regions, and control how the account handles writes.">
          <div className="space-y-5 border-t border-[#eef2f7] px-5 py-5">
            <div>
              <h3 className="text-[13px] font-semibold">Regions</h3>
              <ul className="mt-2 space-y-1.5">
                {regions.map((region) => (
                  <li key={region} className="flex items-center gap-3 rounded-md border border-[#d7e2f2] px-3 py-2 text-[13px]">
                    <span className="font-medium">{regionLabel(region)}</span>
                    {region === account.location && <StatusPill tone="neutral">Primary</StatusPill>}
                    {region !== account.location && (
                      <Button
                        variant="link"
                        className="ml-auto"
                        onClick={() => setRegions(regions.filter((item) => item !== region))}
                        aria-label={`Remove ${regionLabel(region)}`}
                      >
                        Remove
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Field id="account-add-region" label="Region to add">
                <Select
                  id="account-add-region"
                  value={regionToAdd}
                  onChange={(region) => setRegionToAdd(region as Region)}
                  options={available.map((region) => ({ value: region.value, label: region.label }))}
                />
              </Field>
              <Button
                disabled={available.length === 0}
                onClick={() => {
                  const region = available.some((item) => item.value === regionToAdd) ? regionToAdd : available[0]?.value;
                  if (region) setRegions([...regions, region]);
                }}
              >
                Add region
              </Button>
            </div>
            <Toggle label="Multi-region writes" checked={multiRegionWrites} onChange={setMultiRegionWrites} />
            <Toggle label="Automatic failover" checked={automaticFailover} onChange={setAutomaticFailover} />
            <Field id="account-consistency" label="Default consistency">
              <Select
                id="account-consistency"
                value={consistency}
                onChange={(value) => setConsistency(value as CosmosAccount["defaultConsistency"])}
                options={["Strong", "Bounded staleness", "Session", "Consistent prefix", "Eventual"].map((level) => ({ value: level, label: level }))}
              />
            </Field>
            <RadioCards<ConflictResolution>
              legend="Conflict resolution"
              name="account-conflict"
              value={conflict}
              onChange={setConflict}
              options={[
                { value: "LastWriterWins", label: "Last Writer Wins", description: "The write with the latest timestamp wins, using the _ts path by default." },
                { value: "Custom", label: "Custom (stored procedure)", description: "Your stored procedure decides how to merge conflicting writes." },
              ]}
            />
            <div>
              <Button
                variant="primary"
                onClick={() => onSave({ regions, multiRegionWrites, automaticFailover, defaultConsistency: consistency, conflictResolution: conflict })}
              >
                Save
              </Button>
            </div>
          </div>
        </Card>
      )}
      <span className="sr-only">{sim.cosmosAccounts.length} accounts</span>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Storage                                                                */
/* ---------------------------------------------------------------------- */

function StorageListView({ sim, go }: { sim: MultiRegionState; go: Go }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <div>
      <Breadcrumbs items={[{ label: "Home", onClick: () => go({ name: "home" }) }, { label: "Storage accounts" }]} />
      <PageHeading title="Storage accounts" description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" icon={<PlusIcon width={14} height={14} />} onClick={() => go({ name: "storage-create" })} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => setSelected([])} />
        <Command label="Manage view" />
        <Command label="Delete" disabled />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Storage accounts"
        rows={sim.storageAccounts}
        rowKey={(account) => account.name}
        selectable
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No storage accounts to display"
        emptyBody="Create a storage account with geo-redundant replication for the shop's assets."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "storage-create" })}>
            Create storage account
          </Button>
        }
        columns={[
          {
            header: "Name",
            text: (account) => account.name,
            cell: (account) => (
              <RowLink onClick={() => go({ name: "storage-account", account: account.name, page: "overview" })}>{account.name}</RowLink>
            ),
          },
          { header: "Resource group", text: (account) => account.resourceGroup, cell: (account) => account.resourceGroup },
          { header: "Location", text: (account) => regionLabel(account.location), cell: (account) => regionLabel(account.location) },
          { header: "Replication", text: (account) => account.redundancy, cell: (account) => account.redundancy },
          { header: "Status", cell: () => <StatusPill tone="on">Available</StatusPill> },
        ]}
      />
    </div>
  );
}

type StorageTab = "basics" | "data" | "review";

function StorageCreateView({ sim, go, onCreate }: { sim: MultiRegionState; go: Go; onCreate: (input: CreateStorageInput) => string | null }) {
  const [tab, setTab] = useState<StorageTab>("basics");
  const [input, setInput] = useState<CreateStorageInput>(defaultStorageInput);
  const [showErrors, setShowErrors] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateCreateStorage(sim, input);
  const nameError = errors.find(([label]) => label === "Basics > Storage account name")?.[1] ?? null;
  const valid = errors.every(([, error]) => !error);
  const cancel = () => go({ name: "storage-list" });
  return (
    <AzureCreateWizard<StorageTab>
      title="Create a storage account"
      breadcrumbs={[
        { label: "Home", onClick: () => go({ name: "home" }) },
        { label: "Storage accounts", onClick: cancel },
        { label: "Create a storage account" },
      ]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "advanced", label: "Advanced", enabled: false },
        { id: "data", label: "Data protection", enabled: true },
        { id: "networking", label: "Networking", enabled: false },
        { id: "encryption", label: "Encryption", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={(next) => {
        if (next === "review") setShowErrors(true);
        setTab(next);
      }}
      valid={valid}
      onCancel={cancel}
      onCreate={() => setSubmitError(onCreate(input))}
    >
      {submitError && <Alert kind="error">{submitError}</Alert>}
      {tab === "basics" && (
        <>
          <FormSection title="Project details">
            <Field id="storage-subscription" label="Subscription">
              <Select id="storage-subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
            </Field>
            <Field id="storage-rg" label="Resource group">
              <Select id="storage-rg" value={input.resourceGroup} onChange={(resourceGroup) => setInput({ ...input, resourceGroup })} options={sim.resourceGroups.map((group) => ({ value: group, label: group }))} />
            </Field>
          </FormSection>
          <FormSection title="Instance details">
            <Field
              id="storage-name"
              label="Storage account name"
              description="3 to 24 lowercase letters and numbers. The name is global across Azure."
              error={input.name.trim() || showErrors ? nameError : null}
            >
              <TextInput
                id="storage-name"
                value={input.name}
                onChange={(event) => {
                  setInput({ ...input, name: event.target.value });
                  setSubmitError(null);
                }}
                placeholder="stglobalshop"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(nameError && (input.name.trim() || showErrors))}
              />
            </Field>
            <Field id="storage-region" label="Region">
              <Select
                id="storage-region"
                value={input.location}
                onChange={(location) => setInput({ ...input, location: location as Region })}
                options={REGIONS.map((region) => ({ value: region.value, label: region.label }))}
              />
            </Field>
            <Field id="storage-performance" label="Performance">
              <TextInput id="storage-performance" value="Standard" disabled readOnly />
            </Field>
            <RadioCards<StorageRedundancy>
              legend="Redundancy"
              name="storage-redundancy"
              value={input.redundancy}
              onChange={(redundancy) => setInput({ ...input, redundancy })}
              options={[
                { value: "LRS", label: "Locally-redundant storage (LRS)", description: "Three copies in one datacenter. No protection from a Region outage." },
                { value: "ZRS", label: "Zone-redundant storage (ZRS)", description: "Copies across availability zones in one Region." },
                { value: "GRS", label: "Geo-redundant storage (GRS)", description: "Copies to the paired Region, so data survives a Region outage." },
                { value: "GZRS", label: "Geo-zone-redundant storage (GZRS)", description: "Zone redundancy in the primary Region plus a copy in the paired Region." },
              ]}
            />
          </FormSection>
        </>
      )}
      {tab === "data" && (
        <FormSection title="Data protection" description="Recovery options for blobs in this account.">
          <Checkbox
            label="Enable object replication (simulated)"
            description="Copies block blobs from this account to the paired Region. Needs GRS or GZRS."
            checked={input.objectReplication}
            onChange={(objectReplication) => setInput({ ...input, objectReplication })}
          />
        </FormSection>
      )}
      {tab === "review" && (
        <DetailsCard
          title="Review + create"
          items={[
            { label: "Storage account name", value: input.name || "Not set" },
            { label: "Region", value: regionLabel(input.location) },
            { label: "Performance", value: "Standard" },
            { label: "Redundancy", value: REDUNDANCY_LABELS[input.redundancy] },
            { label: "Object replication", value: input.objectReplication ? "Enabled" : "Disabled" },
          ]}
        />
      )}
    </AzureCreateWizard>
  );
}

function StorageAccountView({
  account,
  page,
  go,
  onRedundancy,
  onObjectReplication,
}: {
  account: StorageAccount;
  page: StoragePage;
  go: Go;
  onRedundancy: (redundancy: StorageRedundancy) => void;
  onObjectReplication: () => void;
}) {
  const [redundancy, setRedundancy] = useState<StorageRedundancy>(account.redundancy);
  const title = page === "overview" ? account.name : `${account.name} | ${STORAGE_PAGE_LABEL[page]}`;
  return (
    <div>
      <ResourceHeader
        title={title}
        subtitle={STORAGE_TYPE}
        icon={<StorageGlyph width={20} height={20} />}
        crumbs={[
          { label: "Home", onClick: () => go({ name: "home" }) },
          { label: "Storage accounts", onClick: () => go({ name: "storage-list" }) },
          { label: account.name },
        ]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
            <Command label="Delete" disabled />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            columns={3}
            items={[
              { label: "Resource group", value: account.resourceGroup },
              { label: "Status", value: <StatusIndicator tone="ok">Available</StatusIndicator> },
              { label: "Location", value: regionLabel(account.location) },
              { label: "Performance", value: "Standard" },
              { label: "Replication", value: REDUNDANCY_LABELS[account.redundancy] },
              { label: "Account kind", value: "StorageV2 (general purpose v2)" },
              { label: "Primary endpoint", value: `https://${account.name}.blob.core.windows.net/` },
              { label: "Object replication", value: account.objectReplication ? "Enabled" : "Disabled" },
              { label: "Resource ID", value: <span className="font-mono text-[11px]">{resourceId("Microsoft.Storage/storageAccounts", account.name)}</span> },
            ]}
          />
        </>
      )}
      {page === "activity" && (
        <Card title="Activity log">
          <div className="border-t border-[#eef2f7] px-5 py-6 text-[13px] text-[#536780]">
            Create/Update Storage Account succeeded for {account.name} at {account.createdAt}.
          </div>
        </Card>
      )}
      {page === "configuration" && (
        <Card title="Configuration" description="Change the redundancy of the account. Geo-redundant options replicate to the paired Region.">
          <div className="space-y-4 border-t border-[#eef2f7] px-5 py-5">
            <Field id="storage-redundancy" label="Replication">
              <Select
                id="storage-redundancy"
                value={redundancy}
                onChange={(value) => setRedundancy(value as StorageRedundancy)}
                options={(Object.keys(REDUNDANCY_LABELS) as StorageRedundancy[]).map((value) => ({ value, label: REDUNDANCY_LABELS[value] }))}
              />
            </Field>
            <div>
              <Button variant="primary" onClick={() => onRedundancy(redundancy)}>
                Save
              </Button>
            </div>
          </div>
        </Card>
      )}
      {page === "object-replication" && (
        <Card title="Object replication" description="Object replication copies block blobs from this account to the paired Region.">
          <div className="space-y-4 border-t border-[#eef2f7] px-5 py-5">
            {account.objectReplication ? (
              <Alert kind="success" title="Object replication is enabled">
                New and changed block blobs replicate from {regionLabel(account.location)} to the paired Region.
              </Alert>
            ) : (
              <>
                <p className="text-[13px] leading-5 text-[#536780]">
                  {isGeoRedundant(account.redundancy)
                    ? "This account is geo-redundant. Add a replication policy to copy blobs to the paired Region."
                    : "Object replication needs GRS or GZRS. Change the account's replication on Configuration first."}
                </p>
                <Button variant="primary" onClick={onObjectReplication}>
                  Add replication policy (simulated)
                </Button>
              </>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Front Door list and create                                             */
/* ---------------------------------------------------------------------- */

function FrontDoorListView({ sim, go }: { sim: MultiRegionState; go: Go }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <div>
      <Breadcrumbs items={[{ label: "Home", onClick: () => go({ name: "home" }) }, { label: "Front Door and CDN profiles" }]} />
      <PageHeading title="Front Door and CDN profiles" description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" icon={<PlusIcon width={14} height={14} />} onClick={() => go({ name: "fd-create" })} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => setSelected([])} />
        <Command label="Manage view" />
        <Command label="Delete" disabled />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Front Door and CDN profiles"
        rows={sim.frontDoors}
        rowKey={(profile) => profile.name}
        selectable
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No Front Door profiles to display"
        emptyBody="Create a Front Door profile to route shoppers to the closest healthy Region."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "fd-create" })}>
            Create a Front Door profile
          </Button>
        }
        columns={[
          {
            header: "Name",
            text: (profile) => profile.name,
            cell: (profile) => (
              <RowLink onClick={() => go({ name: "fd", profile: profile.name, page: "overview" })}>{profile.name}</RowLink>
            ),
          },
          { header: "Tier", text: (profile) => profile.tier, cell: (profile) => profile.tier },
          {
            header: "Endpoint",
            text: (profile) => profile.endpoint.hostName,
            cell: (profile) => (
              <button
                type="button"
                className="text-[#2453d4] hover:underline"
                onClick={() => go({ name: "fd", profile: profile.name, page: "frontend-manager" })}
              >
                {profile.endpoint.hostName}
              </button>
            ),
          },
          { header: "Resource group", text: (profile) => profile.resourceGroup, cell: (profile) => profile.resourceGroup },
          { header: "Status", cell: () => <StatusPill tone="on">Active</StatusPill> },
        ]}
      />
    </div>
  );
}

function FrontDoorCreateView({ sim, go, onCreate }: { sim: MultiRegionState; go: Go; onCreate: (input: CreateFrontDoorInput) => string | null }) {
  const [tab, setTab] = useState<"basics" | "review">("basics");
  const [input, setInput] = useState<CreateFrontDoorInput>(defaultFrontDoorInput);
  const [showErrors, setShowErrors] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateCreateFrontDoor(sim, input);
  const nameError = errors.find(([label]) => label === "Basics > Name")?.[1] ?? null;
  const hostError = errors.find(([label]) => label === "Basics > Endpoint hostname")?.[1] ?? null;
  const valid = errors.every(([, error]) => !error);
  const cancel = () => go({ name: "fd-list" });
  return (
    <AzureCreateWizard<"basics" | "review">
      title="Create a Front Door profile"
      breadcrumbs={[
        { label: "Home", onClick: () => go({ name: "home" }) },
        { label: "Front Door and CDN profiles", onClick: cancel },
        { label: "Create a Front Door profile" },
      ]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={(next) => {
        if (next === "review") setShowErrors(true);
        setTab(next);
      }}
      valid={valid}
      onCancel={cancel}
      onCreate={() => setSubmitError(onCreate(input))}
    >
      {submitError && <Alert kind="error">{submitError}</Alert>}
      {tab === "basics" && (
        <>
          <FormSection title="Project details">
            <Field id="fd-subscription" label="Subscription">
              <Select id="fd-subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
            </Field>
            <Field id="fd-rg" label="Resource group">
              <Select id="fd-rg" value={input.resourceGroup} onChange={(resourceGroup) => setInput({ ...input, resourceGroup })} options={[{ value: RESOURCE_GROUP_LABEL, label: RESOURCE_GROUP_LABEL }]} />
            </Field>
          </FormSection>
          <FormSection title="Profile details">
            <Field id="fd-name" label="Name" error={input.name.trim() || showErrors ? nameError : null}>
              <TextInput
                id="fd-name"
                value={input.name}
                onChange={(event) => {
                  setInput({ ...input, name: event.target.value });
                  setSubmitError(null);
                }}
                placeholder="fd-global-shop"
                autoComplete="off"
                aria-invalid={Boolean(nameError && (input.name.trim() || showErrors))}
              />
            </Field>
            <RadioCards<FrontDoorTier>
              legend="Tier"
              name="fd-tier"
              value={input.tier}
              onChange={(tier) => setInput({ ...input, tier })}
              options={[
                { value: "Standard", label: "Standard", description: "Static and dynamic content delivery, origin groups, health probes and rules." },
                { value: "Premium", label: "Premium", description: "Standard features plus Private Link origins, bot protection and advanced WAF." },
              ]}
            />
            <Field
              id="fd-endpoint"
              label="Endpoint hostname"
              description="The global hostname shoppers use. Front Door creates an endpoint with this name in the profile."
              error={showErrors ? hostError : null}
            >
              <TextInput
                id="fd-endpoint"
                value={input.endpointHostName}
                onChange={(event) => setInput({ ...input, endpointHostName: event.target.value })}
                placeholder={LAB_ENDPOINT}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(showErrors && hostError)}
              />
            </Field>
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <DetailsCard
          title="Review + create"
          items={[
            { label: "Name", value: input.name || "Not set" },
            { label: "Tier", value: input.tier },
            { label: "Endpoint hostname", value: input.endpointHostName },
            { label: "Resource group", value: input.resourceGroup },
          ]}
        />
      )}
    </AzureCreateWizard>
  );
}

/* ---------------------------------------------------------------------- */
/* Front Door pages                                                       */
/* ---------------------------------------------------------------------- */

function FrontDoorView({
  sim,
  profile,
  page,
  go,
  onRunTest,
  onStartGameDay,
  onRefresh,
  onRestore,
  onAddOrigin,
  onEditOrigin,
  onSaveProbe,
}: {
  sim: MultiRegionState;
  profile: FrontDoorProfile;
  page: FdPage;
  go: Go;
  onRunTest: () => void;
  onStartGameDay: () => void;
  onRefresh: () => void;
  onRestore: () => void;
  onAddOrigin: (group: string) => void;
  onEditOrigin: (group: string, origin: FdOrigin) => void;
  onSaveProbe: (group: string, probe: FdHealthProbe) => void;
}) {
  const header = (
    <ResourceHeader
      title={page === "overview" ? profile.name : `${profile.name} | ${FD_PAGE_LABEL[page]}`}
      subtitle={FD_TYPE}
      icon={<NetworkGlyph width={20} height={20} />}
      crumbs={[
        { label: "Home", onClick: () => go({ name: "home" }) },
        { label: "Front Door and CDN profiles", onClick: () => go({ name: "fd-list" }) },
        { label: profile.name },
      ]}
    />
  );
  const group = profile.originGroups[0];
  let body: ReactNode;
  if (page === "overview") {
    body = (
      <FrontDoorOverview
        sim={sim}
        profile={profile}
        onStartGameDay={onStartGameDay}
        onRefresh={onRefresh}
        onRestore={onRestore}
      />
    );
  } else if (page === "frontend-manager") {
    body = <FrontendManager profile={profile} sim={sim} onRunTest={onRunTest} />;
  } else if (page === "origin-groups") {
    body = <OriginGroupsPage profile={profile} go={go} />;
  } else if (page === "origins") {
    body = <OriginsPage profile={profile} onAddOrigin={onAddOrigin} onEditOrigin={onEditOrigin} />;
  } else if (page === "health-probes") {
    body = <HealthProbesPage profile={profile} onSaveProbe={onSaveProbe} />;
  } else if (page === "routes") {
    body = <RoutesPage profile={profile} go={go} />;
  } else {
    body = (
      <Card title="Activity log">
        <div className="border-t border-[#eef2f7] px-5 py-6 text-[13px] text-[#536780]">
          Create/Update Front Door profile succeeded for {profile.name} at {profile.createdAt}.
        </div>
      </Card>
    );
  }
  return (
    <div>
      {header}
      {body}
      <span className="sr-only">{group ? `${group.origins.length} origins in ${group.name}` : "No origin group"}</span>
    </div>
  );
}

function FrontDoorOverview({
  sim,
  profile,
  onStartGameDay,
  onRefresh,
  onRestore,
}: {
  sim: MultiRegionState;
  profile: FrontDoorProfile;
  onStartGameDay: () => void;
  onRefresh: () => void;
  onRestore: () => void;
}) {
  const game = sim.gameDay;
  const group = profile.originGroups[0];
  const healthRows = profile.originGroups.flatMap((item) => item.origins.map((origin) => ({ group: item.name, origin })));
  return (
    <div>
      <CommandBar>
        <Command label="Start game day" icon={<PlayIcon width={14} height={14} />} onClick={onStartGameDay} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={onRefresh} />
        <Command label="Restore region" onClick={onRestore} />
        <Command label="Delete" disabled />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        columns={3}
        items={[
          { label: "Resource group", value: profile.resourceGroup },
          { label: "Status", value: <StatusIndicator tone="ok">Active</StatusIndicator> },
          { label: "Tier", value: profile.tier },
          { label: "Endpoint", value: endpointUrl(profile.endpoint.hostName) },
          { label: "Location", value: "Global" },
          { label: "Origin groups", value: profile.originGroups.length },
          { label: "Routes", value: profile.routes.length },
          { label: "Resource ID", value: <span className="font-mono text-[11px]">{resourceId("Microsoft.Cdn/profiles", profile.name)}</span> },
        ]}
      />
      <Card title="Origin health" description="Front Door probes each origin over HTTPS and sends traffic only to healthy origins.">
        <div className="border-t border-[#eef2f7]">
          <DataTable
            variant="azure"
            label="Origin health"
            rows={healthRows}
            rowKey={(row) => `${row.group}-${row.origin.name}`}
            columns={[
              { header: "Origin", text: (row) => row.origin.name, cell: (row) => row.origin.name },
              { header: "Host name", text: (row) => row.origin.hostName, cell: (row) => row.origin.hostName },
              { header: "Region", text: (row) => regionLabel(row.origin.region), cell: (row) => regionLabel(row.origin.region) },
              { header: "Priority", cell: (row) => row.origin.priority },
              { header: "Weight", cell: (row) => row.origin.weight },
              {
                header: "Health",
                text: (row) => originHealth(sim, row.origin),
                cell: (row) => {
                  const health = originHealth(sim, row.origin);
                  return <StatusIndicator tone={health === "Healthy" ? "ok" : "error"}>{health}</StatusIndicator>;
                },
              },
            ]}
          />
        </div>
      </Card>
      <Card title="Game day (simulated)" description="Simulate an East US Region outage and check how Front Door, the data tier and open sessions respond.">
        <div className="space-y-4 border-t border-[#eef2f7] px-5 py-5">
          {game.phase === "idle" && (
            <Alert kind="info" title="No game day running">
              Choose <strong>Start game day</strong>, then <strong>Refresh</strong> to apply the failed East US health probe.
            </Alert>
          )}
          {game.phase === "started" && (
            <Alert kind="warning" title="Game day started">
              East US is still passing its health probe. Choose <strong>Refresh</strong> to collect the next probe results.
            </Alert>
          )}
          {game.phase === "outage" && (
            <Alert kind="error" title="East US is Unhealthy">
              Front Door stopped sending traffic to app-eastus. All recent requests are served by app-westeurope.
            </Alert>
          )}
          {game.phase === "restored" && (
            <Alert kind="success" title="East US is healthy again">
              Both origins are healthy and Front Door is balancing traffic across East US and West Europe.
            </Alert>
          )}
          {game.phase !== "idle" && (
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KeyValue label="Open sessions">{game.phase === "started" ? 0 : game.openSessions}</KeyValue>
              <KeyValue label="Session tokens">{game.phase === "started" ? "Not checked" : game.sessionTokensValid ? "Valid for both Regions" : "Invalid" }</KeyValue>
              <KeyValue label="Orders lost">{game.phase === "started" ? 0 : game.ordersLost}</KeyValue>
              <KeyValue label="RPO">{game.phase === "started" ? "Not measured" : `${game.rpoSeconds} seconds${game.rpoSeconds === 0 ? " (no data loss)" : ""}`}</KeyValue>
            </dl>
          )}
          {game.recentRequests.length > 0 && <RequestsTable requests={game.recentRequests} title="Recent requests (simulated)" />}
          {game.report && (
            <div className="rounded-xl border border-[#b7dcc5] bg-[#e8f5ed] px-5 py-4">
              <h3 className="text-[15px] font-bold">Recovery report</h3>
              <p className="mt-0.5 text-[12.5px] text-[#334a68]">Evidence from the Region outage and restore.</p>
              <dl className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KeyValue label="RTO">{rtoLabel(game.report.rtoSeconds)}</KeyValue>
                <KeyValue label="Requests failed">{game.report.requestsFailed}</KeyValue>
                <KeyValue label="Orders lost">{game.report.ordersLost}</KeyValue>
                <KeyValue label="RPO">{`${game.report.rpoSeconds} seconds`}</KeyValue>
              </dl>
              <p className="mt-3 text-[12.5px] text-[#334a68]">Restored at {game.report.restoredAt}</p>
            </div>
          )}
          {!group && <p className="text-[13px] text-[#536780]">Create an origin group before running the game day.</p>}
        </div>
      </Card>
    </div>
  );
}

function RequestsTable({ requests, title }: { requests: MultiRegionState["gameDay"]["recentRequests"]; title: string }) {
  return (
    <DataTable
      variant="azure"
      label={title}
      rows={requests}
      rowKey={(request) => `${request.location}-${request.origin ?? "none"}`}
      columns={[
        { header: "Location", text: (request) => request.location, cell: (request) => request.location },
        { header: "Front Door PoP", text: (request) => request.pop, cell: (request) => request.pop },
        { header: "Origin", text: (request) => request.origin ?? "None", cell: (request) => request.origin ?? "None" },
        { header: "Latency", cell: (request) => `${request.latencyMs} ms` },
        {
          header: "Status",
          text: (request) => String(request.status),
          cell: (request) => (
            <StatusIndicator tone={request.status === 200 ? "ok" : "error"}>{`${request.status} ${request.status === 200 ? "OK" : "Error"}`}</StatusIndicator>
          ),
        },
        { header: "Detail", cell: (request) => <span className="whitespace-normal text-[12px]">{request.note}</span> },
      ]}
    />
  );
}

function FrontendManager({ profile, sim, onRunTest }: { profile: FrontDoorProfile; sim: MultiRegionState; onRunTest: () => void }) {
  const lastRun = sim.trafficRuns[sim.trafficRuns.length - 1];
  const served = lastRun ? regionsServed(lastRun) : [];
  return (
    <div>
      <CommandBar>
        <Command label="Run traffic test" icon={<PlayIcon width={14} height={14} />} onClick={onRunTest} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <Card title="Endpoints" description="The global hostnames that route through this Front Door profile.">
        <div className="border-t border-[#eef2f7]">
          <DataTable
            variant="azure"
            label="Endpoints"
            rows={[profile.endpoint]}
            rowKey={(endpoint) => endpoint.name}
            columns={[
              { header: "Name", text: (endpoint) => endpoint.name, cell: (endpoint) => endpoint.name },
              { header: "Hostname", text: (endpoint) => endpoint.hostName, cell: (endpoint) => endpoint.hostName },
              { header: "Status", cell: () => <StatusIndicator tone="ok">Enabled</StatusIndicator> },
            ]}
          />
        </div>
      </Card>
      <Card title="Origin groups" description="Origins grouped for load balancing and health probing.">
        <div className="border-t border-[#eef2f7]">
          <DataTable
            variant="azure"
            label="Frontend manager origin groups"
            rows={profile.originGroups}
            rowKey={(group) => group.name}
            columns={[
              { header: "Name", text: (group) => group.name, cell: (group) => group.name },
              { header: "Origins", cell: (group) => group.origins.map((origin) => origin.name).join(", ") },
              {
                header: "Health probe",
                cell: (group) => (group.probe.enabled ? `${group.probe.protocol} ${group.probe.path} every ${group.probe.intervalSeconds}s` : "Disabled"),
              },
            ]}
          />
        </div>
      </Card>
      <Card
        title="Traffic test (simulated)"
        description="Sends requests from North America, Europe and Asia Pacific through the Front Door PoPs to the nearest healthy origin."
      >
        <div className="space-y-4 border-t border-[#eef2f7] px-5 py-5">
          <Button variant="primary" onClick={onRunTest}>
            Run traffic test
          </Button>
          {!lastRun && <p className="text-[13px] text-[#536780]">No test has run yet. Each request should return 200.</p>}
          {lastRun && (
            <>
              <RequestsTable requests={lastRun.requests} title="Traffic test results" />
              {trafficRunOk(lastRun) ? (
                <Alert kind={served.includes("eastus") && served.includes("westeurope") ? "success" : "warning"} title="Traffic test results">
                  {served.includes("eastus") && served.includes("westeurope")
                    ? "All three locations returned 200, and both East US and West Europe served traffic."
                    : `All three locations returned 200, but only ${served.map(regionLabel).join(", ")} served traffic. For active-active, both origins need priority 1.`}
                </Alert>
              ) : (
                <Alert kind="error" title="Some requests failed">
                  Check the origins and health probes, then run the test again.
                </Alert>
              )}
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

function OriginGroupsPage({ profile, go }: { profile: FrontDoorProfile; go: Go }) {
  return (
    <div>
      <CommandBar>
        <Command label="+ Create" icon={<PlusIcon width={14} height={14} />} onClick={() => go({ name: "fd-og-create", profile: profile.name })} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Origin groups"
        rows={profile.originGroups}
        rowKey={(group) => group.name}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No origin groups"
        emptyBody="An origin group holds the regional App Service origins that Front Door balances."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "fd-og-create", profile: profile.name })}>
            Create origin group
          </Button>
        }
        columns={[
          {
            header: "Name",
            text: (group) => group.name,
            cell: (group) => (
              <RowLink onClick={() => go({ name: "fd-og-detail", profile: profile.name, group: group.name })}>{group.name}</RowLink>
            ),
          },
          { header: "Origins", cell: (group) => group.origins.map((origin) => origin.name).join(", ") },
          {
            header: "Health probe",
            cell: (group) => (group.probe.enabled ? `${group.probe.protocol} ${group.probe.path} every ${group.probe.intervalSeconds}s` : "Disabled"),
          },
          { header: "Load balancing", cell: () => "Latency, 50 ms additional latency" },
        ]}
      />
    </div>
  );
}

function OriginGroupCreateView({
  profile,
  onCancel,
  onCreate,
}: {
  profile: FrontDoorProfile;
  onCancel: () => void;
  onCreate: (input: CreateOriginGroupInput) => string | null;
}) {
  const [input, setInput] = useState<CreateOriginGroupInput>(defaultOriginGroupInput);
  const [error, setError] = useState<string | null>(null);
  const updateOriginAt = (index: number, patch: Partial<OriginInput>) => {
    setInput({ ...input, origins: input.origins.map((origin, at) => (at === index ? { ...origin, ...patch } : origin)) });
  };
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate(input));
  }
  return (
    <form onSubmit={submit} noValidate>
      <Breadcrumbs
        items={[
          { label: profile.name, onClick: onCancel },
          { label: "Origin groups", onClick: onCancel },
          { label: "Create origin group" },
        ]}
      />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8">Create origin group</h1>
      {error && (
        <div className="mt-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <FormSection title="Basics">
        <Field id="og-name" label="Origin group name">
          <TextInput id="og-name" value={input.name} onChange={(event) => setInput({ ...input, name: event.target.value })} autoComplete="off" />
        </Field>
      </FormSection>
      <FormSection title="Origins" description="Add the regional App Service host names. Priority 1 on both origins keeps the shop active-active; weight 100 gives them equal share.">
        <div className="space-y-4">
          {input.origins.map((origin, index) => (
            <div key={index} className="rounded-lg border border-[#d7e2f2] p-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id={`og-origin-name-${index}`} label={`Origin name ${index + 1}`}>
                  <TextInput
                    id={`og-origin-name-${index}`}
                    value={origin.name}
                    onChange={(event) => updateOriginAt(index, { name: event.target.value })}
                    autoComplete="off"
                  />
                </Field>
                <Field id={`og-origin-host-${index}`} label={`Host name ${index + 1}`}>
                  <TextInput
                    id={`og-origin-host-${index}`}
                    value={origin.hostName}
                    onChange={(event) => updateOriginAt(index, { hostName: event.target.value })}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </Field>
                <Field id={`og-origin-region-${index}`} label={`Region ${index + 1}`}>
                  <Select
                    id={`og-origin-region-${index}`}
                    value={origin.region}
                    onChange={(region) => updateOriginAt(index, { region: region as Region })}
                    options={REGIONS.map((item) => ({ value: item.value, label: item.label }))}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field id={`og-origin-priority-${index}`} label="Priority">
                    <TextInput
                      id={`og-origin-priority-${index}`}
                      type="number"
                      min={1}
                      max={5}
                      value={origin.priority}
                      onChange={(event) => updateOriginAt(index, { priority: Number(event.target.value) })}
                    />
                  </Field>
                  <Field id={`og-origin-weight-${index}`} label="Weight">
                    <TextInput
                      id={`og-origin-weight-${index}`}
                      type="number"
                      min={1}
                      max={1000}
                      value={origin.weight}
                      onChange={(event) => updateOriginAt(index, { weight: Number(event.target.value) })}
                    />
                  </Field>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <Checkbox label="Enabled" checked={origin.enabled} onChange={(enabled) => updateOriginAt(index, { enabled })} />
                <Button
                  variant="link"
                  className="ml-auto"
                  onClick={() => setInput({ ...input, origins: input.origins.filter((_, at) => at !== index) })}
                  aria-label={`Remove origin ${index + 1}`}
                >
                  Remove
                </Button>
              </div>
            </div>
          ))}
          <Button
            onClick={() =>
              setInput({
                ...input,
                origins: [
                  ...input.origins,
                  { name: "", hostName: "", region: "eastus", priority: 1, weight: 100, enabled: true },
                ],
              })
            }
          >
            + Add origin
          </Button>
        </div>
      </FormSection>
      <FormSection title="Health probes" description="Front Door uses the probe to decide which origins can receive traffic.">
        <Toggle label="Health probes" checked={input.probe.enabled} onChange={(enabled) => setInput({ ...input, probe: { ...input.probe, enabled } })} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="og-probe-path" label="Health probe path">
            <TextInput
              id="og-probe-path"
              value={input.probe.path}
              onChange={(event) => setInput({ ...input, probe: { ...input.probe, path: event.target.value } })}
              disabled={!input.probe.enabled}
            />
          </Field>
          <Field id="og-probe-interval" label="Interval (seconds)">
            <TextInput
              id="og-probe-interval"
              type="number"
              value={input.probe.intervalSeconds}
              onChange={(event) => setInput({ ...input, probe: { ...input.probe, intervalSeconds: Number(event.target.value) } })}
              disabled={!input.probe.enabled}
            />
          </Field>
          <Field id="og-probe-protocol" label="Probe protocol">
            <Select
              id="og-probe-protocol"
              value={input.probe.protocol}
              onChange={(protocol) => setInput({ ...input, probe: { ...input.probe, protocol: protocol as "HTTP" | "HTTPS" } })}
              options={[
                { value: "HTTPS", label: "HTTPS" },
                { value: "HTTP", label: "HTTP" },
              ]}
              disabled={!input.probe.enabled}
            />
          </Field>
        </div>
      </FormSection>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Create
        </Button>
      </div>
    </form>
  );
}

function OriginGroupDetailView({
  profile,
  group,
  go,
  onAddOrigin,
  onEditOrigin,
  onSaveProbe,
}: {
  profile: FrontDoorProfile;
  group: FdOriginGroup;
  go: Go;
  onAddOrigin: () => void;
  onEditOrigin: (origin: FdOrigin) => void;
  onSaveProbe: (probe: FdHealthProbe) => void;
}) {
  const [probe, setProbe] = useState<FdHealthProbe>(group.probe);
  return (
    <div>
      <Breadcrumbs
        items={[
          { label: profile.name, onClick: () => go({ name: "fd", profile: profile.name, page: "overview" }) },
          { label: "Origin groups", onClick: () => go({ name: "fd", profile: profile.name, page: "origin-groups" }) },
          { label: group.name },
        ]}
      />
      <PageHeading
        title={group.name}
        description="Origin group"
        actions={
          <Button variant="primary" onClick={onAddOrigin}>
            + Add origin
          </Button>
        }
      />
      <Card title="Origins">
        <div className="border-t border-[#eef2f7]">
          <DataTable
            variant="azure"
            label={`${group.name} origins`}
            rows={group.origins}
            rowKey={(origin) => origin.name}
            columns={[
              { header: "Name", text: (origin) => origin.name, cell: (origin) => origin.name },
              { header: "Host name", text: (origin) => origin.hostName, cell: (origin) => origin.hostName },
              { header: "Region", text: (origin) => regionLabel(origin.region), cell: (origin) => regionLabel(origin.region) },
              { header: "Priority", cell: (origin) => origin.priority },
              { header: "Weight", cell: (origin) => origin.weight },
              { header: "Status", cell: (origin) => (origin.enabled ? <StatusPill tone="on">Enabled</StatusPill> : <StatusPill tone="off">Disabled</StatusPill>) },
              {
                header: "Actions",
                cell: (origin) => (
                  <Button variant="link" onClick={() => onEditOrigin(origin)} aria-label={`Edit ${origin.name}`}>
                    Edit
                  </Button>
                ),
              },
            ]}
          />
        </div>
      </Card>
      <Card title="Health probes" description="Front Door probes each origin and removes it from rotation when the probe fails.">
        <div className="space-y-4 border-t border-[#eef2f7] px-5 py-5">
          <Toggle label="Health probes" checked={probe.enabled} onChange={(enabled) => setProbe({ ...probe, enabled })} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="detail-probe-path" label="Health probe path">
              <TextInput id="detail-probe-path" value={probe.path} onChange={(event) => setProbe({ ...probe, path: event.target.value })} />
            </Field>
            <Field id="detail-probe-interval" label="Interval (seconds)">
              <TextInput
                id="detail-probe-interval"
                type="number"
                value={probe.intervalSeconds}
                onChange={(event) => setProbe({ ...probe, intervalSeconds: Number(event.target.value) })}
              />
            </Field>
            <Field id="detail-probe-protocol" label="Probe protocol">
              <Select
                id="detail-probe-protocol"
                value={probe.protocol}
                onChange={(protocol) => setProbe({ ...probe, protocol: protocol as "HTTP" | "HTTPS" })}
                options={[
                  { value: "HTTPS", label: "HTTPS" },
                  { value: "HTTP", label: "HTTP" },
                ]}
              />
            </Field>
          </div>
          <Button variant="primary" onClick={() => onSaveProbe(probe)}>
            Save
          </Button>
        </div>
      </Card>
    </div>
  );
}

function OriginsPage({
  profile,
  onAddOrigin,
  onEditOrigin,
}: {
  profile: FrontDoorProfile;
  onAddOrigin: (group: string) => void;
  onEditOrigin: (group: string, origin: FdOrigin) => void;
}) {
  const rows = profile.originGroups.flatMap((group) => group.origins.map((origin) => ({ group: group.name, origin })));
  const firstGroup = profile.originGroups[0]?.name ?? LAB_ORIGIN_GROUP;
  return (
    <div>
      <CommandBar>
        <Command label="+ Add origin" icon={<PlusIcon width={14} height={14} />} onClick={() => onAddOrigin(firstGroup)} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Origins"
        rows={rows}
        rowKey={(row) => `${row.group}-${row.origin.name}`}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No origins"
        emptyBody="Add the App Service host names for East US and West Europe."
        columns={[
          { header: "Name", text: (row) => row.origin.name, cell: (row) => row.origin.name },
          { header: "Origin group", text: (row) => row.group, cell: (row) => row.group },
          { header: "Host name", text: (row) => row.origin.hostName, cell: (row) => row.origin.hostName },
          { header: "Region", text: (row) => regionLabel(row.origin.region), cell: (row) => regionLabel(row.origin.region) },
          { header: "Priority", cell: (row) => row.origin.priority },
          { header: "Weight", cell: (row) => row.origin.weight },
          { header: "Status", cell: (row) => (row.origin.enabled ? <StatusPill tone="on">Enabled</StatusPill> : <StatusPill tone="off">Disabled</StatusPill>) },
          {
            header: "Actions",
            cell: (row) => (
              <Button variant="link" onClick={() => onEditOrigin(row.group, row.origin)} aria-label={`Edit ${row.origin.name}`}>
                Edit
              </Button>
            ),
          },
        ]}
      />
    </div>
  );
}

function HealthProbesPage({ profile, onSaveProbe }: { profile: FrontDoorProfile; onSaveProbe: (group: string, probe: FdHealthProbe) => void }) {
  return (
    <div className="space-y-4">
      {profile.originGroups.length === 0 && <Alert kind="info">Create an origin group first, then configure its health probe.</Alert>}
      {profile.originGroups.map((group) => (
        <ProbeEditor key={group.name} group={group} onSave={(probe) => onSaveProbe(group.name, probe)} />
      ))}
    </div>
  );
}

function ProbeEditor({ group, onSave }: { group: FdOriginGroup; onSave: (probe: FdHealthProbe) => void }) {
  const [probe, setProbe] = useState<FdHealthProbe>(group.probe);
  return (
    <Card title={`Health probes for ${group.name}`} description="Probe path, interval and protocol for every origin in the group.">
      <div className="space-y-4 border-t border-[#eef2f7] px-5 py-5">
        <Toggle label="Health probes" checked={probe.enabled} onChange={(enabled) => setProbe({ ...probe, enabled })} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id={`probe-path-${group.name}`} label="Health probe path">
            <TextInput id={`probe-path-${group.name}`} value={probe.path} onChange={(event) => setProbe({ ...probe, path: event.target.value })} />
          </Field>
          <Field id={`probe-interval-${group.name}`} label="Interval (seconds)">
            <TextInput
              id={`probe-interval-${group.name}`}
              type="number"
              value={probe.intervalSeconds}
              onChange={(event) => setProbe({ ...probe, intervalSeconds: Number(event.target.value) })}
            />
          </Field>
          <Field id={`probe-protocol-${group.name}`} label="Probe protocol">
            <Select
              id={`probe-protocol-${group.name}`}
              value={probe.protocol}
              onChange={(protocol) => setProbe({ ...probe, protocol: protocol as "HTTP" | "HTTPS" })}
              options={[
                { value: "HTTPS", label: "HTTPS" },
                { value: "HTTP", label: "HTTP" },
              ]}
            />
          </Field>
        </div>
        <Button variant="primary" onClick={() => onSave(probe)}>
          Save
        </Button>
      </div>
    </Card>
  );
}

function RoutesPage({ profile, go }: { profile: FrontDoorProfile; go: Go }) {
  return (
    <div>
      <CommandBar>
        <Command label="+ Add route" icon={<PlusIcon width={14} height={14} />} onClick={() => go({ name: "fd-route-create", profile: profile.name })} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Routes"
        rows={profile.routes}
        rowKey={(route) => route.name}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No routes"
        emptyBody="A route connects the Front Door endpoint to an origin group."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "fd-route-create", profile: profile.name })}>
            Add route
          </Button>
        }
        columns={[
          { header: "Name", text: (route) => route.name, cell: (route) => route.name },
          { header: "Endpoint", text: () => profile.endpoint.hostName, cell: () => profile.endpoint.hostName },
          { header: "Patterns", cell: (route) => route.patterns.join(", ") },
          { header: "Origin group", text: (route) => route.originGroup, cell: (route) => route.originGroup },
          { header: "Forwarding", cell: (route) => route.forwardingProtocol },
          { header: "HTTPS redirect", cell: (route) => (route.httpsRedirect ? "Enabled" : "Disabled") },
        ]}
      />
    </div>
  );
}

function RouteCreateView({ profile, onCancel, onCreate }: { profile: FrontDoorProfile; onCancel: () => void; onCreate: (input: CreateRouteInput) => string | null }) {
  const [input, setInput] = useState<CreateRouteInput>(defaultRouteInput(profile));
  const [error, setError] = useState<string | null>(null);
  const [patterns, setPatterns] = useState(input.patterns.join(", "));
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ ...input, patterns: patterns.split(",").map((pattern) => pattern.trim()).filter(Boolean) }));
  }
  return (
    <form onSubmit={submit} noValidate>
      <Breadcrumbs items={[{ label: profile.name, onClick: onCancel }, { label: "Routes", onClick: onCancel }, { label: "Create route" }]} />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8">Create route</h1>
      {error && (
        <div className="mt-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <FormSection title="Route details" description={`The route accepts requests for https://${profile.endpoint.hostName} and forwards them to an origin group.`}>
        <Field id="route-name" label="Name">
          <TextInput id="route-name" value={input.name} onChange={(event) => setInput({ ...input, name: event.target.value })} autoComplete="off" />
        </Field>
        <Field id="route-endpoint" label="Endpoint">
          <Select id="route-endpoint" value={input.endpointName} onChange={() => undefined} options={[{ value: profile.endpoint.name, label: profile.endpoint.hostName }]} disabled />
        </Field>
        <Field id="route-patterns" label="Patterns to match" description="Separate multiple patterns with commas.">
          <TextInput id="route-patterns" value={patterns} onChange={(event) => setPatterns(event.target.value)} />
        </Field>
        <Field id="route-origin-group" label="Origin group">
          <Select
            id="route-origin-group"
            value={input.originGroup}
            onChange={(originGroup) => setInput({ ...input, originGroup })}
            options={profile.originGroups.map((group) => ({ value: group.name, label: group.name }))}
          />
        </Field>
        <Field id="route-forwarding" label="Forwarding protocol">
          <Select
            id="route-forwarding"
            value={input.forwardingProtocol}
            onChange={(forwardingProtocol) => setInput({ ...input, forwardingProtocol: forwardingProtocol as FdRoute["forwardingProtocol"] })}
            options={[
              { value: "HttpsOnly", label: "HTTPS only" },
              { value: "HttpOnly", label: "HTTP only" },
              { value: "Match", label: "Match incoming request" },
            ]}
          />
        </Field>
        <Checkbox
          label="Redirect all traffic to use HTTPS"
          checked={input.httpsRedirect}
          onChange={(httpsRedirect) => setInput({ ...input, httpsRedirect })}
        />
      </FormSection>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Create
        </Button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* Origin dialog                                                          */
/* ---------------------------------------------------------------------- */

function OriginDialog({
  profile,
  group,
  origin,
  onClose,
  onSave,
}: {
  profile: string;
  group: string;
  origin: FdOrigin | null;
  onClose: () => void;
  onSave: (input: OriginInput) => string | null;
}) {
  const [input, setInput] = useState<OriginInput>(
    origin
      ? {
          name: origin.name,
          hostName: origin.hostName,
          region: origin.region,
          priority: origin.priority,
          weight: origin.weight,
          enabled: origin.enabled,
        }
      : { name: "", hostName: "", region: "eastus", priority: 1, weight: 100, enabled: true },
  );
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title={origin ? `Edit origin ${origin.name}` : `Add origin to ${group}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              const problem = onSave(input);
              if (problem) setError(problem);
            }}
          >
            {origin ? "Save" : "Add"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert kind="error">{error}</Alert>}
        <p className="text-[12.5px] text-[#536780]">
          {profile} / {group}
        </p>
        <Field id="dialog-origin-name" label="Origin name">
          <TextInput id="dialog-origin-name" value={input.name} onChange={(event) => setInput({ ...input, name: event.target.value })} autoComplete="off" />
        </Field>
        <Field id="dialog-origin-host" label="Host name" description="The App Service host name for this Region.">
          <TextInput
            id="dialog-origin-host"
            value={input.hostName}
            onChange={(event) => setInput({ ...input, hostName: event.target.value })}
            placeholder={hostFor(input.name || "app-eastus")}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field id="dialog-origin-region" label="Region">
          <Select
            id="dialog-origin-region"
            value={input.region}
            onChange={(region) => setInput({ ...input, region: region as Region })}
            options={REGIONS.map((item) => ({ value: item.value, label: item.label }))}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="dialog-origin-priority" label="Priority">
            <TextInput
              id="dialog-origin-priority"
              type="number"
              min={1}
              max={5}
              value={input.priority}
              onChange={(event) => setInput({ ...input, priority: Number(event.target.value) })}
            />
          </Field>
          <Field id="dialog-origin-weight" label="Weight">
            <TextInput
              id="dialog-origin-weight"
              type="number"
              min={1}
              max={1000}
              value={input.weight}
              onChange={(event) => setInput({ ...input, weight: Number(event.target.value) })}
            />
          </Field>
        </div>
        <Checkbox label="Enabled" checked={input.enabled} onChange={(enabled) => setInput({ ...input, enabled })} />
      </div>
    </Modal>
  );
}