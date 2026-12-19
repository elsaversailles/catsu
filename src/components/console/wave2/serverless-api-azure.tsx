"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  APIM_PRODUCTS,
  APIM_TIERS,
  apiNameFrom,
  apiUrl,
  appendFunctions,
  AUTH_LEVELS,
  authLabel,
  assignDataRole,
  createApimService,
  createContainer,
  createCosmosAccount,
  createFunction,
  createFunctionApp,
  createInitialServerlessState,
  DATA_ROLES,
  defaultCreateApimInput,
  defaultCreateCosmosInput,
  defaultCreateFunctionAppInput,
  deleteApi,
  deleteApimService,
  deleteContainer,
  deleteCosmosAccount,
  deleteFunction,
  deleteFunctionApp,
  ENDPOINT_SETTING,
  findAccount,
  findApi,
  findApim,
  findContainer,
  findFunction,
  findFunctionApp,
  functionCode,
  hexFrom,
  HOSTING_PLANS,
  HTTP_METHODS,
  importFunctionAppApi,
  LAB_CONTAINER,
  LAB_DATABASE,
  missingOperations,
  planLabel,
  REGION_LABEL,
  regionLabel,
  REGIONS,
  removeDataRole,
  RESOURCE_GROUP,
  sampleBody,
  saveAppSettings,
  sendTestRequest,
  serverlessApiAzureProjectResources,
  serverlessApiAzureTasks,
  setSystemIdentity,
  SUBSCRIPTION,
  SUBSCRIPTION_ID,
  templateParams,
  validateCreateApim,
  validateCreateCosmos,
  validateCreateFunctionApp,
  validateImportApi,
  validateNewContainer,
  validateNewFunction,
  crudLabel,
  type ApimApi,
  type ApimOperation,
  type ApimProduct,
  type ApimService,
  type ApimTier,
  type AppSetting,
  type AuthLevel,
  type CapacityMode,
  type CosmosAccount,
  type CosmosDataRole,
  type CreateApimInput,
  type CreateCosmosInput,
  type CreateFunctionAppInput,
  type FunctionApp,
  type HostingPlan,
  type HttpFunction,
  type HttpMethod,
  type ImportApiInput,
  type NewContainerInput,
  type NewFunctionInput,
  type Region,
  type RuntimeVersion,
  type ServerlessState,
  type SimResult,
  type TestRequest,
  type TestResponse,
} from "@/lib/console/wave2/serverless-api-azure-sim";
import type { NavGroup } from "../console-shell";
import { ConfirmDialog, Modal } from "../dialogs";
import { ChevronDownIcon, GridIcon, NetworkGlyph, PlayIcon, PlusIcon, RefreshIcon, ServerGlyph, TableGlyph, TrashIcon } from "../icons";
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
  Tabs,
  textareaClass,
  Toggle,
  useConsole,
  useLabState,
} from "../kit";
import { Breadcrumbs, FormSection } from "../page-parts";
import { Alert, Button, Card, Field, KeyValue, StatusPill, TextInput } from "../ui";

type CosmosPage = "overview" | "activity" | "iam" | "data-explorer" | "keys" | "data-roles";
type AppPage = "overview" | "activity" | "functions" | "env" | "identity";
type ApimPage = "overview" | "activity" | "apis" | "products";

type View =
  | { name: "home" }
  | { name: "cosmos-list" }
  | { name: "cosmos-select-api" }
  | { name: "cosmos-create" }
  | { name: "cosmos"; account: string; page: CosmosPage; newContainer?: boolean }
  | { name: "func-list" }
  | { name: "func-plan" }
  | { name: "func-create"; plan: HostingPlan }
  | { name: "func"; app: string; page: AppPage }
  | { name: "function"; app: string; fn: string }
  | { name: "apim-list" }
  | { name: "apim-create" }
  | { name: "apim"; service: string; page: ApimPage }
  | { name: "deployment"; deployment: string; resources: Array<{ name: string; type: string }>; open: View };

type Area = "home" | "cosmos" | "func" | "apim";

type Dialog =
  | { kind: "delete-account"; account: string }
  | { kind: "delete-app"; app: string }
  | { kind: "delete-apim"; service: string }
  | null;

type Go = (view: View) => void;

const COSMOS_LABEL = "Azure Cosmos DB";
const FUNC_LABEL = "Function App";
const APIM_LABEL = "API Management services";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));

const homeCrumb = (go: Go) => ({ label: "Home", onClick: () => go({ name: "home" }) });
const cosmosCrumb = (go: Go) => ({ label: COSMOS_LABEL, onClick: () => go({ name: "cosmos-list" }) });
const funcCrumb = (go: Go) => ({ label: FUNC_LABEL, onClick: () => go({ name: "func-list" }) });
const apimCrumb = (go: Go) => ({ label: APIM_LABEL, onClick: () => go({ name: "apim-list" }) });

const refreshCommand = <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />;

function areaOf(view: View): Area {
  switch (view.name) {
    case "home":
      return "home";
    case "cosmos-list":
    case "cosmos-select-api":
    case "cosmos-create":
    case "cosmos":
      return "cosmos";
    case "func-list":
    case "func-plan":
    case "func-create":
    case "func":
    case "function":
      return "func";
    case "apim-list":
    case "apim-create":
    case "apim":
      return "apim";
    case "deployment":
      return areaOf(view.open);
  }
}

const AREA_LABEL: Record<Area, string> = { home: "Home", cosmos: COSMOS_LABEL, func: FUNC_LABEL, apim: APIM_LABEL };
const AREA_ICON: Record<Area, ReactNode> = {
  home: <GridIcon width={14} height={14} />,
  cosmos: <TableGlyph width={14} height={14} />,
  func: <ServerGlyph width={14} height={14} />,
  apim: <NetworkGlyph width={14} height={14} />,
};

export function ServerlessApiAzureConsole() {
  const [sim, setSim] = useLabState<ServerlessState>(createInitialServerlessState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>(
    { name: "cosmos-list" },
    {
      entries: { cosmos: { name: "cosmos-list" }, "function-apps": { name: "func-list" }, "api-management": { name: "apim-list" } },
      isHome: (view) => view.name === "home",
    },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => serverlessApiAzureTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  function run(result: SimResult, success?: string, next?: View): string | null {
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
  }

  const area = areaOf(view);
  const account = view.name === "cosmos" ? findAccount(sim, view.account) : undefined;
  const app = view.name === "func" || view.name === "function" ? findFunctionApp(sim, view.app) : undefined;
  const service = view.name === "apim" ? findApim(sim, view.service) : undefined;

  let navTitle = AREA_LABEL[area];
  let navGroups: NavGroup[];
  if (view.name === "cosmos" && account) {
    navTitle = account.name;
    const open = (page: CosmosPage) => go({ name: "cosmos", account: account.name, page });
    const item = (label: string, page: CosmosPage) => ({ label, active: view.page === page, onSelect: () => open(page) });
    navGroups = [
      {
        label: "",
        items: [
          item("Overview", "overview"),
          item("Activity log", "activity"),
          item("Access control (IAM)", "iam"),
          { label: "Tags" },
          { label: "Diagnose and solve problems" },
          { label: "Quick start" },
          item("Data Explorer", "data-explorer"),
        ],
      },
      {
        label: "Settings",
        items: [
          item("Keys", "keys"),
          item("Data plane role assignments (simulated)", "data-roles"),
          { label: "Replicate data globally" },
          { label: "Default consistency" },
          { label: "Backup & Restore" },
          { label: "Networking" },
          { label: "Locks" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Insights" }, { label: "Alerts" }, { label: "Metrics" }] },
      { label: "Navigate", items: [{ label: "All Azure Cosmos DB accounts", onSelect: () => go({ name: "cosmos-list" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else if ((view.name === "func" || view.name === "function") && app) {
    navTitle = app.name;
    const current: AppPage = view.name === "function" ? "functions" : view.page;
    const open = (page: AppPage) => go({ name: "func", app: app.name, page });
    const item = (label: string, page: AppPage) => ({ label, active: current === page, onSelect: () => open(page) });
    navGroups = [
      {
        label: "",
        items: [
          item("Overview", "overview"),
          item("Activity log", "activity"),
          { label: "Access control (IAM)" },
          { label: "Tags" },
          { label: "Diagnose and solve problems" },
          { label: "Microsoft Defender for Cloud" },
          { label: "Events (preview)" },
        ],
      },
      { label: "Functions", items: [item("Functions", "functions"), { label: "App keys" }, { label: "App files" }] },
      { label: "Deployment", items: [{ label: "Deployment Center" }] },
      {
        label: "Settings",
        items: [
          item("Environment variables", "env"),
          { label: "Configuration" },
          { label: "Authentication" },
          { label: "Application Insights" },
          item("Identity", "identity"),
          { label: "Scale and concurrency" },
          { label: "Networking" },
          { label: "Properties" },
          { label: "Locks" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Alerts" }, { label: "Metrics" }, { label: "Logs" }] },
      { label: "Navigate", items: [{ label: "All function apps", onSelect: () => go({ name: "func-list" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else if (view.name === "apim" && service) {
    navTitle = service.name;
    const open = (page: ApimPage) => go({ name: "apim", service: service.name, page });
    const item = (label: string, page: ApimPage) => ({ label, active: view.page === page, onSelect: () => open(page) });
    navGroups = [
      {
        label: "",
        items: [item("Overview", "overview"), item("Activity log", "activity"), { label: "Access control (IAM)" }, { label: "Tags" }, { label: "Diagnose and solve problems" }],
      },
      {
        label: "APIs",
        items: [item("APIs", "apis"), item("Products", "products"), { label: "Subscriptions" }, { label: "Named values" }, { label: "Backends" }, { label: "Policy fragments" }],
      },
      { label: "Developer portal", items: [{ label: "Portal overview" }] },
      { label: "Monitoring", items: [{ label: "Application Insights" }, { label: "Analytics" }, { label: "Metrics" }, { label: "Alerts" }] },
      { label: "Settings", items: [{ label: "Managed identities" }, { label: "Pricing tier" }, { label: "Properties" }, { label: "Locks" }] },
      { label: "Navigate", items: [{ label: "All API Management services", onSelect: () => go({ name: "apim-list" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else {
    navGroups = [
      {
        label: "Services",
        items: [
          { label: "Home", active: area === "home", onSelect: () => go({ name: "home" }) },
          { label: COSMOS_LABEL, active: area === "cosmos", onSelect: () => go({ name: "cosmos-list" }) },
          { label: FUNC_LABEL, active: area === "func", onSelect: () => go({ name: "func-list" }) },
          { label: APIM_LABEL, active: area === "apim", onSelect: () => go({ name: "apim-list" }) },
          { label: "Resource groups" },
          { label: "All resources" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Monitor" }, { label: "Activity log" }, { label: "Cost Management + Billing" }] },
    ];
  }

  let content: ReactNode;
  switch (view.name) {
    case "home":
      content = <HomeView sim={sim} go={go} />;
      break;
    case "cosmos-list":
      content = <CosmosListView sim={sim} go={go} />;
      break;
    case "cosmos-select-api":
      content = <CosmosSelectApiView go={go} />;
      break;
    case "cosmos-create":
      content = (
        <CosmosCreateView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            return run(createCosmosAccount(sim, input, nowIso()), undefined, {
              name: "deployment",
              deployment: `Microsoft.Azure.CosmosDB-${name}`,
              resources: [{ name, type: "Microsoft.DocumentDB/databaseAccounts" }],
              open: { name: "cosmos", account: name, page: "overview" },
            });
          }}
        />
      );
      break;
    case "cosmos":
      content = account ? (
        <CosmosAccountView
          key={`${account.name}-${view.page}-${view.newContainer ? "new" : ""}`}
          sim={sim}
          account={account}
          page={view.page}
          startWithNewContainer={Boolean(view.newContainer)}
          go={go}
          onDelete={() => setDialog({ kind: "delete-account", account: account.name })}
          onCreateContainer={(input) =>
            run(
              createContainer(sim, account.name, input, nowIso()),
              `Successfully created container '${input.containerId.trim()}' in database '${input.databaseId.trim()}'.`,
            )
          }
          onDeleteContainer={(database, container) =>
            run(deleteContainer(sim, account.name, database, container, nowIso()), `Successfully deleted container '${container}'.`)
          }
          onAssignRole={(role, functionApp) =>
            run(assignDataRole(sim, account.name, { role, functionApp }, nowIso()), `Successfully assigned ${role} to ${functionApp} on ${account.name}.`)
          }
          onRemoveRole={(id) => run(removeDataRole(sim, account.name, id, nowIso()), "Successfully removed the role assignment.")}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "func-list":
      content = <FunctionAppListView sim={sim} go={go} />;
      break;
    case "func-plan":
      content = <HostingPlanView go={go} />;
      break;
    case "func-create":
      content = (
        <FunctionAppCreateView
          key={view.plan}
          sim={sim}
          plan={view.plan}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            return run(createFunctionApp(sim, input, nowIso()), undefined, {
              name: "deployment",
              deployment: `Microsoft.Web-FunctionApp-${name}`,
              resources: [
                { name, type: "Microsoft.Web/sites" },
                { name: `ASP-rgproductsapi-${hexFrom(name, 4)}`, type: "Microsoft.Web/serverfarms" },
                { name: `st${hexFrom(name, 10)}`, type: "Microsoft.Storage/storageAccounts" },
              ],
              open: { name: "func", app: name, page: "overview" },
            });
          }}
        />
      );
      break;
    case "func":
      content = app ? (
        <FunctionAppView
          key={`${app.name}-${view.page}`}
          sim={sim}
          app={app}
          page={view.page}
          go={go}
          onDelete={() => setDialog({ kind: "delete-app", app: app.name })}
          onCreateFunction={(input) => run(createFunction(sim, app.name, input, nowIso()), `Successfully created function '${input.name.trim()}'.`)}
          onDeleteFunction={(fn) => run(deleteFunction(sim, app.name, fn, nowIso()), `Successfully deleted function '${fn}'.`)}
          onSaveSettings={(settings) => run(saveAppSettings(sim, app.name, settings, nowIso()), `Successfully updated application settings for ${app.name}.`)}
          onSaveIdentity={(enabled) =>
            run(
              setSystemIdentity(sim, app.name, enabled, nowIso()),
              enabled ? `Successfully enabled the system assigned identity for ${app.name}.` : `Successfully disabled the system assigned identity for ${app.name}.`,
            )
          }
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "function": {
      const fn = app ? findFunction(app, view.fn) : undefined;
      content = app && fn ? <FunctionView app={app} fn={fn} go={go} /> : <NotFound go={go} />;
      break;
    }
    case "apim-list":
      content = <ApimListView sim={sim} go={go} />;
      break;
    case "apim-create":
      content = (
        <ApimCreateView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            return run(createApimService(sim, input, nowIso()), undefined, {
              name: "deployment",
              deployment: `Microsoft.ApiManagement-${name}`,
              resources: [{ name, type: "Microsoft.ApiManagement/service" }],
              open: { name: "apim", service: name, page: "overview" },
            });
          }}
        />
      );
      break;
    case "apim":
      content = service ? (
        <ApimServiceView
          key={`${service.name}-${view.page}`}
          sim={sim}
          service={service}
          page={view.page}
          go={go}
          onDelete={() => setDialog({ kind: "delete-apim", service: service.name })}
          onImport={(input) => run(importFunctionAppApi(sim, service.name, input, nowIso()), `Successfully created API '${input.displayName.trim()}'.`)}
          onAppend={(apiName, functionApp, functions) =>
            run(appendFunctions(sim, service.name, apiName, functionApp, functions, nowIso()), `Successfully imported ${functions.length} function${functions.length === 1 ? "" : "s"} into the API.`)
          }
          onDeleteApi={(apiName) => run(deleteApi(sim, service.name, apiName, nowIso()), `Successfully deleted API '${apiName}'.`)}
          onSend={(apiName, request) => {
            const result = sendTestRequest(sim, service.name, apiName, request);
            setSim(result.state);
            return result.response;
          }}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "deployment":
      content = (
        <DeploymentComplete
          deploymentName={view.deployment}
          resourceGroup={RESOURCE_GROUP}
          subscription={SUBSCRIPTION}
          resources={view.resources}
          onOpen={() => go(view.open)}
        />
      );
      break;
  }

  const closeDialog = () => setDialog(null);

  return (
    <LabConsoleFrame
      labId="serverless-api"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel={AREA_LABEL[area]}
      productIcon={AREA_ICON[area]}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => serverlessApiAzureProjectResources(sim)}
    >
      {content}
      {dialog?.kind === "delete-account" && (
        <ConfirmDialog
          title={`Delete ${dialog.account}`}
          description={<p>Deleting the account deletes every database, container and item in it, and its role assignments.</p>}
          phrase={dialog.account}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            run(deleteCosmosAccount(sim, dialog.account, nowIso()), `Deleted Azure Cosmos DB account '${dialog.account}'.`, { name: "cosmos-list" });
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === "delete-app" && (
        <ConfirmDialog
          title={`Delete ${dialog.app}`}
          description={<p>Deleting the function app deletes its functions, app settings and managed identity. APIs imported from it stop working.</p>}
          phrase={dialog.app}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            run(deleteFunctionApp(sim, dialog.app, nowIso()), `Deleted function app '${dialog.app}'.`, { name: "func-list" });
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === "delete-apim" && (
        <ConfirmDialog
          title={`Delete ${dialog.service}`}
          description={<p>Deleting the API Management service deletes its APIs, products and subscriptions.</p>}
          phrase={dialog.service}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            run(deleteApimService(sim, dialog.service, nowIso()), `Deleted API Management service '${dialog.service}'.`, { name: "apim-list" });
            closeDialog();
          }}
        />
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Shared pieces                                                          */
/* ---------------------------------------------------------------------- */

function NotFound({ go }: { go: Go }) {
  return (
    <Alert kind="error" title="Resource not found">
      The resource no longer exists.{" "}
      <button type="button" className="font-semibold underline" onClick={() => go({ name: "home" })}>
        Go to Home
      </button>
    </Alert>
  );
}

/** A command with a dropdown, like "Import" on an API. */
function CommandMenu({ label, items }: { label: string; items: Array<{ label: string; onClick?: () => void }> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-[#142d4e] hover:bg-[#edf3ff] hover:text-[#1d42b0]"
      >
        {label}
        <ChevronDownIcon width={14} height={14} />
      </button>
      {open && (
        <div role="menu" aria-label={label} className="absolute left-0 top-full z-20 mt-1 min-w-[200px] rounded-lg border border-[#d7e2f2] bg-white py-1 shadow-lg">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={!item.onClick}
              title={item.onClick ? undefined : "Not part of this lab"}
              onClick={() => {
                setOpen(false);
                item.onClick?.();
              }}
              className="block w-full px-3 py-1.5 text-left text-[13px] text-[#142d4e] hover:bg-[#edf3ff] disabled:cursor-not-allowed disabled:text-[#a7b2c2] disabled:hover:bg-transparent"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectDetails({ prefix, resourceGroup, onResourceGroup, error }: { prefix: string; resourceGroup: string; onResourceGroup: (value: string) => void; error: string | null }) {
  return (
    <FormSection
      title="Project details"
      description="Select the subscription to manage deployed resources and costs. Use resource groups like folders to organize and manage all your resources."
    >
      <Field id={`${prefix}-subscription`} label="Subscription">
        <Select id={`${prefix}-subscription`} value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
      </Field>
      <Field id={`${prefix}-resource-group`} label="Resource group" error={error}>
        <Select
          id={`${prefix}-resource-group`}
          value={resourceGroup}
          onChange={onResourceGroup}
          options={[
            { value: "", label: "Select a resource group" },
            { value: RESOURCE_GROUP, label: RESOURCE_GROUP },
          ]}
        />
      </Field>
    </FormSection>
  );
}

function RegionSelect({ id, label = "Region", value, onChange }: { id: string; label?: string; value: Region; onChange: (value: Region) => void }) {
  return (
    <Field id={id} label={label}>
      <Select id={id} value={value} onChange={(next) => onChange(next as Region)} options={REGIONS.map((region) => ({ value: region.value, label: region.label }))} />
    </Field>
  );
}

function ReviewSection({ title, items }: { title: string; items: Array<[string, ReactNode]> }) {
  return (
    <Card title={title} className="mt-4">
      <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
        {items.map(([label, value]) => (
          <KeyValue key={label} label={label}>
            {value}
          </KeyValue>
        ))}
      </dl>
    </Card>
  );
}

function ReviewErrors({ errors }: { errors: Array<[string, string | null]> }) {
  const list = errors.filter(([, error]) => error);
  if (list.length === 0) {
    return null;
  }
  return (
    <Alert kind="error">
      <ul className="list-disc pl-4">
        {list.map(([label, error]) => (
          <li key={label}>
            Basics &gt; {label}: {error}
          </li>
        ))}
      </ul>
    </Alert>
  );
}

function ActivityLog({ sim, resource }: { sim: ServerlessState; resource: string }) {
  const rows = sim.activity
    .map((entry, index) => ({ ...entry, index }))
    .filter((entry) => entry.resource === resource || entry.resource.startsWith(`${resource}/`))
    .reverse();
  return (
    <DataTable
      variant="azure"
      label="Activity log"
      rows={rows}
      rowKey={(row) => String(row.index)}
      columns={[
        { header: "Operation name", cell: (row) => row.operation, text: (row) => row.operation },
        { header: "Status", cell: () => <StatusIndicator tone="ok">Succeeded</StatusIndicator> },
        { header: "Time", cell: (row) => formatDate(row.time) },
        { header: "Event initiated by", cell: () => "Sandbox user" },
      ]}
      emptyTitle="No events"
      emptyBody="Operations on this resource show up here."
    />
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[12.5px] font-semibold text-[#536780]">{label}</p>
      <p className="mt-0.5 break-all font-mono text-[12.5px] text-[#142d4e]">{value}</p>
    </div>
  );
}

const pageTitle = (name: string, page: string | null) => (page ? `${name} | ${page}` : name);

/* ---------------------------------------------------------------------- */
/* Home                                                                   */
/* ---------------------------------------------------------------------- */

function HomeView({ sim, go }: { sim: ServerlessState; go: Go }) {
  const services: Array<{ label: string; icon: ReactNode; view: View | null }> = [
    { label: COSMOS_LABEL, icon: <TableGlyph width={22} height={22} />, view: { name: "cosmos-list" } },
    { label: FUNC_LABEL, icon: <ServerGlyph width={22} height={22} />, view: { name: "func-list" } },
    { label: APIM_LABEL, icon: <NetworkGlyph width={22} height={22} />, view: { name: "apim-list" } },
    { label: "Resource groups", icon: <GridIcon width={22} height={22} />, view: null },
    { label: "Monitor", icon: <PlayIcon width={22} height={22} />, view: null },
  ];
  const recent: Array<{ name: string; type: string; view: View }> = [
    ...sim.accounts.map((item) => ({ name: item.name, type: "Azure Cosmos DB account", view: { name: "cosmos", account: item.name, page: "overview" } as View })),
    ...sim.functionApps.map((item) => ({ name: item.name, type: "Function App", view: { name: "func", app: item.name, page: "overview" } as View })),
    ...sim.apimServices.map((item) => ({ name: item.name, type: "API Management service", view: { name: "apim", service: item.name, page: "overview" } as View })),
  ];
  return (
    <div>
      <PageHeading title="Home" description={`${SUBSCRIPTION}. Resource group ${RESOURCE_GROUP} is ready in ${REGION_LABEL}.`} />
      <Card title="Azure services" className="mb-4">
        <div className="grid grid-cols-2 gap-3 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3 lg:grid-cols-5">
          {services.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={!item.view}
              title={item.view ? undefined : "Not part of this lab"}
              onClick={() => item.view && go(item.view)}
              className="flex flex-col items-center gap-2 rounded-lg px-2 py-3 text-center text-[12.5px] font-medium text-[#142d4e] hover:bg-[#edf3ff] disabled:cursor-not-allowed disabled:text-[#a7b2c2] disabled:hover:bg-transparent"
            >
              <span className={`grid size-11 place-items-center rounded-lg ${item.view ? "bg-[#2453d4] text-white" : "bg-[#eef2f7] text-[#a7b2c2]"}`}>{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      </Card>
      <Card title="Resources" description="Recent">
        <div className="overflow-x-auto border-t border-[#eef2f7]">
          <table aria-label="Recent resources" className="w-full min-w-[420px] text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                <th scope="col" className="px-5 py-2">Name</th>
                <th scope="col" className="px-3 py-2">Type</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((item) => (
                <tr key={`${item.type}-${item.name}`} className="border-b border-[#eef2f7]">
                  <td className="px-5 py-2.5">
                    <RowLink onClick={() => go(item.view)}>{item.name}</RowLink>
                  </td>
                  <td className="px-3 py-2.5 text-[#334a68]">{item.type}</td>
                </tr>
              ))}
              <tr>
                <td className="px-5 py-2.5 text-[#536780]">{RESOURCE_GROUP}</td>
                <td className="px-3 py-2.5 text-[#334a68]">Resource group</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Azure Cosmos DB                                                        */
/* ---------------------------------------------------------------------- */

function CosmosListView({ sim, go }: { sim: ServerlessState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: COSMOS_LABEL }]} />
      <PageHeading title={COSMOS_LABEL} description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "cosmos-select-api" })} />
        <Command label="Restore" />
        <Command label="Manage view" />
        {refreshCommand}
        <Command label="Export to CSV" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Azure Cosmos DB accounts"
        filterPlaceholder="Filter for any field..."
        rows={sim.accounts}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "cosmos", account: row.name, page: "overview" })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Type", cell: () => "Azure Cosmos DB for NoSQL" },
          { header: "Capacity mode", cell: (row) => (row.capacityMode === "serverless" ? "Serverless" : "Provisioned throughput"), text: (row) => row.capacityMode },
          { header: "Resource group", cell: (row) => row.resourceGroup, text: (row) => row.resourceGroup },
          { header: "Location", cell: (row) => regionLabel(row.location) },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Online</StatusIndicator> },
        ]}
        emptyTitle="No Azure Cosmos DB accounts to display"
        emptyBody="Azure Cosmos DB is a fully managed NoSQL database with single-digit millisecond response times and automatic scaling."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "cosmos-select-api" })}>
            Create
          </Button>
        }
      />
    </div>
  );
}

const COSMOS_APIS = [
  { id: "nosql", title: "Azure Cosmos DB for NoSQL", body: "Azure Cosmos DB's core, or native API for working with documents. Supports fast, flexible development with familiar SQL query language." },
  { id: "postgres", title: "Azure Cosmos DB for PostgreSQL", body: "Fully managed relational database service for PostgreSQL with distributed query execution." },
  { id: "mongo", title: "Azure Cosmos DB for MongoDB", body: "Fully managed database service for apps written for MongoDB." },
  { id: "cassandra", title: "Azure Cosmos DB for Apache Cassandra", body: "Fully managed Cassandra database service for apps written for Apache Cassandra." },
  { id: "table", title: "Azure Cosmos DB for Table", body: "Fully managed database service for apps written for Azure Table storage." },
  { id: "gremlin", title: "Azure Cosmos DB for Apache Gremlin", body: "Fully managed graph database service using the Gremlin query language." },
];

function CosmosSelectApiView({ go }: { go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), cosmosCrumb(go), { label: "Create an Azure Cosmos DB account" }]} />
      <PageHeading title="Create an Azure Cosmos DB account" description="Which API best suits your workload? The API can't be changed after the account is created." />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {COSMOS_APIS.map((item) => {
          const enabled = item.id === "nosql";
          return (
            <Card key={item.id} title={item.title}>
              <div className="border-t border-[#eef2f7] px-5 py-4">
                <p className="text-[13px] leading-5 text-[#334a68]">{item.body}</p>
                {item.id === "nosql" && <StatusPill tone="on">Recommended</StatusPill>}
                <div className="mt-3">
                  <Button
                    variant={enabled ? "primary" : "secondary"}
                    disabled={!enabled}
                    title={enabled ? undefined : "Not part of this lab"}
                    aria-label={`Create ${item.title} account`}
                    onClick={() => go({ name: "cosmos-create" })}
                  >
                    Create
                  </Button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

type CosmosTab = "basics" | "distribution" | "networking" | "backup" | "encryption" | "tags" | "review";

function CosmosCreateView({ sim, go, onCreate }: { sim: ServerlessState; go: Go; onCreate: (input: CreateCosmosInput) => string | null }) {
  const [input, setInput] = useState<CreateCosmosInput>(defaultCreateCosmosInput);
  const [workload, setWorkload] = useState<"learning" | "dev" | "production">("learning");
  const [tab, setTab] = useState<CosmosTab>("basics");
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateCreateCosmos(sim, input);
  const valid = !errors.name && !errors.resourceGroup;
  const show = (error: string | null) => (visited || (error && input.name.trim() && error !== "The value must not be empty.") ? error : null);
  const update = (change: Partial<CreateCosmosInput>) => {
    setInput((current) => ({ ...current, ...change }));
    setSubmitError(null);
  };
  const enabled = new Set<CosmosTab>(["basics", "review"]);
  const tabs = (
    [
      ["basics", "Basics"],
      ["distribution", "Global Distribution"],
      ["networking", "Networking"],
      ["backup", "Backup Policy"],
      ["encryption", "Encryption"],
      ["tags", "Tags"],
      ["review", "Review + create"],
    ] as Array<[CosmosTab, string]>
  ).map(([id, label]) => ({ id, label, enabled: enabled.has(id) }));

  return (
    <AzureCreateWizard<CosmosTab>
      title="Create Azure Cosmos DB Account - Azure Cosmos DB for NoSQL"
      breadcrumbs={[homeCrumb(go), cosmosCrumb(go), { label: "Create Azure Cosmos DB Account" }]}
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        if (next === "review") {
          setVisited(true);
        }
        setTab(next);
      }}
      valid={valid}
      onCreate={() => setSubmitError(onCreate(input))}
      onCancel={() => go({ name: "cosmos-list" })}
    >
      {tab === "basics" && (
        <>
          <p className="text-[13px] leading-6 text-[#334a68]">
            Azure Cosmos DB is a fully managed NoSQL and relational database for modern app development, with automatic and instant scalability.
          </p>
          <ProjectDetails prefix="cosmos" resourceGroup={input.resourceGroup} onResourceGroup={(resourceGroup) => update({ resourceGroup })} error={visited ? errors.resourceGroup : null} />
          <FormSection title="Instance Details">
            <RadioCards
              legend="Workload Type"
              name="cosmos-workload"
              value={workload}
              onChange={setWorkload}
              columns={3}
              options={[
                { value: "learning", label: "Learning", description: "Explore the service with lower cost defaults." },
                { value: "dev", label: "Development/Testing", description: "Build and test apps." },
                { value: "production", label: "Production", description: "Run live apps with production defaults." },
              ]}
            />
            <Field id="cosmos-name" label="Account Name" description={input.name.trim() ? cosmosEndpointPreview(input.name.trim()) : "Becomes part of the account URI, so it must be unique across Azure."} error={show(errors.name)}>
              <TextInput
                id="cosmos-name"
                value={input.name}
                onChange={(event) => update({ name: event.target.value })}
                placeholder="cosmos-products-api"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(show(errors.name)) || undefined}
              />
            </Field>
            <RegionSelect id="cosmos-location" label="Location" value={input.location} onChange={(location) => update({ location })} />
            <RadioCards<CapacityMode>
              legend="Capacity mode"
              name="cosmos-capacity"
              value={input.capacityMode}
              onChange={(capacityMode) => update({ capacityMode })}
              options={[
                {
                  value: "provisioned",
                  label: "Provisioned throughput",
                  description: "Reserve request units per second (RU/s). Best for steady, predictable traffic. Billed every hour for what you reserve.",
                },
                {
                  value: "serverless",
                  label: "Serverless",
                  description: "Pay for the request units each operation uses. Best for spiky or low traffic with idle periods.",
                },
              ]}
            />
            {input.capacityMode === "provisioned" ? (
              <Toggle label="Apply Free Tier Discount" checked={input.freeTier} onChange={(freeTier) => update({ freeTier })} onLabel="Apply" offLabel="Do Not Apply" />
            ) : (
              <Alert kind="info">Serverless accounts run in one region and bill per request. There&apos;s no throughput to size, and an idle API costs almost nothing.</Alert>
            )}
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          <ReviewErrors errors={[["Resource group", errors.resourceGroup], ["Account Name", errors.name]]} />
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource Group", input.resourceGroup || "None"],
              ["Location", regionLabel(input.location)],
              ["Account Name", input.name.trim() || "None"],
              ["API", "Azure Cosmos DB for NoSQL"],
              ["Capacity mode", input.capacityMode === "serverless" ? "Serverless" : "Provisioned throughput"],
              ["Free Tier Discount", input.capacityMode === "provisioned" && input.freeTier ? "Apply" : "Not applied"],
              ["Backup Policy", "Periodic (default)"],
            ]}
          />
          {submitError && <Alert kind="error">{submitError}</Alert>}
        </>
      )}
    </AzureCreateWizard>
  );
}

const cosmosEndpointPreview = (name: string) => `URI: https://${name}.documents.azure.com:443/`;

const COSMOS_PAGE_LABEL: Record<CosmosPage, string | null> = {
  overview: null,
  activity: "Activity log",
  iam: "Access control (IAM)",
  "data-explorer": "Data Explorer",
  keys: "Keys",
  "data-roles": "Data plane role assignments (simulated)",
};

function CosmosAccountView({
  sim,
  account,
  page,
  startWithNewContainer,
  go,
  onDelete,
  onCreateContainer,
  onDeleteContainer,
  onAssignRole,
  onRemoveRole,
}: {
  sim: ServerlessState;
  account: CosmosAccount;
  page: CosmosPage;
  startWithNewContainer: boolean;
  go: Go;
  onDelete: () => void;
  onCreateContainer: (input: NewContainerInput) => string | null;
  onDeleteContainer: (database: string, container: string) => string | null;
  onAssignRole: (role: CosmosDataRole, functionApp: string) => string | null;
  onRemoveRole: (id: string) => string | null;
}) {
  const open = (next: CosmosPage, newContainer = false) => go({ name: "cosmos", account: account.name, page: next, newContainer });
  return (
    <div>
      <ResourceHeader
        title={pageTitle(account.name, COSMOS_PAGE_LABEL[page])}
        subtitle="Azure Cosmos DB account"
        crumbs={[homeCrumb(go), cosmosCrumb(go), { label: account.name }]}
        icon={<TableGlyph width={20} height={20} />}
      />
      {page === "overview" && <CosmosOverview sim={sim} account={account} onDelete={onDelete} onAddContainer={() => open("data-explorer", true)} />}
      {page === "activity" && <ActivityLog sim={sim} resource={account.name} />}
      {page === "iam" && <CosmosIam account={account} onOpenDataRoles={() => open("data-roles")} />}
      {page === "data-explorer" && (
        <DataExplorer account={account} startWithNewContainer={startWithNewContainer} onCreate={onCreateContainer} onDeleteContainer={onDeleteContainer} />
      )}
      {page === "keys" && <CosmosKeys account={account} />}
      {page === "data-roles" && <DataRolesPage sim={sim} account={account} onAssign={onAssignRole} onRemove={onRemoveRole} />}
    </div>
  );
}

function CosmosOverview({ sim, account, onDelete, onAddContainer }: { sim: ServerlessState; account: CosmosAccount; onDelete: () => void; onAddContainer: () => void }) {
  const containers = account.databases.flatMap((db) => db.containers.map((container) => ({ db: db.id, ...container })));
  return (
    <>
      <CommandBar>
        <Command label="+ Add Container" icon={<PlusIcon width={14} height={14} />} onClick={onAddContainer} />
        {refreshCommand}
        <Command label="Move" />
        <Command label="Delete account" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
        <Command label="Data Migration" />
        <Command label="Feedback" />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Status", value: <StatusIndicator tone="ok">Online</StatusIndicator> },
          { label: "Resource group", value: account.resourceGroup },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Subscription ID", value: SUBSCRIPTION_ID },
          { label: "Location", value: regionLabel(account.location) },
          { label: "Read Locations", value: regionLabel(account.location) },
          { label: "Write Locations", value: regionLabel(account.location) },
          { label: "URI", value: <span className="break-all font-mono text-[12.5px]">{account.endpoint}</span> },
          { label: "Capacity mode", value: account.capacityMode === "serverless" ? "Serverless" : "Provisioned throughput" },
          { label: "Free tier discount", value: account.freeTier ? "Opted In" : "Not applied" },
          { label: "Backup policy", value: "Periodic" },
          { label: "Data plane role assignments", value: String(account.roleAssignments.length) },
        ]}
      />
      <Card title="Containers">
        <div className="border-t border-[#eef2f7] px-5 py-4">
          {containers.length === 0 ? (
            <p className="text-[13px] text-[#536780]">No containers yet. Choose + Add Container or open Data Explorer to create one.</p>
          ) : (
            <ul className="space-y-1 text-[13px]">
              {containers.map((container) => (
                <li key={`${container.db}/${container.id}`}>
                  <span className="font-semibold">
                    {container.db} / {container.id}
                  </span>{" "}
                  <span className="text-[#536780]">
                    partition key {container.partitionKey} · {container.items.length} item{container.items.length === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
      {sim.functionApps.length > 0 && account.roleAssignments.length === 0 && (
        <div className="mt-4">
          <Alert kind="info">
            No identity can read or write data in this account yet. Give the function app access on Settings &gt; Data plane role assignments (simulated).
          </Alert>
        </div>
      )}
    </>
  );
}

function CosmosIam({ account, onOpenDataRoles }: { account: CosmosAccount; onOpenDataRoles: () => void }) {
  return (
    <>
      <CommandBar>
        <Command label="+ Add" />
        <Command label="Download role assignments" />
        <Command label="Edit columns" />
        {refreshCommand}
      </CommandBar>
      <div className="mb-4">
        <Alert kind="info" title="Data access uses Cosmos DB data plane roles">
          Roles here (Azure RBAC, the control plane) let people manage the account: change settings, read keys or delete it. They don&apos;t let an identity
          read or write items. Item access comes from Cosmos DB data plane roles such as Cosmos DB Built-in Data Contributor. In the real portal you
          assign those with the Azure CLI (az cosmosdb sql role assignment create), PowerShell or Bicep. This lab simulates that on a portal page.
          <div className="mt-2">
            <Button variant="primary" onClick={onOpenDataRoles}>
              Open Data plane role assignments (simulated)
            </Button>
          </div>
        </Alert>
      </div>
      <DataTable
        variant="azure"
        label="Role assignments"
        rows={[{ role: "Owner", member: "Sandbox user", scope: "Subscription (Inherited)" }]}
        rowKey={(row) => row.role}
        columns={[
          { header: "Role", cell: (row) => row.role },
          { header: "Name", cell: (row) => row.member },
          { header: "Type", cell: () => "User" },
          { header: "Scope", cell: (row) => row.scope },
        ]}
      />
      <p className="mt-2 text-[12.5px] text-[#536780]">Account: {account.name}</p>
    </>
  );
}

function CosmosKeys({ account }: { account: CosmosAccount }) {
  return (
    <>
      <Tabs label="Keys" tabs={[{ id: "rw", label: "Read-write Keys" }, { id: "ro", label: "Read-only Keys", disabled: true }]} active="rw" onChange={() => undefined} />
      <div className="mb-4">
        <Alert kind="info">
          This lab doesn&apos;t use keys. The functions sign in with their managed identity and only need the URI. Keys give full access to the account
          and must be rotated if they leak; a managed identity has no secret to leak.
        </Alert>
      </div>
      <Card>
        <div className="space-y-4 px-5 py-4">
          <CopyField label="URI" value={account.endpoint} />
          <CopyField label="PRIMARY KEY" value="••••••••••••••••••••••••••••••••••••••••" />
          <CopyField label="SECONDARY KEY" value="••••••••••••••••••••••••••••••••••••••••" />
        </div>
      </Card>
    </>
  );
}

function DataExplorer({
  account,
  startWithNewContainer,
  onCreate,
  onDeleteContainer,
}: {
  account: CosmosAccount;
  startWithNewContainer: boolean;
  onCreate: (input: NewContainerInput) => string | null;
  onDeleteContainer: (database: string, container: string) => string | null;
}) {
  const [panelOpen, setPanelOpen] = useState(startWithNewContainer);
  const [selected, setSelected] = useState<{ database: string; container: string } | null>(null);
  const [tab, setTab] = useState<"items" | "settings">("items");
  const [item, setItem] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const all = account.databases.flatMap((db) => db.containers.map((container) => ({ database: db.id, container: container.id })));
  const target = selected && findContainer(account, selected.database, selected.container) ? selected : all[0] ?? null;
  const container = target ? findContainer(account, target.database, target.container) : undefined;
  const pkProperty = container?.partitionKey.replace(/^\//, "").split("/")[0] ?? "";
  const openItem = container?.items.find((entry) => entry.id === item);

  return (
    <div>
      <CommandBar>
        <Command label="New Container" icon={<PlusIcon width={14} height={14} />} onClick={() => setPanelOpen(true)} />
        <Command label="New Database" />
        <Command label="New SQL Query" />
        <Command label="Open Query" />
        <Command label="Upload Item" />
        <Command label="Settings" />
      </CommandBar>
      <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        <div aria-label="Data Explorer resources" role="group" className="rounded-xl border border-[#d7e2f2] bg-white p-3 text-[13px]">
          <p className="text-[11.5px] font-bold tracking-[0.06em] text-[#536780]">DATA</p>
          <p className="mt-0.5 text-[11.5px] text-[#8b98aa]">NOSQL API</p>
          {account.databases.length === 0 && <p className="mt-3 text-[12.5px] text-[#536780]">No databases yet. Select New Container to create one.</p>}
          <ul className="mt-2 space-y-1">
            {account.databases.map((db) => (
              <li key={db.id}>
                <p className="px-1 font-semibold text-[#142d4e]">{db.id}</p>
                <ul className="ml-3 mt-0.5 space-y-0.5">
                  {db.containers.map((entry) => {
                    const active = target?.database === db.id && target.container === entry.id;
                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          aria-current={active ? "true" : undefined}
                          onClick={() => {
                            setSelected({ database: db.id, container: entry.id });
                            setItem(null);
                          }}
                          className={`w-full rounded-md px-2 py-1 text-left ${active ? "bg-[#edf3ff] font-semibold text-[#1d42b0]" : "text-[#334a68] hover:bg-[#f1f5fc]"}`}
                        >
                          {entry.id}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0 rounded-xl border border-[#d7e2f2] bg-white p-4">
          {!container || !target ? (
            <div className="px-5 py-8 text-center">
              <p className="font-semibold">Welcome to Data Explorer</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] text-[#536780]">Create a database and a container to start storing JSON items.</p>
              <Button variant="primary" className="mt-4" onClick={() => setPanelOpen(true)}>
                New Container
              </Button>
            </div>
          ) : (
            <>
              <h2 className="mb-2 text-[15px] font-bold">
                {target.database} / {container.id}
              </h2>
              <Tabs
                label="Container"
                tabs={[
                  { id: "items", label: "Items" },
                  { id: "settings", label: "Settings" },
                ]}
                active={tab}
                onChange={setTab}
              />
              {tab === "items" && (
                <>
                  <p className="mb-3 text-[12.5px] text-[#536780]">
                    Items are written by the API in this lab: send requests from API Management&apos;s Test tab, then come back and choose Refresh.
                  </p>
                  <div className="grid gap-3 md:grid-cols-[220px_minmax(0,1fr)]">
                    <table aria-label={`Items in ${container.id}`} className="w-full text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                          <th scope="col" className="px-2 py-1.5">id</th>
                          <th scope="col" className="px-2 py-1.5">{container.partitionKey}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {container.items.map((entry) => (
                          <tr key={`${entry.id}-${String(entry[pkProperty])}`} className="border-b border-[#eef2f7]">
                            <td className="px-2 py-1.5">
                              <RowLink onClick={() => setItem(entry.id)}>{entry.id}</RowLink>
                            </td>
                            <td className="px-2 py-1.5">{String(entry[pkProperty] ?? "")}</td>
                          </tr>
                        ))}
                        {container.items.length === 0 && (
                          <tr>
                            <td colSpan={2} className="px-2 py-3 text-[12.5px] text-[#536780]">
                              No items yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                    <pre aria-label="Item JSON" className="min-h-[120px] overflow-x-auto rounded-md bg-[#f5f7fb] p-3 font-mono text-[12px] leading-5 text-[#142d4e]">
                      {openItem ? JSON.stringify(openItem, null, 2) : "Select an item to see its JSON."}
                    </pre>
                  </div>
                </>
              )}
              {tab === "settings" && (
                <div className="space-y-3">
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <KeyValue label="Partition key">{container.partitionKey}</KeyValue>
                    <KeyValue label="Throughput">{account.capacityMode === "serverless" ? "Serverless: billed per request" : "400 RU/s (manual)"}</KeyValue>
                    <KeyValue label="Indexing policy">Consistent, all paths</KeyValue>
                    <KeyValue label="Time to Live">Off</KeyValue>
                  </dl>
                  <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                    Delete Container
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {panelOpen && (
        <NewContainerPanel
          account={account}
          onClose={() => setPanelOpen(false)}
          onCreate={(input) => {
            const error = onCreate(input);
            if (!error) {
              setPanelOpen(false);
              setSelected({ database: input.databaseId.trim(), container: input.containerId.trim() });
            }
            return error;
          }}
        />
      )}
      {confirmDelete && target && (
        <ConfirmDialog
          title="Delete Container"
          description={<p>Deleting the container deletes all of its items. You can&apos;t undo this.</p>}
          phrase={target.container}
          confirmLabel="OK"
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => {
            onDeleteContainer(target.database, target.container);
            setConfirmDelete(false);
            setSelected(null);
          }}
        />
      )}
    </div>
  );
}

function NewContainerPanel({ account, onClose, onCreate }: { account: CosmosAccount; onClose: () => void; onCreate: (input: NewContainerInput) => string | null }) {
  const [databaseMode, setDatabaseMode] = useState<"new" | "existing">(account.databases.length > 0 ? "existing" : "new");
  const [newDatabase, setNewDatabase] = useState("");
  const [existingDatabase, setExistingDatabase] = useState(account.databases[0]?.id ?? "");
  const [containerId, setContainerId] = useState("");
  const [partitionKey, setPartitionKey] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formId = "new-container-form";
  const input: NewContainerInput = { databaseMode, databaseId: databaseMode === "new" ? newDatabase : existingDatabase, containerId, partitionKey };
  const errors = validateNewContainer(account, input);

  function submit(event: FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    if (errors.database || errors.container || errors.partitionKey) {
      return;
    }
    setError(onCreate(input));
  }

  return (
    <Modal
      side
      title="New Container"
      onClose={onClose}
      footer={
        <Button type="submit" form={formId} variant="primary">
          OK
        </Button>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        <fieldset>
          <legend className="text-[13px] font-semibold">Database id</legend>
          <div className="mt-1.5 flex gap-4 text-[13px]">
            <label className="flex items-center gap-2">
              <input type="radio" name="db-mode" checked={databaseMode === "new"} onChange={() => setDatabaseMode("new")} className="size-4 accent-[#2453d4]" />
              Create new
            </label>
            <label className={`flex items-center gap-2 ${account.databases.length === 0 ? "text-[#a7b2c2]" : ""}`}>
              <input
                type="radio"
                name="db-mode"
                checked={databaseMode === "existing"}
                disabled={account.databases.length === 0}
                onChange={() => setDatabaseMode("existing")}
                className="size-4 accent-[#2453d4]"
              />
              Use existing
            </label>
          </div>
          <div className="mt-2">
            {databaseMode === "new" ? (
              <Field id="new-db" label={<span className="sr-only">New database id</span>} error={showErrors ? errors.database : null}>
                <TextInput id="new-db" value={newDatabase} onChange={(event) => setNewDatabase(event.target.value)} placeholder="Type a new database id" autoComplete="off" spellCheck={false} />
              </Field>
            ) : (
              <Field id="existing-db" label={<span className="sr-only">Existing database id</span>} error={showErrors ? errors.database : null}>
                <Select id="existing-db" value={existingDatabase} onChange={setExistingDatabase} options={account.databases.map((db) => ({ value: db.id, label: db.id }))} />
              </Field>
            )}
          </div>
        </fieldset>
        {account.capacityMode === "serverless" ? (
          <Alert kind="info">This is a serverless account, so you don&apos;t set throughput. You&apos;re billed for the request units (RUs) each operation uses.</Alert>
        ) : (
          <Alert kind="warning">This account uses provisioned throughput. New containers get 400 RU/s (manual), billed every hour even when idle.</Alert>
        )}
        <Field id="container-id" label="Container id" description="Unique within the database." error={showErrors ? errors.container : null}>
          <TextInput id="container-id" value={containerId} onChange={(event) => setContainerId(event.target.value)} placeholder="e.g., Container1" autoComplete="off" spellCheck={false} />
        </Field>
        <Field
          id="partition-key"
          label="Partition key"
          description="The property Cosmos DB uses to spread items across partitions. Pick one with many values that your queries filter on. It can't be changed later."
          error={showErrors ? errors.partitionKey : null}
        >
          <TextInput id="partition-key" value={partitionKey} onChange={(event) => setPartitionKey(event.target.value)} placeholder="/pk" autoComplete="off" spellCheck={false} />
        </Field>
        <Button variant="link" disabled title="Not part of this lab">
          + Add hierarchical partition key
        </Button>
        {error && <Alert kind="error">{error}</Alert>}
      </form>
    </Modal>
  );
}

function DataRolesPage({
  sim,
  account,
  onAssign,
  onRemove,
}: {
  sim: ServerlessState;
  account: CosmosAccount;
  onAssign: (role: CosmosDataRole, functionApp: string) => string | null;
  onRemove: (id: string) => string | null;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [panel, setPanel] = useState(false);
  return (
    <>
      <div className="mb-4">
        <Alert kind="info" title="Simulated page">
          The real portal has no page for this. You create Cosmos DB data plane role assignments with the Azure CLI command az cosmosdb sql role
          assignment create (or PowerShell or Bicep). This page runs the same assignment so you can see how it works.
        </Alert>
      </div>
      <CommandBar>
        <Command label="+ Add role assignment" icon={<PlusIcon width={14} height={14} />} onClick={() => setPanel(true)} />
        <Command
          label="Remove"
          icon={<TrashIcon width={14} height={14} />}
          onClick={
            selected.length > 0
              ? () => {
                  onRemove(selected[0]);
                  setSelected([]);
                }
              : undefined
          }
          title={selected.length > 0 ? undefined : "Select a role assignment first"}
        />
        {refreshCommand}
      </CommandBar>
      <DataTable
        variant="azure"
        label="Data plane role assignments"
        selectable
        selected={selected}
        onSelect={setSelected}
        rows={account.roleAssignments}
        rowKey={(row) => row.id}
        columns={[
          { header: "Role", cell: (row) => row.role, text: (row) => row.role },
          { header: "Member", cell: (row) => `${row.principalName} (system-assigned identity)`, text: (row) => row.principalName },
          { header: "Principal ID", cell: (row) => <span className="font-mono text-[12px]">{row.principalId}</span> },
          { header: "Scope", cell: (row) => (row.scope === "/" ? "/ (whole account)" : row.scope) },
        ]}
        emptyTitle="No data plane role assignments"
        emptyBody="No identity can read or write items in this account yet."
      />
      {panel && (
        <AddDataRolePanel
          sim={sim}
          account={account}
          onClose={() => setPanel(false)}
          onAssign={(role, app) => {
            const error = onAssign(role, app);
            if (!error) {
              setPanel(false);
            }
            return error;
          }}
        />
      )}
    </>
  );
}

function AddDataRolePanel({
  sim,
  account,
  onClose,
  onAssign,
}: {
  sim: ServerlessState;
  account: CosmosAccount;
  onClose: () => void;
  onAssign: (role: CosmosDataRole, functionApp: string) => string | null;
}) {
  const [role, setRole] = useState<CosmosDataRole>("Cosmos DB Built-in Data Reader");
  const [member, setMember] = useState("");
  const [error, setError] = useState<string | null>(null);
  const app = findFunctionApp(sim, member);
  const roleId = DATA_ROLES.find((item) => item.value === role)!.id;
  return (
    <Modal
      side
      title="Add role assignment"
      onClose={onClose}
      footer={
        <>
          <Button
            variant="primary"
            onClick={() => setError(member ? onAssign(role, member) : "Select a member.")}
          >
            Review + assign
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="data-role" label="Role" description={DATA_ROLES.find((item) => item.value === role)!.description}>
          <Select id="data-role" value={role} onChange={(value) => setRole(value as CosmosDataRole)} options={DATA_ROLES.map((item) => ({ value: item.value, label: item.value }))} />
        </Field>
        <Field id="data-role-type" label="Assign access to">
          <Select id="data-role-type" value="mi" onChange={() => undefined} options={[{ value: "mi", label: "Managed identity" }, { value: "user", label: "User, group, or service principal", disabled: true }]} />
        </Field>
        <Field id="data-role-member" label="Members" description="System-assigned managed identities of function apps in this subscription.">
          <Select
            id="data-role-member"
            value={member}
            onChange={setMember}
            options={[
              { value: "", label: "Select a member" },
              ...sim.functionApps.map((item) => ({
                value: item.name,
                label: item.identity.enabled ? `${item.name} (Function App)` : `${item.name} (no system-assigned identity)`,
              })),
            ]}
          />
        </Field>
        <KeyValue label="Scope">/ (the whole account {account.name})</KeyValue>
        <div>
          <p className="text-[12.5px] font-semibold text-[#536780]">Equivalent Azure CLI command</p>
          <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-[#f5f7fb] p-3 font-mono text-[11.5px] leading-5 text-[#142d4e]">
            {`az cosmosdb sql role assignment create \\\n  --account-name ${account.name} \\\n  --resource-group ${account.resourceGroup} \\\n  --role-definition-id ${roleId} \\\n  --principal-id ${app?.identity.principalId ?? "<principal-id>"} \\\n  --scope "/"`}
          </pre>
        </div>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Function App                                                           */
/* ---------------------------------------------------------------------- */

function FunctionAppListView({ sim, go }: { sim: ServerlessState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: FUNC_LABEL }]} />
      <PageHeading title={FUNC_LABEL} description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "func-plan" })} />
        <Command label="Manage view" />
        {refreshCommand}
        <Command label="Export to CSV" />
        <Command label="Open query" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Function apps"
        filterPlaceholder="Filter for any field..."
        rows={sim.functionApps}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "func", app: row.name, page: "overview" })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Running</StatusIndicator> },
          { header: "Location", cell: (row) => regionLabel(row.region) },
          { header: "Pricing Tier", cell: (row) => planLabel(row.plan), text: (row) => planLabel(row.plan) },
          { header: "Runtime Stack", cell: (row) => `${row.runtime} ${row.version}` },
          { header: "Resource group", cell: (row) => row.resourceGroup },
        ]}
        emptyTitle="No function apps to display"
        emptyBody="Run event-driven code without managing servers. Create a function app to host your functions."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "func-plan" })}>
            Create
          </Button>
        }
      />
    </div>
  );
}

function HostingPlanView({ go }: { go: Go }) {
  const [plan, setPlan] = useState<HostingPlan>("flex");
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), funcCrumb(go), { label: "Create Function App" }]} />
      <PageHeading title="Create Function App" description="Select a hosting option. The hosting plan decides how your app scales, what resources each instance gets, and how you're billed." />
      <Card>
        <div className="px-5 py-4">
          <RadioCards<HostingPlan>
            legend="Hosting plans"
            name="hosting-plan"
            value={plan}
            onChange={setPlan}
            columns={2}
            options={HOSTING_PLANS.map((item) => ({ value: item.value, label: item.label, badge: item.badge, description: `${item.description} ${item.billing}.` }))}
          />
        </div>
      </Card>
      <div className="mt-4 flex gap-2">
        <Button variant="primary" onClick={() => go({ name: "func-create", plan })}>
          Select
        </Button>
        <Button variant="ghost" onClick={() => go({ name: "func-list" })}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

type FuncTab = "basics" | "storage" | "networking" | "monitoring" | "deployment" | "identity" | "tags" | "review";

function FunctionAppCreateView({ sim, plan, go, onCreate }: { sim: ServerlessState; plan: HostingPlan; go: Go; onCreate: (input: CreateFunctionAppInput) => string | null }) {
  const [input, setInput] = useState<CreateFunctionAppInput>(() => defaultCreateFunctionAppInput(plan));
  const [tab, setTab] = useState<FuncTab>("basics");
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateCreateFunctionApp(sim, input);
  const valid = !errors.name && !errors.resourceGroup;
  const show = (error: string | null) => (visited || (error && input.name.trim() && error !== "The value must not be empty.") ? error : null);
  const update = (change: Partial<CreateFunctionAppInput>) => {
    setInput((current) => ({ ...current, ...change }));
    setSubmitError(null);
  };
  const enabled = new Set<FuncTab>(["basics", "identity", "review"]);
  const tabs = (
    [
      ["basics", "Basics"],
      ["storage", "Storage"],
      ["networking", "Networking"],
      ["monitoring", "Monitoring"],
      ["deployment", "Deployment"],
      ["identity", "Identity"],
      ["tags", "Tags"],
      ["review", "Review + create"],
    ] as Array<[FuncTab, string]>
  ).map(([id, label]) => ({ id, label, enabled: enabled.has(id) }));
  const planInfo = HOSTING_PLANS.find((item) => item.value === plan)!;

  return (
    <AzureCreateWizard<FuncTab>
      title={`Create Function App (${planLabel(plan)})`}
      breadcrumbs={[homeCrumb(go), funcCrumb(go), { label: "Create Function App", onClick: () => go({ name: "func-plan" }) }, { label: planLabel(plan) }]}
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        if (next === "review") {
          setVisited(true);
        }
        setTab(next);
      }}
      valid={valid}
      onCreate={() => setSubmitError(onCreate(input))}
      onCancel={() => go({ name: "func-list" })}
    >
      {tab === "basics" && (
        <>
          <p className="text-[13px] leading-6 text-[#334a68]">
            Create a function app, which lets you group functions as a logical unit for easier management, deployment and sharing of resources.
          </p>
          <ProjectDetails prefix="func" resourceGroup={input.resourceGroup} onResourceGroup={(resourceGroup) => update({ resourceGroup })} error={visited ? errors.resourceGroup : null} />
          <FormSection title="Instance Details">
            <Field id="func-name" label="Function App name" description={input.name.trim() ? `${input.name.trim().toLowerCase()}.azurewebsites.net` : ".azurewebsites.net"} error={show(errors.name)}>
              <TextInput
                id="func-name"
                value={input.name}
                onChange={(event) => update({ name: event.target.value })}
                placeholder="func-products-api"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(show(errors.name)) || undefined}
              />
            </Field>
            <RegionSelect id="func-region" value={input.region} onChange={(region) => update({ region })} />
            <Field id="func-runtime" label="Runtime stack">
              <Select
                id="func-runtime"
                value="node"
                onChange={() => undefined}
                options={[
                  { value: "node", label: "Node.js" },
                  { value: "dotnet", label: ".NET", disabled: true },
                  { value: "python", label: "Python", disabled: true },
                  { value: "java", label: "Java", disabled: true },
                  { value: "powershell", label: "PowerShell Core", disabled: true },
                ]}
              />
            </Field>
            <Field id="func-version" label="Version">
              <Select
                id="func-version"
                value={input.version}
                onChange={(version) => update({ version: version as RuntimeVersion })}
                options={[
                  { value: "22", label: "22 LTS" },
                  { value: "20", label: "20 LTS" },
                ]}
              />
            </Field>
            {plan === "flex" && (
              <Field id="func-memory" label="Instance size">
                <Select id="func-memory" value="2048" onChange={() => undefined} options={[{ value: "2048", label: "2048 MB" }, { value: "4096", label: "4096 MB", disabled: true }]} />
              </Field>
            )}
          </FormSection>
          <FormSection title="Hosting">
            <KeyValue label="Hosting plan">{planInfo.label}</KeyValue>
            <p className="text-[12.5px] text-[#536780]">
              {planInfo.billing}. To pick another plan, go back to{" "}
              <button type="button" className="font-semibold text-[#2453d4] underline" onClick={() => go({ name: "func-plan" })}>
                Select a hosting option
              </button>
              .
            </p>
          </FormSection>
        </>
      )}
      {tab === "identity" && (
        <FormSection
          title="System assigned managed identity"
          description="A system-assigned managed identity is tied to this app and deleted with it. Azure manages its credentials, so your code can sign in to other Azure services, like Cosmos DB, without keys or connection strings."
        >
          <Toggle label="System assigned managed identity" checked={input.identity} onChange={(identity) => update({ identity })} onLabel="On" offLabel="Off" />
        </FormSection>
      )}
      {tab === "review" && (
        <>
          <ReviewErrors errors={[["Resource group", errors.resourceGroup], ["Function App name", errors.name]]} />
          <Card title="Cost" className="mt-1">
            <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#334a68]">
              {planInfo.label}: {planInfo.billing.toLowerCase()}. Nothing is billed in this lab.
            </p>
          </Card>
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource Group", input.resourceGroup || "None"],
              ["Name", input.name.trim() || "None"],
              ["Region", regionLabel(input.region)],
              ["Runtime stack", `Node.js ${input.version} LTS`],
              ["Hosting plan", planInfo.label],
              ["Operating System", "Linux"],
            ]}
          />
          <ReviewSection title="Identity" items={[["System assigned managed identity", input.identity ? "On" : "Off"]]} />
          {submitError && <Alert kind="error">{submitError}</Alert>}
        </>
      )}
    </AzureCreateWizard>
  );
}

const APP_PAGE_LABEL: Record<AppPage, string | null> = {
  overview: null,
  activity: "Activity log",
  functions: "Functions",
  env: "Environment variables",
  identity: "Identity",
};

function FunctionAppView({
  sim,
  app,
  page,
  go,
  onDelete,
  onCreateFunction,
  onDeleteFunction,
  onSaveSettings,
  onSaveIdentity,
}: {
  sim: ServerlessState;
  app: FunctionApp;
  page: AppPage;
  go: Go;
  onDelete: () => void;
  onCreateFunction: (input: NewFunctionInput) => string | null;
  onDeleteFunction: (fn: string) => string | null;
  onSaveSettings: (settings: AppSetting[]) => string | null;
  onSaveIdentity: (enabled: boolean) => string | null;
}) {
  return (
    <div>
      <ResourceHeader
        title={pageTitle(app.name, APP_PAGE_LABEL[page])}
        subtitle="Function App"
        crumbs={[homeCrumb(go), funcCrumb(go), { label: app.name }]}
        icon={<ServerGlyph width={20} height={20} />}
      />
      {page === "overview" && <FunctionAppOverview app={app} go={go} onDelete={onDelete} onCreateFunction={onCreateFunction} onDeleteFunction={onDeleteFunction} />}
      {page === "activity" && <ActivityLog sim={sim} resource={app.name} />}
      {page === "functions" && <FunctionsPage app={app} go={go} onCreate={onCreateFunction} onDelete={onDeleteFunction} />}
      {page === "env" && <EnvironmentPage sim={sim} app={app} onSave={onSaveSettings} />}
      {page === "identity" && <IdentityPage app={app} onSave={onSaveIdentity} />}
    </div>
  );
}

function FunctionAppOverview({
  app,
  go,
  onDelete,
  onCreateFunction,
  onDeleteFunction,
}: {
  app: FunctionApp;
  go: Go;
  onDelete: () => void;
  onCreateFunction: (input: NewFunctionInput) => string | null;
  onDeleteFunction: (fn: string) => string | null;
}) {
  return (
    <>
      <CommandBar>
        <Command label="Browse" />
        {refreshCommand}
        <Command label="Stop" />
        <Command label="Restart" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
        <Command label="Download publish profile" />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Resource group", value: app.resourceGroup },
          { label: "Status", value: <StatusIndicator tone="ok">Running</StatusIndicator> },
          { label: "Location", value: regionLabel(app.region) },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Default domain", value: <span className="break-all font-mono text-[12.5px]">{app.hostname}</span> },
          { label: "Operating System", value: "Linux" },
          { label: "Hosting plan", value: planLabel(app.plan) },
          { label: "Runtime version", value: `Node.js ${app.version}` },
          { label: "Managed identity", value: app.identity.enabled ? "System assigned: On" : "Off" },
        ]}
      />
      <Tabs
        label="Overview"
        tabs={[
          { id: "functions", label: "Functions" },
          { id: "metrics", label: "Metrics", disabled: true },
          { id: "properties", label: "Properties", disabled: true },
          { id: "notifications", label: "Notifications", disabled: true },
        ]}
        active="functions"
        onChange={() => undefined}
      />
      <FunctionsTable app={app} go={go} onCreate={onCreateFunction} onDelete={onDeleteFunction} />
    </>
  );
}

function FunctionsPage({ app, go, onCreate, onDelete }: { app: FunctionApp; go: Go; onCreate: (input: NewFunctionInput) => string | null; onDelete: (fn: string) => string | null }) {
  return <FunctionsTable app={app} go={go} onCreate={onCreate} onDelete={onDelete} />;
}

function FunctionsTable({ app, go, onCreate, onDelete }: { app: FunctionApp; go: Go; onCreate: (input: NewFunctionInput) => string | null; onDelete: (fn: string) => string | null }) {
  const [panel, setPanel] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <>
      <CommandBar>
        <Command label="Create function" icon={<PlusIcon width={14} height={14} />} onClick={() => setPanel(true)} />
        {refreshCommand}
        <Command label="Enable" />
        <Command label="Disable" />
        <Command
          label="Delete"
          icon={<TrashIcon width={14} height={14} />}
          onClick={selected.length > 0 ? () => setConfirm(selected[0]) : undefined}
          title={selected.length > 0 ? undefined : "Select a function first"}
        />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Functions"
        filterPlaceholder="Filter by name..."
        selectable
        selected={selected}
        onSelect={setSelected}
        rows={app.functions}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "function", app: app.name, fn: row.name })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Trigger", cell: () => "HTTP" },
          { header: "Methods", cell: (row) => row.methods.join(", "), text: (row) => row.methods.join(" ") },
          { header: "Route", cell: (row) => <span className="font-mono text-[12.5px]">/api/{row.route}</span>, text: (row) => row.route },
          { header: "Authorization level", cell: (row) => authLabel(row.authLevel) },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Enabled</StatusIndicator> },
        ]}
        emptyTitle="No functions yet"
        emptyBody="Choose Create function to add an HTTP trigger."
      />
      {panel && (
        <CreateFunctionPanel
          app={app}
          onClose={() => setPanel(false)}
          onCreate={(input) => {
            const error = onCreate(input);
            if (!error) {
              setPanel(false);
            }
            return error;
          }}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={`Delete ${confirm}`}
          description={<p>Deleting the function removes its trigger. API Management operations that call it start returning 404.</p>}
          phrase={confirm}
          confirmLabel="Delete"
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            onDelete(confirm);
            setConfirm(null);
            setSelected([]);
          }}
        />
      )}
    </>
  );
}

const TEMPLATES = [
  { value: "http", label: "HTTP trigger", description: "A function that runs whenever it receives an HTTP request, responding based on data in the body or query string." },
  { value: "timer", label: "Timer trigger", description: "A function that runs on a schedule.", disabled: true },
  { value: "cosmos", label: "Azure Cosmos DB trigger", description: "A function that runs when documents change in a container.", disabled: true },
  { value: "blob", label: "Azure Blob Storage trigger", description: "A function that runs when a blob is added to a container.", disabled: true },
  { value: "queue", label: "Azure Queue Storage trigger", description: "A function that runs when a message is added to a queue.", disabled: true },
];

function CreateFunctionPanel({ app, onClose, onCreate }: { app: FunctionApp; onClose: () => void; onCreate: (input: NewFunctionInput) => string | null }) {
  const [template, setTemplate] = useState("http");
  const [name, setName] = useState("");
  const [authLevel, setAuthLevel] = useState<AuthLevel>("function");
  const [route, setRoute] = useState("");
  const [methods, setMethods] = useState<HttpMethod[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input: NewFunctionInput = { name, authLevel, route, methods };
  const errors = validateNewFunction(app, input);
  const formId = "create-function-form";

  function submit(event: FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    if (errors.name || errors.route || errors.methods) {
      return;
    }
    setError(onCreate(input));
  }

  return (
    <Modal
      side
      title="Create function"
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary">
            Create
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        <Alert kind="info">
          Simulated: this lab generates the function&apos;s code from these settings. In a real project you write the code in VS Code and deploy it, because
          {app.plan === "flex" ? " Flex Consumption apps" : " Linux apps"} can&apos;t be edited in the portal.
        </Alert>
        <RadioCards legend="Select a template" name="fn-template" value={template} onChange={setTemplate} columns={1} options={TEMPLATES} />
        <h3 className="text-[13.5px] font-bold">Template details</h3>
        <Field id="fn-name" label="Function name" error={showErrors ? errors.name : null}>
          <TextInput id="fn-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="createProduct" autoComplete="off" spellCheck={false} />
        </Field>
        <Field id="fn-auth" label="Authorization level" description={AUTH_LEVELS.find((item) => item.value === authLevel)!.description}>
          <Select id="fn-auth" value={authLevel} onChange={(value) => setAuthLevel(value as AuthLevel)} options={AUTH_LEVELS.map((item) => ({ value: item.value, label: item.label }))} />
        </Field>
        <Field
          id="fn-route"
          label="Route template"
          description={`The URL is https://${app.hostname}/api/${normalizePreview(route) || "<route>"}. Use {id} for a route parameter.`}
          error={showErrors ? errors.route : null}
        >
          <TextInput id="fn-route" value={route} onChange={(event) => setRoute(event.target.value)} placeholder="products/{id}" autoComplete="off" spellCheck={false} />
        </Field>
        <fieldset>
          <legend className="text-[13px] font-semibold text-[#142d4e]">HTTP methods</legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {HTTP_METHODS.map((method) => (
              <Checkbox
                key={method}
                label={method}
                checked={methods.includes(method)}
                onChange={(on) => setMethods((current) => (on ? HTTP_METHODS.filter((item) => item === method || current.includes(item)) : current.filter((item) => item !== method)))}
              />
            ))}
          </div>
          {showErrors && errors.methods && <p className="mt-1.5 text-[12.5px] text-[#b52b3a]">{errors.methods}</p>}
        </fieldset>
        {error && <Alert kind="error">{error}</Alert>}
      </form>
    </Modal>
  );
}

const normalizePreview = (route: string) => route.trim().replace(/^\/+/, "");

function FunctionView({ app, fn, go }: { app: FunctionApp; fn: HttpFunction; go: Go }) {
  const [tab, setTab] = useState<"code" | "integration" | "keys">("code");
  return (
    <div>
      <ResourceHeader
        title={fn.name}
        subtitle="Function"
        crumbs={[homeCrumb(go), funcCrumb(go), { label: app.name, onClick: () => go({ name: "func", app: app.name, page: "functions" }) }, { label: fn.name }]}
        icon={<ServerGlyph width={20} height={20} />}
      />
      <Tabs
        label="Function"
        tabs={[
          { id: "code", label: "Code + Test" },
          { id: "integration", label: "Integration" },
          { id: "invocations", label: "Invocations", disabled: true },
          { id: "logs", label: "Logs", disabled: true },
          { id: "keys", label: "Function Keys" },
        ]}
        active={tab}
        onChange={(next) => setTab(next as "code" | "integration" | "keys")}
      />
      {tab === "code" && (
        <>
          <CommandBar>
            <Command label="Save" />
            <Command label="Discard" />
            {refreshCommand}
            <Command label="Test/Run" title="Test the function through API Management in task 5" />
            <Command label="Get function URL" />
          </CommandBar>
          <div className="mb-3">
            <Alert kind="info">Read-only: this app runs on {planLabel(app.plan)}, so code is deployed from your editor or a pipeline. This is the code the lab generated.</Alert>
          </div>
          <Field id="fn-code" label={`src/functions/${fn.name}.js`}>
            <textarea id="fn-code" readOnly rows={30} value={functionCode(fn)} className={textareaClass} spellCheck={false} />
          </Field>
        </>
      )}
      {tab === "integration" && (
        <div className="grid gap-3 md:grid-cols-3">
          <Card title="Trigger">
            <div className="border-t border-[#eef2f7] px-5 py-4 text-[13px]">
              <p className="font-semibold">HTTP (request)</p>
              <p className="mt-1 text-[#536780]">Methods: {fn.methods.join(", ")}</p>
              <p className="text-[#536780]">Route: /api/{fn.route}</p>
              <p className="text-[#536780]">Authorization level: {authLabel(fn.authLevel)}</p>
            </div>
          </Card>
          <Card title="Function">
            <div className="border-t border-[#eef2f7] px-5 py-4 text-[13px]">
              <p className="font-semibold">{fn.name}</p>
              <p className="mt-1 text-[#536780]">
                Uses {ENDPOINT_SETTING} and the managed identity to reach {LAB_DATABASE}/{LAB_CONTAINER}.
              </p>
            </div>
          </Card>
          <Card title="Outputs">
            <div className="border-t border-[#eef2f7] px-5 py-4 text-[13px]">
              <p className="font-semibold">HTTP ($return)</p>
            </div>
          </Card>
        </div>
      )}
      {tab === "keys" && (
        <DataTable
          variant="azure"
          label="Function keys"
          rows={[{ name: "default" }]}
          rowKey={(row) => row.name}
          columns={[
            { header: "Name", cell: (row) => row.name },
            { header: "Value", cell: () => "Hidden value. Function keys are sent in the x-functions-key header." },
          ]}
        />
      )}
    </div>
  );
}

function EnvironmentPage({ sim, app, onSave }: { sim: ServerlessState; app: FunctionApp; onSave: (settings: AppSetting[]) => string | null }) {
  const [draft, setDraft] = useState<AppSetting[]>(app.appSettings);
  const [showValues, setShowValues] = useState(false);
  const [editing, setEditing] = useState<{ index: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(app.appSettings);
  const endpointHint = sim.accounts[sim.accounts.length - 1]?.endpoint;
  return (
    <>
      <Tabs
        label="Environment variables"
        tabs={[
          { id: "app", label: "App settings" },
          { id: "conn", label: "Connection strings", disabled: true },
        ]}
        active="app"
        onChange={() => undefined}
      />
      <p className="mb-3 max-w-3xl text-[13px] leading-5 text-[#334a68]">
        App settings are passed to your code as environment variables. The functions read {ENDPOINT_SETTING} to find the Cosmos DB account
        {endpointHint ? ` (for example ${endpointHint})` : ""}. No key is needed because the app signs in with its managed identity.
      </p>
      <CommandBar>
        <Command label="+ Add" icon={<PlusIcon width={14} height={14} />} onClick={() => setEditing({ index: null })} />
        {refreshCommand}
        <Command label={showValues ? "Hide values" : "Show values"} onClick={() => setShowValues((value) => !value)} />
        <Command label="Advanced edit" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="App settings"
        filterPlaceholder="Filter settings..."
        rows={draft.map((setting, index) => ({ ...setting, index }))}
        rowKey={(row) => row.name || `new-${row.index}`}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => setEditing({ index: row.index })}>{row.name}</RowLink>, text: (row) => row.name },
          {
            header: "Value",
            cell: (row) => (showValues ? <span className="break-all font-mono text-[12px]">{row.value}</span> : <span className="text-[#536780]">Hidden value. Select Show values to view.</span>),
          },
          { header: "Source", cell: () => "App Service" },
          {
            header: "Delete",
            cell: (row) => (
              <button
                type="button"
                aria-label={`Delete ${row.name}`}
                className="text-[#b52b3a] hover:underline"
                onClick={() => setDraft((current) => current.filter((_, index) => index !== row.index))}
              >
                <TrashIcon width={14} height={14} />
              </button>
            ),
          },
        ]}
      />
      {error && (
        <div className="mt-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-4 flex gap-2">
        <Button
          variant="primary"
          disabled={!changed}
          onClick={() => {
            setError(onSave(draft));
          }}
        >
          Apply
        </Button>
        <Button disabled={!changed} onClick={() => setDraft(app.appSettings)}>
          Discard
        </Button>
      </div>
      {editing && (
        <SettingPanel
          setting={editing.index === null ? null : draft[editing.index]}
          onClose={() => setEditing(null)}
          onApply={(setting) => {
            setDraft((current) => (editing.index === null ? [...current, setting] : current.map((item, index) => (index === editing.index ? setting : item))));
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

function SettingPanel({ setting, onClose, onApply }: { setting: AppSetting | null; onClose: () => void; onApply: (setting: AppSetting) => void }) {
  const [name, setName] = useState(setting?.name ?? "");
  const [value, setValue] = useState(setting?.value ?? "");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      side
      title={setting ? "Edit application setting" : "Add application setting"}
      onClose={onClose}
      footer={
        <>
          <Button
            variant="primary"
            onClick={() => {
              if (!name.trim()) {
                setError("App setting name is required.");
                return;
              }
              if (!/^[A-Za-z0-9._]+$/.test(name.trim())) {
                setError("App setting names can only contain letters, numbers (0-9), periods ('.'), and underscores ('_').");
                return;
              }
              onApply({ name: name.trim(), value });
            }}
          >
            Apply
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="setting-name" label="Name" error={error}>
          <TextInput id="setting-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
        <Field id="setting-value" label="Value">
          <TextInput id="setting-value" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
        <Checkbox label="Deployment slot setting" checked={false} onChange={() => undefined} disabled />
      </div>
    </Modal>
  );
}

function IdentityPage({ app, onSave }: { app: FunctionApp; onSave: (enabled: boolean) => string | null }) {
  const [enabled, setEnabled] = useState(app.identity.enabled);
  const changed = enabled !== app.identity.enabled;
  return (
    <>
      <Tabs
        label="Identity"
        tabs={[
          { id: "system", label: "System assigned" },
          { id: "user", label: "User assigned", disabled: true },
        ]}
        active="system"
        onChange={() => undefined}
      />
      <p className="mb-4 max-w-3xl text-[13px] leading-5 text-[#334a68]">
        A system assigned managed identity is restricted to one resource per identity, and is tied to the lifecycle of this resource. You can grant
        permissions to the managed identity by using Azure role-based access control (RBAC). The managed identity is authenticated with Microsoft Entra ID,
        so you don&apos;t have to store any credentials in code.
      </p>
      <CommandBar>
        <Command label="Save" onClick={changed ? () => onSave(enabled) : undefined} title={changed ? undefined : "No changes to save"} />
        <Command label="Discard" onClick={changed ? () => setEnabled(app.identity.enabled) : undefined} title={changed ? undefined : "No changes to discard"} />
        {refreshCommand}
      </CommandBar>
      <Card>
        <div className="space-y-4 px-5 py-4">
          <Toggle label="Status" checked={enabled} onChange={setEnabled} onLabel="On" offLabel="Off" />
          {changed && !enabled && (
            <Alert kind="warning">
              Turning the identity off deletes it. Its role assignments stop working, and turning it on again creates a new identity that needs new role
              assignments.
            </Alert>
          )}
          {app.identity.enabled && app.identity.principalId && (
            <>
              <CopyField label="Object (principal) ID" value={app.identity.principalId} />
              <Alert kind="info">
                Cosmos DB item access is a data plane role. Assign it on the Cosmos DB account&apos;s Data plane role assignments (simulated) page, not under
                Azure role assignments here.
              </Alert>
            </>
          )}
        </div>
      </Card>
    </>
  );
}

/* ---------------------------------------------------------------------- */
/* API Management                                                         */
/* ---------------------------------------------------------------------- */

function ApimListView({ sim, go }: { sim: ServerlessState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: APIM_LABEL }]} />
      <PageHeading title={APIM_LABEL} description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "apim-create" })} />
        <Command label="Manage view" />
        {refreshCommand}
        <Command label="Export to CSV" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="API Management services"
        filterPlaceholder="Filter for any field..."
        rows={sim.apimServices}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "apim", service: row.name, page: "overview" })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Tier", cell: (row) => row.tier, text: (row) => row.tier },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Online</StatusIndicator> },
          { header: "Location", cell: (row) => regionLabel(row.region) },
          { header: "Gateway URL", cell: (row) => <span className="font-mono text-[12.5px]">{row.gatewayUrl}</span> },
        ]}
        emptyTitle="No API Management services to display"
        emptyBody="Publish APIs to developers, partners and employees securely and at scale."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "apim-create" })}>
            Create
          </Button>
        }
      />
    </div>
  );
}

type ApimTab = "basics" | "monitor" | "vnet" | "identity" | "protocols" | "tags" | "review";

function ApimCreateView({ sim, go, onCreate }: { sim: ServerlessState; go: Go; onCreate: (input: CreateApimInput) => string | null }) {
  const [input, setInput] = useState<CreateApimInput>(defaultCreateApimInput);
  const [tab, setTab] = useState<ApimTab>("basics");
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateCreateApim(sim, input);
  const valid = Object.values(errors).every((error) => !error);
  const show = (error: string | null, value: string) => (visited || (error && value.trim() && error !== "The value must not be empty.") ? error : null);
  const update = (change: Partial<CreateApimInput>) => {
    setInput((current) => ({ ...current, ...change }));
    setSubmitError(null);
  };
  const enabled = new Set<ApimTab>(["basics", "review"]);
  const tabs = (
    [
      ["basics", "Basics"],
      ["monitor", "Monitor + secure"],
      ["vnet", "Virtual network"],
      ["identity", "Managed identity"],
      ["protocols", "Protocol settings"],
      ["tags", "Tags"],
      ["review", "Review + install"],
    ] as Array<[ApimTab, string]>
  ).map(([id, label]) => ({ id, label, enabled: enabled.has(id) }));
  const tier = APIM_TIERS.find((item) => item.value === input.tier)!;

  return (
    <AzureCreateWizard<ApimTab>
      title="Create API Management service"
      breadcrumbs={[homeCrumb(go), apimCrumb(go), { label: "Create API Management service" }]}
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        if (next === "review") {
          setVisited(true);
        }
        setTab(next);
      }}
      valid={valid}
      onCreate={() => setSubmitError(onCreate(input))}
      onCancel={() => go({ name: "apim-list" })}
    >
      {tab === "basics" && (
        <>
          <p className="text-[13px] leading-6 text-[#334a68]">
            API Management helps you publish APIs to developers, partners and employees securely and at scale. It sits in front of your backends and adds
            keys, rate limits, policies and monitoring.
          </p>
          <ProjectDetails prefix="apim" resourceGroup={input.resourceGroup} onResourceGroup={(resourceGroup) => update({ resourceGroup })} error={visited ? errors.resourceGroup : null} />
          <FormSection title="Instance details">
            <RegionSelect id="apim-region" value={input.region} onChange={(region) => update({ region })} />
            <Field id="apim-name" label="Resource name" description={input.name.trim() ? `${input.name.trim().toLowerCase()}.azure-api.net` : ".azure-api.net"} error={show(errors.name, input.name)}>
              <TextInput id="apim-name" value={input.name} onChange={(event) => update({ name: event.target.value })} placeholder="apim-products-yourname" autoComplete="off" spellCheck={false} />
            </Field>
            <Field id="apim-org" label="Organization name" description="Used in the developer portal and email notifications." error={visited ? errors.organization : null}>
              <TextInput id="apim-org" value={input.organization} onChange={(event) => update({ organization: event.target.value })} placeholder="Small Shop" autoComplete="off" />
            </Field>
            <Field id="apim-email" label="Administrator email" description="Receives system notifications." error={show(errors.adminEmail, input.adminEmail)}>
              <TextInput id="apim-email" type="email" value={input.adminEmail} onChange={(event) => update({ adminEmail: event.target.value })} placeholder="admin@example.com" autoComplete="off" />
            </Field>
          </FormSection>
          <FormSection title="Pricing tier">
            <Field id="apim-tier" label="Pricing tier" description={tier.description}>
              <Select id="apim-tier" value={input.tier} onChange={(value) => update({ tier: value as ApimTier })} options={APIM_TIERS.map((item) => ({ value: item.value, label: item.label }))} />
            </Field>
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          <ReviewErrors
            errors={[
              ["Resource group", errors.resourceGroup],
              ["Resource name", errors.name],
              ["Organization name", errors.organization],
              ["Administrator email", errors.adminEmail],
            ]}
          />
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", input.resourceGroup || "None"],
              ["Region", regionLabel(input.region)],
              ["Resource name", input.name.trim() || "None"],
              ["Organization name", input.organization.trim() || "None"],
              ["Administrator email", input.adminEmail.trim() || "None"],
              ["Pricing tier", tier.label],
            ]}
          />
          <Card title="Cost" className="mt-4">
            <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#334a68]">
              {input.tier === "Consumption"
                ? "Consumption: billed per million calls, with a free monthly allowance. Ready in a few minutes."
                : `${input.tier}: billed every hour per unit whether or not the API is called. Activation can take 30 minutes or more.`}{" "}
              Nothing is billed in this lab.
            </p>
          </Card>
          {submitError && <Alert kind="error">{submitError}</Alert>}
        </>
      )}
    </AzureCreateWizard>
  );
}

const APIM_PAGE_LABEL: Record<ApimPage, string | null> = { overview: null, activity: "Activity log", apis: "APIs", products: "Products" };

function ApimServiceView({
  sim,
  service,
  page,
  go,
  onDelete,
  onImport,
  onAppend,
  onDeleteApi,
  onSend,
}: {
  sim: ServerlessState;
  service: ApimService;
  page: ApimPage;
  go: Go;
  onDelete: () => void;
  onImport: (input: ImportApiInput) => string | null;
  onAppend: (api: string, functionApp: string, functions: string[]) => string | null;
  onDeleteApi: (api: string) => string | null;
  onSend: (api: string, request: TestRequest) => TestResponse;
}) {
  return (
    <div>
      <ResourceHeader
        title={pageTitle(service.name, APIM_PAGE_LABEL[page])}
        subtitle="API Management service"
        crumbs={[homeCrumb(go), apimCrumb(go), { label: service.name }]}
        icon={<NetworkGlyph width={20} height={20} />}
      />
      {page === "overview" && <ApimOverview service={service} onDelete={onDelete} />}
      {page === "activity" && <ActivityLog sim={sim} resource={service.name} />}
      {page === "apis" && <ApisPage sim={sim} service={service} onImport={onImport} onAppend={onAppend} onDeleteApi={onDeleteApi} onSend={onSend} />}
      {page === "products" && <ProductsPage service={service} />}
    </div>
  );
}

function ApimOverview({ service, onDelete }: { service: ApimService; onDelete: () => void }) {
  return (
    <>
      <CommandBar>
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
        {refreshCommand}
        <Command label="Restore" />
        <Command label="Move" />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Resource group", value: service.resourceGroup },
          { label: "Status", value: <StatusIndicator tone="ok">Online</StatusIndicator> },
          { label: "Location", value: regionLabel(service.region) },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Tier", value: service.tier },
          { label: "Gateway URL", value: <span className="break-all font-mono text-[12.5px]">{service.gatewayUrl}</span> },
          { label: "Developer portal URL", value: service.tier === "Consumption" ? "Not available in the Consumption tier" : `https://${service.name.toLowerCase()}.developer.azure-api.net` },
          { label: "Organization name", value: service.organization },
          { label: "APIs", value: String(service.apis.length) },
        ]}
      />
    </>
  );
}

function ProductsPage({ service }: { service: ApimService }) {
  const rows = APIM_PRODUCTS.map((product) => ({ product, apis: service.apis.filter((api) => api.products.includes(product)).map((api) => api.displayName) }));
  return (
    <>
      <CommandBar>
        <Command label="+ Add" />
        {refreshCommand}
      </CommandBar>
      <DataTable
        variant="azure"
        label="Products"
        rows={rows}
        rowKey={(row) => row.product}
        columns={[
          { header: "Name", cell: (row) => row.product },
          { header: "Description", cell: (row) => (row.product === "Starter" ? "Up to 5 calls per minute, 100 per week." : "No call limits.") },
          { header: "Requires subscription", cell: () => "Yes" },
          { header: "APIs", cell: (row) => row.apis.join(", ") || "None" },
        ]}
      />
    </>
  );
}

const ADD_API_GROUPS: Array<{ title: string; items: Array<{ label: string; detail: string; enabled?: boolean }> }> = [
  {
    title: "Define a new API",
    items: [
      { label: "HTTP", detail: "Manually define an HTTP API" },
      { label: "WebSocket", detail: "Real-time APIs" },
      { label: "GraphQL", detail: "Access to the GraphQL API" },
      { label: "gRPC", detail: "Create a gRPC API" },
    ],
  },
  {
    title: "Create from definition",
    items: [
      { label: "OpenAPI", detail: "Standard, language-agnostic interface to REST APIs" },
      { label: "WADL", detail: "Standard XML representation of your RESTful API" },
      { label: "WSDL", detail: "Standard XML representation of your SOAP API" },
    ],
  },
  {
    title: "Create from Azure resource",
    items: [
      { label: "Logic App", detail: "Scalable hybrid integrations and workflows" },
      { label: "App Service", detail: "API hosted on App Service" },
      { label: "Function App", detail: "Serverless, event-driven experience", enabled: true },
      { label: "Container App", detail: "API hosted on Container App" },
    ],
  },
];

function ApisPage({
  sim,
  service,
  onImport,
  onAppend,
  onDeleteApi,
  onSend,
}: {
  sim: ServerlessState;
  service: ApimService;
  onImport: (input: ImportApiInput) => string | null;
  onAppend: (api: string, functionApp: string, functions: string[]) => string | null;
  onDeleteApi: (api: string) => string | null;
  onSend: (api: string, request: TestRequest) => TestResponse;
}) {
  const [selected, setSelected] = useState<string | null>(service.apis[0]?.name ?? null);
  const [adding, setAdding] = useState(service.apis.length === 0);
  const [importPanel, setImportPanel] = useState<{ append: string | null } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const api = selected ? findApi(service, selected) : undefined;
  const showGallery = adding || !api;

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
      <div className="rounded-xl border border-[#d7e2f2] bg-white p-3">
        <Button variant="secondary" className="w-full" onClick={() => setAdding(true)}>
          + Add API
        </Button>
        <p className="mt-3 px-1 text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#536780]">All APIs</p>
        <ul className="mt-1 space-y-0.5 text-[13px]">
          {service.apis.map((item) => {
            const active = !showGallery && item.name === api?.name;
            return (
              <li key={item.name}>
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => {
                    setSelected(item.name);
                    setAdding(false);
                  }}
                  className={`w-full rounded-md px-2 py-1.5 text-left ${active ? "bg-[#edf3ff] font-semibold text-[#1d42b0]" : "text-[#334a68] hover:bg-[#f1f5fc]"}`}
                >
                  {item.displayName}
                </button>
              </li>
            );
          })}
          {service.apis.length === 0 && <li className="px-2 py-1.5 text-[12.5px] text-[#536780]">No APIs yet.</li>}
        </ul>
      </div>
      <div className="min-w-0">
        {showGallery ? (
          <div className="space-y-4">
            <h2 className="text-[17px] font-bold">Add a new API</h2>
            {ADD_API_GROUPS.map((group) => (
              <Card key={group.title} title={group.title}>
                <div className="grid gap-2 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2 xl:grid-cols-4">
                  {group.items.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      aria-label={item.label}
                      disabled={!item.enabled}
                      title={item.enabled ? undefined : "Not part of this lab"}
                      onClick={() => setImportPanel({ append: null })}
                      className="rounded-lg border border-[#d7e2f2] px-3 py-3 text-left hover:border-[#2453d4] disabled:cursor-not-allowed disabled:border-[#e4ebf5] disabled:text-[#a7b2c2] disabled:hover:border-[#e4ebf5]"
                    >
                      <span className="block text-[13px] font-semibold">{item.label}</span>
                      <span className="block text-[12px] text-[#536780]">{item.detail}</span>
                    </button>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <ApiDetail
            key={api.name}
            sim={sim}
            service={service}
            api={api}
            onImport={() => setImportPanel({ append: api.name })}
            onDelete={() => setConfirmDelete(api.name)}
            onSend={(request) => onSend(api.name, request)}
          />
        )}
      </div>
      {importPanel && (
        <ImportFunctionAppPanel
          sim={sim}
          service={service}
          append={importPanel.append ? findApi(service, importPanel.append) ?? null : null}
          onClose={() => setImportPanel(null)}
          onImport={(input) => {
            const error = onImport(input);
            if (!error) {
              setImportPanel(null);
              setSelected(input.name.trim());
              setAdding(false);
            }
            return error;
          }}
          onAppend={(apiName, functionApp, functions) => {
            const error = onAppend(apiName, functionApp, functions);
            if (!error) {
              setImportPanel(null);
            }
            return error;
          }}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={`Delete ${confirmDelete}`}
          description={<p>Deleting the API removes its operations. Clients calling it start getting 404.</p>}
          phrase={confirmDelete}
          confirmLabel="Delete"
          onClose={() => setConfirmDelete(null)}
          onConfirm={() => {
            onDeleteApi(confirmDelete);
            setConfirmDelete(null);
            setSelected(null);
          }}
        />
      )}
    </div>
  );
}

function ImportFunctionAppPanel({
  sim,
  service,
  append,
  onClose,
  onImport,
  onAppend,
}: {
  sim: ServerlessState;
  service: ApimService;
  append: ApimApi | null;
  onClose: () => void;
  onImport: (input: ImportApiInput) => string | null;
  onAppend: (api: string, functionApp: string, functions: string[]) => string | null;
}) {
  const initialApp = append?.functionApp ?? (sim.functionApps.length === 1 ? sim.functionApps[0].name : "");
  const [functionApp, setFunctionApp] = useState(initialApp);
  const [functions, setFunctions] = useState<string[]>(() => findFunctionApp(sim, initialApp)?.functions.map((fn) => fn.name) ?? []);
  const [displayName, setDisplayName] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [suffix, setSuffix] = useState<string | null>(null);
  const [products, setProducts] = useState<ApimProduct[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const app = findFunctionApp(sim, functionApp);
  const derivedName = name ?? apiNameFrom(displayName);
  const derivedSuffix = suffix ?? derivedName;
  const input: ImportApiInput = { functionApp, functions, displayName, name: derivedName, suffix: derivedSuffix, products };
  const errors = append ? { functionApp: !app ? "Select a function app." : functions.length === 0 ? "Select at least one function to import." : null, name: null, suffix: null } : validateImportApi(sim, service, input);

  function chooseApp(value: string) {
    setFunctionApp(value);
    setFunctions(findFunctionApp(sim, value)?.functions.map((fn) => fn.name) ?? []);
  }

  function submit() {
    setShowErrors(true);
    if (errors.functionApp || errors.name || errors.suffix) {
      return;
    }
    setError(append ? onAppend(append.name, functionApp, functions) : onImport(input));
  }

  return (
    <Modal
      wide
      title={append ? `Import Function App into ${append.displayName}` : "Create from Function App"}
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={submit}>
            {append ? "Import" : "Create"}
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] leading-5 text-[#334a68]">
          API Management adds one operation for each HTTP method of each function you select, and stores a function host key so the gateway can call the
          functions.
        </p>
        <Field id="import-app" label="Function App" error={showErrors ? errors.functionApp : null}>
          <Select
            id="import-app"
            value={functionApp}
            onChange={chooseApp}
            options={[{ value: "", label: "Select a function app" }, ...sim.functionApps.map((item) => ({ value: item.name, label: item.name }))]}
          />
        </Field>
        {app && (
          <fieldset>
            <legend className="text-[13px] font-semibold text-[#142d4e]">Functions to import</legend>
            {app.functions.length === 0 ? (
              <p className="mt-1 text-[12.5px] text-[#536780]">{app.name} has no functions yet.</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {app.functions.map((fn) => {
                  const exists = append?.operations.some((op) => op.functionName === fn.name);
                  return (
                    <Checkbox
                      key={fn.name}
                      label={fn.name}
                      description={`${fn.methods.join(", ")} /${fn.route}${exists ? " (already in the API)" : ""}`}
                      checked={functions.includes(fn.name)}
                      onChange={(on) => setFunctions((current) => (on ? [...current, fn.name] : current.filter((item) => item !== fn.name)))}
                    />
                  );
                })}
              </div>
            )}
          </fieldset>
        )}
        {!append && (
          <>
            <Field id="import-display" label="Display name" error={showErrors ? errors.name : null}>
              <TextInput id="import-display" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Products API" autoComplete="off" />
            </Field>
            <Field id="import-name" label="Name">
              <TextInput id="import-name" value={derivedName} onChange={(event) => setName(event.target.value)} autoComplete="off" spellCheck={false} />
            </Field>
            <Field
              id="import-suffix"
              label="API URL suffix"
              description={`Base URL: ${service.gatewayUrl}/${derivedSuffix.trim()}`}
              error={showErrors ? errors.suffix : null}
            >
              <TextInput id="import-suffix" value={derivedSuffix} onChange={(event) => setSuffix(event.target.value)} autoComplete="off" spellCheck={false} />
            </Field>
            <fieldset>
              <legend className="text-[13px] font-semibold text-[#142d4e]">Products</legend>
              <p className="text-[12.5px] text-[#536780]">Callers subscribe to a product to get a subscription key for its APIs.</p>
              <div className="mt-2 flex gap-4">
                {APIM_PRODUCTS.map((product) => (
                  <Checkbox
                    key={product}
                    label={product}
                    checked={products.includes(product)}
                    onChange={(on) => setProducts((current) => (on ? [...current, product] : current.filter((item) => item !== product)))}
                  />
                ))}
              </div>
            </fieldset>
          </>
        )}
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

type ApiTab = "design" | "settings" | "test";

function ApiDetail({
  sim,
  service,
  api,
  onImport,
  onDelete,
  onSend,
}: {
  sim: ServerlessState;
  service: ApimService;
  api: ApimApi;
  onImport: () => void;
  onDelete: () => void;
  onSend: (request: TestRequest) => TestResponse;
}) {
  const [tab, setTab] = useState<ApiTab>("design");
  const [operationId, setOperationId] = useState<string | null>(null);
  const operation = api.operations.find((op) => op.id === operationId) ?? null;
  const missing = missingOperations(sim, api);
  const app = findFunctionApp(sim, api.functionApp);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-bold">{api.displayName}</h2>
      </div>
      <CommandBar>
        <CommandMenu
          label="Import"
          items={[
            { label: "Function App", onClick: onImport },
            { label: "OpenAPI" },
            { label: "WADL" },
            { label: "WSDL" },
            { label: "Logic App" },
            { label: "App Service" },
            { label: "Container App" },
          ]}
        />
        <Command label="Clone" />
        <Command label="Add revision" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
      </CommandBar>
      {missing.length > 0 && (
        <div className="mb-3">
          <Alert kind="warning" title="Missing operations">
            {api.displayName} has no working operation for {missing.map(crudLabel).join(", ")}. Create the missing functions in {api.functionApp}, then choose
            Import &gt; Function App to add them.
          </Alert>
        </div>
      )}
      <Tabs
        label={`${api.displayName} tabs`}
        tabs={[
          { id: "design", label: "Design" },
          { id: "settings", label: "Settings" },
          { id: "test", label: "Test" },
          { id: "revisions", label: "Revisions", disabled: true },
          { id: "changelog", label: "Change log", disabled: true },
        ]}
        active={tab}
        onChange={(next) => setTab(next as ApiTab)}
      />
      {tab === "settings" ? (
        <Card>
          <dl className="grid gap-4 px-5 py-4 sm:grid-cols-2">
            <KeyValue label="Display name">{api.displayName}</KeyValue>
            <KeyValue label="Name">{api.name}</KeyValue>
            <KeyValue label="Web service URL">{app ? `https://${app.hostname}/api` : `${api.functionApp} (deleted)`}</KeyValue>
            <KeyValue label="URL scheme">HTTPS</KeyValue>
            <KeyValue label="API URL suffix">{api.suffix}</KeyValue>
            <KeyValue label="Base URL">{apiUrl(service, api)}</KeyValue>
            <KeyValue label="Products">{api.products.join(", ") || "None"}</KeyValue>
            <KeyValue label="Subscription required">Yes, header name Ocp-Apim-Subscription-Key</KeyValue>
          </dl>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
          <div className="rounded-xl border border-[#d7e2f2] bg-white p-2">
            <input aria-label="Search operations" placeholder="Search operations" className="mb-2 block h-8 w-full rounded-md border border-[#d7e2f2] px-2 text-[13px]" readOnly />
            <p className={`rounded-md px-2 py-1.5 text-[13px] ${operation ? "text-[#334a68]" : "bg-[#edf3ff] font-semibold text-[#1d42b0]"}`}>All operations</p>
            <ul className="space-y-0.5">
              {api.operations.map((op) => (
                <li key={op.id}>
                  <button
                    type="button"
                    aria-current={op.id === operationId ? "true" : undefined}
                    onClick={() => setOperationId(op.id)}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] ${
                      op.id === operationId ? "bg-[#edf3ff] font-semibold text-[#1d42b0]" : "text-[#334a68] hover:bg-[#f1f5fc]"
                    }`}
                  >
                    <MethodBadge method={op.method} />
                    {op.displayName}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="min-w-0">
            {tab === "design" && <DesignPane service={service} api={api} operation={operation} />}
            {tab === "test" &&
              (operation ? (
                <TestPane key={operation.id} service={service} api={api} operation={operation} onSend={onSend} />
              ) : (
                <Card>
                  <p className="px-5 py-6 text-[13px] text-[#536780]">Select an operation to test it.</p>
                </Card>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

function MethodBadge({ method }: { method: HttpMethod }) {
  const colors: Record<HttpMethod, string> = {
    GET: "bg-[#e8f5ed] text-[#007048]",
    POST: "bg-[#edf3ff] text-[#1d42b0]",
    PUT: "bg-[#fff2e4] text-[#80481b]",
    DELETE: "bg-[#fff3f4] text-[#b52b3a]",
    PATCH: "bg-[#eef2f7] text-[#334a68]",
  };
  return <span className={`inline-flex w-14 justify-center rounded px-1 py-0.5 text-[10.5px] font-bold ${colors[method]}`}>{method}</span>;
}

function DesignPane({ service, api, operation }: { service: ApimService; api: ApimApi; operation: ApimOperation | null }) {
  const policy = `<policies>\n  <inbound>\n    <base />\n    <set-backend-service id="apim-generated-policy" backend-id="${api.functionApp}" />\n  </inbound>\n  <backend>\n    <base />\n  </backend>\n  <outbound>\n    <base />\n  </outbound>\n  <on-error>\n    <base />\n  </on-error>\n</policies>`;
  return (
    <div className="grid gap-3">
      <Card title="Frontend">
        <p className="border-t border-[#eef2f7] px-5 py-3 font-mono text-[12.5px] text-[#142d4e]">
          {operation ? `${operation.method} ${apiUrl(service, api)}${operation.urlTemplate}` : `${apiUrl(service, api)}/*  (${api.operations.length} operations)`}
        </p>
      </Card>
      <Card title="Inbound processing" description="Policies that change the request before it's sent to the backend. The import added set-backend-service.">
        <pre className="overflow-x-auto border-t border-[#eef2f7] px-5 py-3 font-mono text-[12px] leading-5 text-[#142d4e]">{policy}</pre>
      </Card>
      <Card title="Backend">
        <p className="border-t border-[#eef2f7] px-5 py-3 text-[13px] text-[#334a68]">
          Azure Function: {api.functionApp}
          {operation ? ` / ${operation.functionName}` : ""}. The gateway sends the function host key apim-{service.name} in the x-functions-key header.
        </p>
      </Card>
    </div>
  );
}

function TestPane({ service, api, operation, onSend }: { service: ApimService; api: ApimApi; operation: ApimOperation; onSend: (request: TestRequest) => TestResponse }) {
  const params = templateParams(operation.urlTemplate);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(params.map((param) => [param, "p-1001"])));
  const [key, setKey] = useState(service.subscriptionKey);
  const [body, setBody] = useState(sampleBody(operation.method));
  const [response, setResponse] = useState<TestResponse | null>(null);
  const [view, setView] = useState<"message" | "trace">("message");
  const hasBody = operation.method === "POST" || operation.method === "PUT";
  const url = `${apiUrl(service, api)}${operation.urlTemplate.replace(/\{([^}]+)\}/g, (_, name: string) => encodeURIComponent(values[name] ?? ""))}`;

  return (
    <div className="space-y-3">
      <Card title={operation.displayName} description={`${operation.method} ${operation.urlTemplate}`}>
        <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
          {params.length > 0 && (
            <fieldset>
              <legend className="text-[13px] font-semibold">Template parameters</legend>
              <div className="mt-2 space-y-2">
                {params.map((param) => (
                  <Field key={param} id={`param-${param}`} label={param}>
                    <TextInput id={`param-${param}`} value={values[param] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [param]: event.target.value }))} autoComplete="off" />
                  </Field>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend className="text-[13px] font-semibold">Headers</legend>
            <div className="mt-2 space-y-2">
              <Field id="test-key" label="Ocp-Apim-Subscription-Key" description="Prefilled with the built-in all-access subscription key.">
                <TextInput id="test-key" type="password" value={key} onChange={(event) => setKey(event.target.value)} autoComplete="off" />
              </Field>
              <p className="text-[12.5px] text-[#536780]">Ocp-Apim-Trace: true</p>
              {hasBody && <p className="text-[12.5px] text-[#536780]">Content-Type: application/json</p>}
            </div>
          </fieldset>
          {hasBody && (
            <Field id="test-body" label="Request body" description="Raw JSON.">
              <textarea id="test-body" rows={7} value={body} onChange={(event) => setBody(event.target.value)} className={textareaClass} spellCheck={false} />
            </Field>
          )}
          <div>
            <p className="text-[12.5px] font-semibold text-[#536780]">Request URL</p>
            <p className="mt-0.5 break-all font-mono text-[12.5px]">{url}</p>
          </div>
          <Button
            variant="primary"
            onClick={() => {
              setResponse(onSend({ operationId: operation.id, params: values, subscriptionKey: key, body }));
              setView("message");
            }}
          >
            Send
          </Button>
        </div>
      </Card>
      {response && (
        <Card title="HTTP response">
          <div className="border-t border-[#eef2f7] px-5 py-4">
            <Tabs
              label="HTTP response"
              tabs={[
                { id: "message", label: "Message" },
                { id: "trace", label: "Trace" },
              ]}
              active={view}
              onChange={setView}
            />
            {view === "message" ? (
              <pre aria-label="Response message" className="overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-[#f5f7fb] p-3 font-mono text-[12px] leading-5 text-[#142d4e]">
                {`HTTP/1.1 ${response.status} ${response.statusText}\n\n${response.headers.map(([name, value]) => `${name}: ${value}`).join("\n")}\n\n${response.body}`}
              </pre>
            ) : (
              <ol aria-label="Trace" className="space-y-1.5 text-[12.5px]">
                {response.trace.map((step, index) => (
                  <li key={index} className="rounded-md bg-[#f5f7fb] px-3 py-1.5">
                    <span className="font-semibold">{step.source}</span>: {step.message}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
