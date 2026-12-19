"use client";

/**
 * Lab 11 on Azure: troubleshoot a production incident. Portal-style pages
 * for Application Insights (overview, application map, transaction search,
 * failures, performance, logs, workbooks, alerts, metrics), Azure Monitor
 * (alerts, action groups, logs, workbooks, metrics) and App Service
 * (overview, activity log, deployment slots, configuration).
 */

import { useMemo, useState, type ReactNode } from "react";
import {
  AI_NAME,
  APP_NAME,
  BIN_MINUTES,
  CONNECTION_STRING,
  createActionGroup,
  createAlertRule,
  createInitialIncidentState,
  defaultSearchFilter,
  deleteAlertRule,
  evaluateRule,
  findOperation,
  formatClock,
  formatTime,
  formatValue,
  FREQUENCIES,
  incidentResponseAzureProjectResources,
  incidentResponseAzureTasks,
  INSTANCES,
  INSTRUMENTATION_KEY,
  KQL_TABLES,
  LOOKBACKS,
  mapStats,
  measureOptions,
  METRICS,
  metricInfo,
  metricSeries,
  openTransaction,
  operationSummary,
  OPERATORS,
  PLAN_NAME,
  REGION_LABEL,
  refreshData,
  RESOURCE_GROUP,
  RESOURCE_GROUPS,
  runKql,
  runLogQuery,
  saveAppSettings,
  saveWorkbook,
  searchTelemetry,
  SEVERITIES,
  slotTimeout,
  STAGING_NAME,
  SUBSCRIPTION,
  SUBSCRIPTION_ID,
  swapSlots,
  TABLE_COLUMNS,
  telemetryFor,
  validateActionGroup,
  validateAlertRule,
  viewAlerts,
  viewApplicationMap,
  WORKSPACE_NAME,
  workbookItemTitle,
  conditionSummary,
  type ActionGroupInput,
  type Aggregation,
  type AlertCondition,
  type AlertInstance,
  type AlertRuleInput,
  type AppSetting,
  type IncidentState,
  type KqlDate,
  type KqlResult,
  type KqlValue,
  type LogAggregation,
  type MetricId,
  type Operator,
  type Row,
  type SearchEventType,
  type SearchFilter,
  type Sensitivity,
  type SimResult,
  type Telemetry,
  type Workbook,
  type WorkbookItem,
} from "@/lib/console/wave2/incident-response-azure-sim";
import type { NavGroup } from "../console-shell";
import { ConfirmDialog, Modal } from "../dialogs";
import { BellIcon, ChevronDownIcon, GridIcon, PlayIcon, PlusIcon, RefreshIcon, ServerGlyph, TrashIcon } from "../icons";
import {
  AzureCreateWizard,
  Checkbox,
  Command,
  CommandBar,
  DataTable,
  DetailsCard,
  LabConsoleFrame,
  MetricChart,
  PageHeading,
  RadioCards,
  ResourceHeader,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  textareaClass,
  useConsole,
  useLabState,
  type Flash,
} from "../kit";
import { Breadcrumbs, FormSection } from "../page-parts";
import { Alert, Button, Card, Field, KeyValue, StatusPill, TextInput } from "../ui";

/* ---------------------------------------------------------------------- */
/* Views                                                                  */
/* ---------------------------------------------------------------------- */

type AiPage = "overview" | "appmap" | "search" | "failures" | "performance" | "logs" | "workbooks" | "alerts" | "alert-rules" | "metrics";
type MonitorPage = "overview" | "alerts" | "alert-rules" | "metrics" | "logs" | "workbooks" | "action-groups";
type AppPage = "overview" | "activity" | "slots" | "configuration";
type Area = "ai" | "monitor";
type FailuresTab = "operations" | "dependencies" | "exceptions";

type View =
  | { name: "home" }
  | { name: "ai-list" }
  | { name: "ai"; page: AiPage; search?: SearchFilter; failuresTab?: FailuresTab }
  | { name: "monitor"; page: MonitorPage }
  | { name: "transaction"; operationId: string; back: SearchFilter }
  | { name: "workbook"; area: Area; id: string | null; editing: boolean }
  | { name: "create-alert"; area: Area }
  | { name: "app-list" }
  | { name: "app"; page: AppPage };

type Dialog =
  | { kind: "action-group"; onCreated?: (name: string) => void }
  | { kind: "swap" }
  | { kind: "alert"; id: string }
  | { kind: "delete-rule"; rule: string }
  | null;

type Go = (view: View, message?: Flash) => void;

const AI_LABEL = "Application Insights";
const MONITOR_LABEL = "Monitor";
const APP_LABEL = "App Services";
const REFRESH_LABEL = "Refresh (simulated, +10 min)";

const homeCrumb = (go: Go) => ({ label: "Home", onClick: () => go({ name: "home" }) });
const aiCrumbs = (go: Go) => [homeCrumb(go), { label: AI_LABEL, onClick: () => go({ name: "ai-list" }) }, { label: AI_NAME, onClick: () => go({ name: "ai", page: "overview" }) }];
const monitorCrumbs = (go: Go) => [homeCrumb(go), { label: MONITOR_LABEL, onClick: () => go({ name: "monitor", page: "overview" }) }];
const areaCrumbs = (go: Go, area: Area) => (area === "ai" ? aiCrumbs(go) : monitorCrumbs(go));
const pageOf = (area: Area, page: "alerts" | "alert-rules" | "logs" | "workbooks" | "metrics"): View =>
  area === "ai" ? { name: "ai", page } : { name: "monitor", page };

function areaOf(view: View): "home" | "ai" | "monitor" | "app" {
  switch (view.name) {
    case "home":
      return "home";
    case "ai-list":
    case "ai":
    case "transaction":
      return "ai";
    case "monitor":
      return "monitor";
    case "workbook":
    case "create-alert":
      return view.area;
    case "app-list":
    case "app":
      return "app";
  }
}

const AREA_LABEL = { home: "Home", ai: AI_LABEL, monitor: MONITOR_LABEL, app: APP_LABEL };
const AREA_ICON = {
  home: <GridIcon width={14} height={14} />,
  ai: <BellIcon width={14} height={14} />,
  monitor: <BellIcon width={14} height={14} />,
  app: <ServerGlyph width={14} height={14} />,
};

const shortClock = (minute: number) => formatClock(minute).replace(" UTC", "");
const msMinute = (ms: number) => (ms - Date.UTC(2025, 5, 12, 15, 0, 0)) / 60_000;

function niceMax(values: number[]): number {
  const top = Math.max(1, ...values);
  const power = 10 ** Math.floor(Math.log10(top));
  for (const step of [1, 2, 5, 10]) {
    if (step * power >= top) {
      return step * power;
    }
  }
  return 10 * power;
}

function timeLabels(minutes: number[]): string[] {
  if (minutes.length === 0) {
    return [];
  }
  const count = Math.min(5, minutes.length);
  return Array.from({ length: count }, (_, index) => {
    const position = count === 1 ? 0 : Math.round((index / (count - 1)) * (minutes.length - 1));
    return shortClock(minutes[position]);
  });
}

function SeriesChart({
  title,
  minutes,
  points,
  unit = "",
  threshold,
  summary,
}: {
  title: string;
  minutes: number[];
  points: number[];
  unit?: string;
  threshold?: number;
  summary?: ReactNode;
}) {
  const max = niceMax(threshold !== undefined ? [...points, threshold] : points);
  return <MetricChart title={title} points={points} labels={timeLabels(minutes)} max={max} unit={unit} threshold={threshold} summary={summary} />;
}

const RANGES = [
  { value: "30", label: "Last 30 minutes" },
  { value: "60", label: "Last hour" },
  { value: "240", label: "Last 4 hours" },
  { value: "1440", label: "Last 24 hours" },
];

function RangeSelect({ id, value, onChange, options = RANGES }: { id: string; value: number; onChange: (value: number) => void; options?: typeof RANGES }) {
  return (
    <div className="w-48">
      <Field id={id} label="Time range">
        <Select id={id} value={String(value)} onChange={(next) => onChange(Number(next))} options={options} />
      </Field>
    </div>
  );
}

function SimClock({ clock }: { clock: number }) {
  return (
    <span className="ml-auto rounded-full bg-[#edf3ff] px-2.5 py-1 text-[12px] font-semibold text-[#1d42b0]">Simulated time: {formatClock(clock)}</span>
  );
}

function RefreshCommand({ onRefresh }: { onRefresh: () => void }) {
  return <Command label={REFRESH_LABEL} icon={<RefreshIcon width={14} height={14} />} onClick={onRefresh} />;
}

/** A command with a dropdown, like "+ Create" on the Alerts page. */
function CommandMenu({ label, items, variant = "command" }: { label: string; items: Array<{ label: string; onClick?: () => void }>; variant?: "command" | "button" }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={
          variant === "command"
            ? "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-[#142d4e] hover:bg-[#edf3ff] hover:text-[#1d42b0]"
            : "inline-flex h-8 items-center gap-1.5 rounded-full border border-[#bfd0e7] bg-white px-3.5 text-[13px] font-semibold text-[#142d4e] hover:border-[#2453d4]"
        }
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

/* ---------------------------------------------------------------------- */
/* Console                                                                */
/* ---------------------------------------------------------------------- */

/** Side effects of opening a page: the guide tracks what the learner looked at. */
function afterNavigate(state: IncidentState, view: View): IncidentState {
  let next = state;
  if (view.name === "ai" && view.page === "appmap") {
    next = viewApplicationMap(next);
  }
  if ((view.name === "ai" || view.name === "monitor") && view.page === "alerts") {
    next = viewAlerts(next);
  }
  if (view.name === "transaction") {
    const result = openTransaction(next, view.operationId);
    if (result.ok) {
      next = result.state;
    }
  }
  return next;
}

export function IncidentResponseAzureConsole() {
  const [sim, setSim] = useLabState<IncidentState>(createInitialIncidentState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [logsDraft, setLogsDraft] = useState("");
  const state = useConsole<View>(
    { name: "ai", page: "overview" },
    {
      entries: {
        "app-insights": { name: "ai", page: "overview" },
        monitor: { name: "monitor", page: "overview" },
        "app-services": { name: "app", page: "overview" },
      },
      isHome: (view) => view.name === "home",
    },
  );
  const { view, go: rawGo, setFlash } = state;
  const tasks = useMemo(() => incidentResponseAzureTasks(sim), [sim]);
  const telemetry = telemetryFor(sim);

  const go: Go = (next, message) => {
    setSim((current) => afterNavigate(current, next));
    rawGo(next, message);
  };

  /** Applies a simulator result. Returns the error message when it fails. */
  function run(result: SimResult, success?: ReactNode, next?: View): string | null {
    if (!result.ok) {
      return result.error;
    }
    if (next) {
      setSim(afterNavigate(result.state, next));
      rawGo(next, success ? { kind: "success", message: success } : null);
    } else {
      setSim(result.state);
      setFlash(success ? { kind: "success", message: success } : null);
    }
    return null;
  }

  const onAlertsPage = (view.name === "ai" || view.name === "monitor") && view.page === "alerts";
  function refresh() {
    const result = refreshData(sim, onAlertsPage);
    setSim(result.state);
    setFlash({ kind: "info", message: result.message });
  }

  const area = areaOf(view);
  let navTitle = AREA_LABEL[area];
  let navGroups: NavGroup[];
  if (area === "ai" && view.name !== "ai-list") {
    navTitle = AI_NAME;
    const current: AiPage | null =
      view.name === "ai"
        ? view.page
        : view.name === "transaction"
          ? "search"
          : view.name === "workbook"
            ? "workbooks"
            : view.name === "create-alert"
              ? "alerts"
              : null;
    const item = (label: string, page: AiPage) => ({
      label,
      active: current === page || (page === "alerts" && current === "alert-rules"),
      onSelect: () => go({ name: "ai", page }),
    });
    navGroups = [
      {
        label: "",
        items: [item("Overview", "overview"), { label: "Activity log" }, { label: "Access control (IAM)" }, { label: "Tags" }, { label: "Diagnose and solve problems" }],
      },
      {
        label: "Investigate",
        items: [
          item("Application map", "appmap"),
          { label: "Smart detection" },
          { label: "Live metrics" },
          item("Transaction search", "search"),
          { label: "Availability" },
          item("Failures", "failures"),
          item("Performance", "performance"),
        ],
      },
      { label: "Monitoring", items: [item("Alerts", "alerts"), item("Metrics", "metrics"), { label: "Diagnostic settings" }, item("Logs", "logs"), item("Workbooks", "workbooks")] },
      { label: "Usage", items: [{ label: "Users" }, { label: "Sessions" }, { label: "Events" }] },
      { label: "Configure", items: [{ label: "Properties" }, { label: "Usage and estimated costs" }, { label: "Locks" }] },
      { label: "Navigate", items: [{ label: "All Application Insights resources", onSelect: () => go({ name: "ai-list" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else if (area === "monitor") {
    navTitle = MONITOR_LABEL;
    const current: MonitorPage | null =
      view.name === "monitor" ? view.page : view.name === "workbook" ? "workbooks" : view.name === "create-alert" ? "alerts" : null;
    const item = (label: string, page: MonitorPage) => ({
      label,
      active: current === page || (page === "alerts" && current === "alert-rules"),
      onSelect: () => go({ name: "monitor", page }),
    });
    navGroups = [
      {
        label: "",
        items: [
          item("Overview", "overview"),
          { label: "Activity log" },
          item("Alerts", "alerts"),
          item("Metrics", "metrics"),
          item("Logs", "logs"),
          { label: "Change Analysis" },
          { label: "Service health" },
          item("Workbooks", "workbooks"),
        ],
      },
      { label: "Insights", items: [{ label: "Applications", onSelect: () => go({ name: "ai-list" }) }, { label: "Virtual Machines" }, { label: "Containers" }] },
      { label: "Settings", items: [item("Action groups", "action-groups"), { label: "Diagnostic settings" }, { label: "Data collection rules" }] },
      { label: "Navigate", items: [{ label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else if (view.name === "app") {
    navTitle = APP_NAME;
    const item = (label: string, page: AppPage) => ({ label, active: view.page === page, onSelect: () => go({ name: "app", page }) });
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
        ],
      },
      { label: "Deployment", items: [item("Deployment slots", "slots"), { label: "Deployment Center" }] },
      {
        label: "Settings",
        items: [
          item("Configuration", "configuration"),
          { label: "Authentication" },
          { label: "Application Insights" },
          { label: "Identity" },
          { label: "Scale up (App Service plan)" },
          { label: "Scale out (App Service plan)" },
          { label: "Properties" },
          { label: "Locks" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Metrics" }, { label: "Log stream" }] },
      { label: "Navigate", items: [{ label: "All App Services", onSelect: () => go({ name: "app-list" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else {
    navGroups = [
      {
        label: "Services",
        items: [
          { label: "Home", active: area === "home", onSelect: () => go({ name: "home" }) },
          { label: AI_LABEL, active: view.name === "ai-list", onSelect: () => go({ name: "ai-list" }) },
          { label: MONITOR_LABEL, onSelect: () => go({ name: "monitor", page: "overview" }) },
          { label: APP_LABEL, active: view.name === "app-list", onSelect: () => go({ name: "app-list" }) },
          { label: "Resource groups" },
          { label: "All resources" },
        ],
      },
    ];
  }

  const openActionGroup = (onCreated?: (name: string) => void) => setDialog({ kind: "action-group", onCreated });

  let content: ReactNode;
  switch (view.name) {
    case "home":
      content = <HomeView go={go} />;
      break;
    case "ai-list":
      content = <AiListView go={go} />;
      break;
    case "ai":
      switch (view.page) {
        case "overview":
          content = <AiOverview sim={sim} telemetry={telemetry} go={go} onRefresh={refresh} />;
          break;
        case "appmap":
          content = <AppMapPage sim={sim} telemetry={telemetry} go={go} onRefresh={refresh} />;
          break;
        case "search":
          content = <SearchPage key={JSON.stringify(view.search ?? null)} telemetry={telemetry} go={go} initial={view.search ?? defaultSearchFilter()} onRefresh={refresh} />;
          break;
        case "failures":
          content = <FailuresPage key={view.failuresTab ?? "operations"} telemetry={telemetry} go={go} initialTab={view.failuresTab ?? "operations"} onRefresh={refresh} />;
          break;
        case "performance":
          content = <PerformancePage telemetry={telemetry} go={go} onRefresh={refresh} />;
          break;
        default:
          content = (
            <SharedPage
              area="ai"
              page={view.page}
              sim={sim}
              telemetry={telemetry}
              go={go}
              onRefresh={refresh}
              logsDraft={logsDraft}
              setLogsDraft={setLogsDraft}
              onRun={(query, range) => {
                const result = runLogQuery(sim, query, range);
                setSim(result.state);
                return result.result;
              }}
              onCreateActionGroup={() => openActionGroup()}
              onOpenAlert={(id) => setDialog({ kind: "alert", id })}
              onDeleteRule={(rule) => setDialog({ kind: "delete-rule", rule })}
            />
          );
      }
      break;
    case "monitor":
      content =
        view.page === "overview" ? (
          <MonitorOverview sim={sim} go={go} />
        ) : view.page === "action-groups" ? (
          <ActionGroupsPage sim={sim} go={go} onCreate={() => openActionGroup()} />
        ) : (
          <SharedPage
            area="monitor"
            page={view.page}
            sim={sim}
            telemetry={telemetry}
            go={go}
            onRefresh={refresh}
            logsDraft={logsDraft}
            setLogsDraft={setLogsDraft}
            onRun={(query, range) => {
              const result = runLogQuery(sim, query, range);
              setSim(result.state);
              return result.result;
            }}
            onCreateActionGroup={() => openActionGroup()}
            onOpenAlert={(id) => setDialog({ kind: "alert", id })}
            onDeleteRule={(rule) => setDialog({ kind: "delete-rule", rule })}
          />
        );
      break;
    case "transaction":
      content = <TransactionView telemetry={telemetry} operationId={view.operationId} back={view.back} go={go} />;
      break;
    case "workbook": {
      const workbook = view.id ? sim.workbooks.find((item) => item.id === view.id) : undefined;
      content = (
        <WorkbookEditor
          key={`${view.id ?? "new"}-${view.editing}`}
          area={view.area}
          telemetry={telemetry}
          workbook={workbook}
          startEditing={view.editing}
          go={go}
          onSave={(input) => {
            const result = saveWorkbook(sim, input);
            if (!result.ok) {
              return result.error;
            }
            const saved = input.id ? input.id : result.state.workbooks[result.state.workbooks.length - 1].id;
            return run(result, `Saved workbook '${input.title.trim()}' in ${input.resourceGroup}.`, { name: "workbook", area: view.area, id: saved, editing: false });
          }}
        />
      );
      break;
    }
    case "create-alert":
      content = (
        <CreateAlertRuleView
          area={view.area}
          sim={sim}
          telemetry={telemetry}
          go={go}
          onCreateActionGroup={openActionGroup}
          onCreate={(input) => {
            const result = createAlertRule(sim, input);
            if (!result.ok) {
              return result.error;
            }
            const fired = result.state.alerts.find((alert) => alert.rule === input.name.trim() && alert.resolvedAt === null);
            return run(
              result,
              fired
                ? `Successfully created alert rule '${input.name.trim()}'. It fired on its first evaluation.`
                : `Successfully created alert rule '${input.name.trim()}'.`,
              pageOf(view.area, "alerts"),
            );
          }}
        />
      );
      break;
    case "app-list":
      content = <AppListView sim={sim} go={go} />;
      break;
    case "app":
      switch (view.page) {
        case "overview":
          content = <AppOverview sim={sim} go={go} onSwap={() => setDialog({ kind: "swap" })} />;
          break;
        case "activity":
          content = <ActivityLogPage sim={sim} go={go} />;
          break;
        case "slots":
          content = <SlotsPage sim={sim} go={go} onSwap={() => setDialog({ kind: "swap" })} />;
          break;
        case "configuration":
          content = (
            <ConfigurationPage
              key={JSON.stringify(sim.production.settings)}
              sim={sim}
              go={go}
              onSave={(settings) => run(saveAppSettings(sim, settings), `Successfully updated web app settings for ${APP_NAME}. The app restarted.`)}
            />
          );
          break;
      }
      break;
  }

  const closeDialog = () => setDialog(null);
  const openAlert = dialog?.kind === "alert" ? sim.alerts.find((alert) => alert.id === dialog.id) : undefined;

  return (
    <LabConsoleFrame
      labId="incident-response"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel={AREA_LABEL[area]}
      productIcon={AREA_ICON[area]}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => incidentResponseAzureProjectResources(sim)}
    >
      {content}
      {dialog?.kind === "action-group" && (
        <ActionGroupDialog
          sim={sim}
          onClose={closeDialog}
          onCreate={(input) => {
            const result = createActionGroup(sim, input);
            if (!result.ok) {
              return result.error;
            }
            setSim(result.state);
            setFlash({ kind: "success", message: `Successfully created action group '${input.name.trim()}'.` });
            dialog.onCreated?.(input.name.trim());
            closeDialog();
            return null;
          }}
        />
      )}
      {dialog?.kind === "swap" && (
        <SwapDialog
          sim={sim}
          onClose={closeDialog}
          onSwap={(source, target) => {
            const error = run(
              swapSlots(sim, source, target),
              `Successfully swapped slots '${STAGING_NAME}' and production. Production now runs build ${sim.staging.version}.`,
            );
            if (!error) {
              closeDialog();
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "alert" && openAlert && <AlertDetailDialog sim={sim} alert={openAlert} onClose={closeDialog} />}
      {dialog?.kind === "delete-rule" && (
        <ConfirmDialog
          title={`Delete ${dialog.rule}`}
          description={<p>Deleting the alert rule stops its evaluations. Alerts it already fired are closed.</p>}
          phrase={dialog.rule}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            run(deleteAlertRule(sim, dialog.rule), `Deleted alert rule '${dialog.rule}'.`);
            closeDialog();
          }}
        />
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Home and lists                                                         */
/* ---------------------------------------------------------------------- */

function HomeView({ go }: { go: Go }) {
  const services: Array<{ label: string; icon: ReactNode; view: View }> = [
    { label: AI_LABEL, icon: <BellIcon width={22} height={22} />, view: { name: "ai", page: "overview" } },
    { label: MONITOR_LABEL, icon: <BellIcon width={22} height={22} />, view: { name: "monitor", page: "overview" } },
    { label: APP_LABEL, icon: <ServerGlyph width={22} height={22} />, view: { name: "app", page: "overview" } },
  ];
  const recent: Array<{ name: string; type: string; view: View | null }> = [
    { name: AI_NAME, type: "Application Insights", view: { name: "ai", page: "overview" } },
    { name: APP_NAME, type: "App Service", view: { name: "app", page: "overview" } },
    { name: WORKSPACE_NAME, type: "Log Analytics workspace", view: null },
    { name: RESOURCE_GROUP, type: "Resource group", view: null },
  ];
  return (
    <div>
      <PageHeading title="Home" description={`${SUBSCRIPTION}. Customers report failed checkouts on ${APP_NAME}. Its telemetry goes to ${AI_NAME}.`} />
      <Card title="Azure services" className="mb-4">
        <div className="grid grid-cols-3 gap-3 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-6">
          {services.map((service) => (
            <button
              key={service.label}
              type="button"
              onClick={() => go(service.view)}
              className="flex flex-col items-center gap-2 rounded-lg px-2 py-3 text-center text-[12.5px] font-medium text-[#142d4e] hover:bg-[#edf3ff]"
            >
              <span className="grid size-11 place-items-center rounded-lg bg-[#2453d4] text-white">{service.icon}</span>
              {service.label}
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
                <tr key={item.name} className="border-b border-[#eef2f7] last:border-b-0">
                  <td className="px-5 py-2.5">{item.view ? <RowLink onClick={() => go(item.view!)}>{item.name}</RowLink> : <span className="text-[#536780]">{item.name}</span>}</td>
                  <td className="px-3 py-2.5 text-[#334a68]">{item.type}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function AiListView({ go }: { go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: AI_LABEL }]} />
      <PageHeading title={AI_LABEL} description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" />
        <Command label="Manage view" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Application Insights resources"
        filterPlaceholder="Filter for any field..."
        rows={[AI_NAME]}
        rowKey={(row) => row}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "ai", page: "overview" })}>{row}</RowLink>, text: (row) => row },
          { header: "Resource group", cell: () => RESOURCE_GROUP, text: () => RESOURCE_GROUP },
          { header: "Location", cell: () => REGION_LABEL },
          { header: "Workspace", cell: () => WORKSPACE_NAME },
        ]}
      />
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Application Insights: Overview                                         */
/* ---------------------------------------------------------------------- */

function AiHeader({ go, page }: { go: Go; page: string }) {
  return (
    <ResourceHeader
      title={page === "Overview" ? AI_NAME : `${AI_NAME} | ${page}`}
      subtitle="Application Insights"
      crumbs={page === "Overview" ? aiCrumbs(go).slice(0, 2) : aiCrumbs(go)}
      icon={<BellIcon width={20} height={20} />}
    />
  );
}

function AiOverview({ sim, telemetry, go, onRefresh }: { sim: IncidentState; telemetry: Telemetry; go: Go; onRefresh: () => void }) {
  const from = sim.clock - 180;
  const failed = metricSeries(telemetry, "requests/failed", "Count", from, sim.clock);
  const duration = metricSeries(telemetry, "requests/duration", "Average", from, sim.clock);
  const requests = metricSeries(telemetry, "requests/count", "Count", from, sim.clock);
  const active = sim.alerts.filter((alert) => alert.resolvedAt === null);
  return (
    <div>
      <AiHeader go={go} page="Overview" />
      <CommandBar>
        <Command label="Application map" onClick={() => go({ name: "ai", page: "appmap" })} />
        <Command label="Search" onClick={() => go({ name: "ai", page: "search" })} />
        <Command label="Logs" onClick={() => go({ name: "ai", page: "logs" })} />
        <Command label="Monitor resource group" />
        <RefreshCommand onRefresh={onRefresh} />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} />
        <SimClock clock={sim.clock} />
      </CommandBar>
      {active.length > 0 && (
        <div className="mb-4">
          <Alert kind="warning" title={`${active.length} fired alert${active.length === 1 ? "" : "s"}`}>
            {active.map((alert) => `${alert.rule} (Sev${alert.severity})`).join(", ")}.{" "}
            <button type="button" className="font-semibold underline" onClick={() => go({ name: "ai", page: "alerts" })}>
              View alerts
            </button>
          </Alert>
        </div>
      )}
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Resource group", value: RESOURCE_GROUP },
          { label: "Location", value: REGION_LABEL },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Subscription ID", value: SUBSCRIPTION_ID },
          { label: "Instrumentation Key", value: INSTRUMENTATION_KEY },
          { label: "Connection String", value: `${CONNECTION_STRING.slice(0, 58)}...` },
          { label: "Workspace", value: WORKSPACE_NAME },
          { label: "Monitored app", value: APP_NAME },
        ]}
      />
      <p className="mb-3 text-[12.5px] text-[#536780]">Show data for last: 3 hours, in 5-minute bins.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <SeriesChart title="Failed requests" minutes={failed.minutes} points={failed.points} summary="Count" />
        <SeriesChart title="Server response time" minutes={duration.minutes} points={duration.points} unit=" ms" summary="Average" />
        <SeriesChart title="Server requests" minutes={requests.minutes} points={requests.points} summary="Count" />
        <Card title="Availability" description="No availability tests are configured. Availability tests aren't part of this lab." />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Application map                                                        */
/* ---------------------------------------------------------------------- */

function AppMapPage({ sim, telemetry, go, onRefresh }: { sim: IncidentState; telemetry: Telemetry; go: Go; onRefresh: () => void }) {
  const [range, setRange] = useState(30);
  const [selected, setSelected] = useState<string | null>(null);
  const stats = mapStats(telemetry, sim.clock - range, sim.clock);
  const edge = stats.edges.find((item) => item.target === selected);
  const pct = (value: number) => `${value.toFixed(1)}%`;
  return (
    <div>
      <AiHeader go={go} page="Application map" />
      <CommandBar>
        <RefreshCommand onRefresh={onRefresh} />
        <Command label="Layout" />
        <Command label="Feedback" />
        <SimClock clock={sim.clock} />
      </CommandBar>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <RangeSelect id="map-range" value={range} onChange={setRange} options={RANGES.slice(0, 3)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card title="Application map" description="Components and the calls between them. Select a component or a dependency for details.">
          <div className="grid items-center gap-4 border-t border-[#eef2f7] px-5 py-6 md:grid-cols-[200px_minmax(0,1fr)]">
            <button
              type="button"
              onClick={() => setSelected(APP_NAME)}
              aria-pressed={selected === APP_NAME}
              className={`rounded-xl border-2 px-4 py-4 text-left ${selected === APP_NAME ? "border-[#2453d4] bg-[#edf3ff]" : "border-[#d7e2f2] bg-white"}`}
            >
              <span className="block text-[14px] font-bold">{APP_NAME}</span>
              <span className="mt-1 block text-[12px] text-[#536780]">{INSTANCES.length} instances</span>
              <span className="mt-1 block text-[12px] text-[#334a68]">
                {stats.requests} calls · {stats.avgMs} ms
              </span>
              <span className={`mt-1 block text-[12px] font-semibold ${stats.failedPct > 5 ? "text-[#b52b3a]" : "text-[#007048]"}`}>{pct(stats.failedPct)} failed</span>
            </button>
            <ul className="space-y-3">
              {stats.edges.map((item) => {
                const bad = item.failedPct > 5;
                return (
                  <li key={item.target} className="flex items-center gap-3">
                    <span aria-hidden="true" className={`h-0.5 w-10 shrink-0 ${bad ? "bg-[#b52b3a]" : "bg-[#8b98aa]"}`} />
                    <button
                      type="button"
                      onClick={() => setSelected(item.target)}
                      aria-pressed={selected === item.target}
                      className={`flex-1 rounded-xl border-2 px-4 py-3 text-left ${
                        selected === item.target ? "border-[#2453d4] bg-[#edf3ff]" : bad ? "border-[#e9b9bf] bg-[#fff3f4]" : "border-[#d7e2f2] bg-white"
                      }`}
                    >
                      <span className="block text-[13.5px] font-bold">{item.label}</span>
                      <span className="block text-[12px] text-[#536780]">{item.type}</span>
                      <span className={`mt-1 block text-[12px] ${bad ? "font-semibold text-[#b52b3a]" : "text-[#334a68]"}`}>
                        {item.calls} calls · {item.avgMs} ms avg · {pct(item.failedPct)} failed
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </Card>
        <Card title={edge ? edge.label : selected === APP_NAME ? APP_NAME : "Details"}>
          <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4 text-[13px]">
            {!selected && <p className="text-[#536780]">Select a component or a dependency on the map.</p>}
            {selected === APP_NAME && (
              <>
                <dl className="grid grid-cols-2 gap-3">
                  <KeyValue label="Requests">{stats.requests}</KeyValue>
                  <KeyValue label="Failed">{pct(stats.failedPct)}</KeyValue>
                  <KeyValue label="Average duration">{stats.avgMs} ms</KeyValue>
                  <KeyValue label="Cloud role">{APP_NAME}</KeyValue>
                </dl>
                <Button onClick={() => go({ name: "ai", page: "failures" })}>Investigate failures</Button>
              </>
            )}
            {edge && (
              <>
                <dl className="grid grid-cols-2 gap-3">
                  <KeyValue label="Type">{edge.type}</KeyValue>
                  <KeyValue label="Calls">{edge.calls}</KeyValue>
                  <KeyValue label="Failed calls">
                    {edge.failed} ({pct(edge.failedPct)})
                  </KeyValue>
                  <KeyValue label="Average duration">{edge.avgMs} ms</KeyValue>
                </dl>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => go({ name: "ai", page: "failures", failuresTab: "dependencies" })}>Investigate failures</Button>
                  <Button
                    onClick={() =>
                      go({
                        name: "ai",
                        page: "search",
                        search: { ...defaultSearchFilter(), rangeMinutes: range, types: ["dependency"], resultCode: edge.type === "HTTP" ? "Canceled" : "" },
                      })
                    }
                  >
                    View in Transaction search
                  </Button>
                </div>
              </>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Transaction search and end-to-end details                              */
/* ---------------------------------------------------------------------- */

const EVENT_TYPES: Array<{ value: SearchEventType; label: string }> = [
  { value: "request", label: "Request" },
  { value: "dependency", label: "Dependency" },
  { value: "exception", label: "Exception" },
  { value: "trace", label: "Trace" },
];

function rowTitle(row: Row): string {
  switch (row.itemType) {
    case "request":
      return row.name as string;
    case "dependency":
      return row.type === "HTTP" ? `${row.name as string} (${row.target as string})` : (row.name as string);
    case "exception":
      return `${(row.type as string).split(".").pop()}: ${row.outerMessage as string}`;
    default:
      return row.message as string;
  }
}

function SearchPage({ telemetry, go, initial, onRefresh }: { telemetry: Telemetry; go: Go; initial: SearchFilter; onRefresh: () => void }) {
  const [filter, setFilter] = useState<SearchFilter>(initial);
  const results = searchTelemetry(telemetry, filter);
  const operations = [...new Set(telemetry.requests.map((row) => row.name as string))].sort();
  const update = (patch: Partial<SearchFilter>) => setFilter((current) => ({ ...current, ...patch }));
  return (
    <div>
      <AiHeader go={go} page="Transaction search" />
      <CommandBar>
        <RefreshCommand onRefresh={onRefresh} />
        <Command label="Reset" onClick={() => setFilter(defaultSearchFilter())} />
        <Command label="View in Logs" onClick={() => go({ name: "ai", page: "logs" })} />
        <SimClock clock={telemetry.clock} />
      </CommandBar>
      <Card className="mb-4">
        <div className="grid gap-4 px-5 py-4 md:grid-cols-4">
          <Field id="search-range" label="Time range">
            <Select id="search-range" value={String(filter.rangeMinutes)} onChange={(value) => update({ rangeMinutes: Number(value) })} options={RANGES.slice(0, 3)} />
          </Field>
          <Field id="search-code" label="Result code">
            <Select
              id="search-code"
              value={filter.resultCode}
              onChange={(value) => update({ resultCode: value })}
              options={[{ value: "", label: "Any" }, ...["200", "404", "500", "Canceled"].map((code) => ({ value: code, label: code }))]}
            />
          </Field>
          <Field id="search-operation" label="Operation name">
            <Select
              id="search-operation"
              value={filter.operationName}
              onChange={(value) => update({ operationName: value })}
              options={[{ value: "", label: "Any" }, ...operations.map((name) => ({ value: name, label: name }))]}
            />
          </Field>
          <Field id="search-text" label="Search">
            <TextInput id="search-text" value={filter.text} placeholder="Search terms" onChange={(event) => update({ text: event.target.value })} />
          </Field>
        </div>
        <fieldset className="border-t border-[#eef2f7] px-5 py-3">
          <legend className="sr-only">Event types</legend>
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-[13px] font-semibold">Event types</span>
            {EVENT_TYPES.map((type) => (
              <Checkbox
                key={type.value}
                label={type.label}
                checked={filter.types.includes(type.value)}
                onChange={(on) => update({ types: on ? [...filter.types, type.value] : filter.types.filter((item) => item !== type.value) })}
              />
            ))}
          </div>
        </fieldset>
      </Card>
      <p className="mb-2 text-[12.5px] text-[#536780]">
        {results.length === 50 ? "Showing the 50 most recent results." : `${results.length} results.`} Select a result to see its end-to-end transaction details.
      </p>
      <div className="overflow-x-auto rounded-xl border border-[#d7e2f2] bg-white">
        <table aria-label="Search results" className="w-full min-w-[720px] text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
              <th scope="col" className="px-4 py-2">Timestamp</th>
              <th scope="col" className="px-3 py-2">Event type</th>
              <th scope="col" className="px-3 py-2">Details</th>
              <th scope="col" className="px-3 py-2">Result code</th>
              <th scope="col" className="px-3 py-2">Duration</th>
            </tr>
          </thead>
          <tbody>
            {results.map((row) => (
              <tr key={`${row.itemType as string}-${row.id ?? ""}-${(row.timestamp as KqlDate).ms}-${row.operation_Id as string}`} className="border-b border-[#eef2f7] last:border-b-0">
                <td className="whitespace-nowrap px-4 py-2 text-[#536780]">{formatTime((row.timestamp as KqlDate).ms)}</td>
                <td className="px-3 py-2">{EVENT_TYPES.find((type) => type.value === row.itemType)?.label}</td>
                <td className="max-w-[360px] truncate px-3 py-2">
                  <RowLink onClick={() => go({ name: "transaction", operationId: row.operation_Id as string, back: filter })}>{rowTitle(row)}</RowLink>
                </td>
                <td className={`px-3 py-2 ${row.success === false ? "font-semibold text-[#b52b3a]" : ""}`}>{(row.resultCode as string | undefined) ?? ""}</td>
                <td className="px-3 py-2">{typeof row.duration === "number" ? `${row.duration} ms` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {results.length === 0 && <p className="px-5 py-8 text-center text-[13px] text-[#536780]">No results match these filters.</p>}
      </div>
    </div>
  );
}

function TransactionView({ telemetry, operationId, back, go }: { telemetry: Telemetry; operationId: string; back: SearchFilter; go: Go }) {
  const operation = findOperation(telemetry, operationId);
  const items = operation ? [operation.request, ...operation.dependencies, ...operation.exceptions] : [];
  const firstFailed = items.find((row) => row.itemType === "exception") ?? items.find((row) => row.success === false) ?? items[0];
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  if (!operation) {
    return (
      <Alert kind="error" title="Transaction not found">
        No telemetry was found for operation {operationId}.
      </Alert>
    );
  }
  const keyOf = (row: Row) => `${row.itemType as string}-${(row.id as string | undefined) ?? (row.timestamp as KqlDate).ms}`;
  const selected = items.find((row) => keyOf(row) === selectedKey) ?? firstFailed;
  const start = (operation.request.timestamp as KqlDate).ms;
  const total = Math.max(operation.request.duration as number, 1);
  return (
    <div>
      <Breadcrumbs items={[...aiCrumbs(go), { label: "Transaction search", onClick: () => go({ name: "ai", page: "search", search: back }) }, { label: "End-to-end transaction" }]} />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">End-to-end transaction details</h1>
      <p className="mb-4 text-[12.5px] text-[#536780]">Operation ID: {operationId}</p>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card title="End-to-end transaction" description={`${operation.request.name as string} · ${formatTime(start)}`}>
          <div className="overflow-x-auto border-t border-[#eef2f7]">
            <table aria-label="Transaction timeline" className="w-full min-w-[620px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                  <th scope="col" className="px-4 py-2">Event</th>
                  <th scope="col" className="px-3 py-2">Res.</th>
                  <th scope="col" className="px-3 py-2">Duration</th>
                  <th scope="col" className="w-[40%] px-3 py-2">Timeline</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const offset = (row.timestamp as KqlDate).ms - start;
                  const width = typeof row.duration === "number" ? Math.max(2, (row.duration / total) * 100) : 1;
                  const failed = row.success === false || row.itemType === "exception";
                  const label =
                    row.itemType === "request"
                      ? `${APP_NAME} · ${row.name as string}`
                      : row.itemType === "dependency"
                        ? `${row.type as string} · ${row.name as string}${row.type === "HTTP" ? ` (${row.target as string})` : ""}`
                        : `Exception · ${(row.type as string).split(".").pop()}`;
                  return (
                    <tr key={keyOf(row)} className={`border-b border-[#eef2f7] last:border-b-0 ${selected === row ? "bg-[#edf3ff]" : ""}`}>
                      <td className={`px-4 py-2 ${row.itemType === "request" ? "" : "pl-8"}`}>
                        <button type="button" onClick={() => setSelectedKey(keyOf(row))} className={`text-left font-medium hover:underline ${failed ? "text-[#b52b3a]" : "text-[#2453d4]"}`}>
                          {label}
                        </button>
                      </td>
                      <td className={`px-3 py-2 ${failed ? "font-semibold text-[#b52b3a]" : ""}`}>{(row.resultCode as string | undefined) ?? ""}</td>
                      <td className="px-3 py-2">{typeof row.duration === "number" ? `${row.duration} ms` : ""}</td>
                      <td className="px-3 py-2">
                        <div className="relative h-3 rounded bg-[#f1f5fc]">
                          <span
                            aria-hidden="true"
                            className={`absolute top-0 h-3 rounded ${failed ? "bg-[#b52b3a]" : "bg-[#2453d4]"}`}
                            style={{ left: `${Math.min(98, (offset / total) * 100)}%`, width: `${Math.min(width, 100)}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title={selected.itemType === "exception" ? "Exception properties" : selected.itemType === "dependency" ? "Dependency properties" : "Request properties"}>
          <dl className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
            {selected.itemType === "exception" ? (
              <>
                <KeyValue label="Exception type">{selected.type as string}</KeyValue>
                <KeyValue label="Message">{selected.outerMessage as string}</KeyValue>
                <KeyValue label="Innermost exception">{`${selected.innermostType as string}: ${selected.innermostMessage as string}`}</KeyValue>
                <KeyValue label="Failed method">{selected.method as string}</KeyValue>
                <KeyValue label="Problem Id">{selected.problemId as string}</KeyValue>
              </>
            ) : selected.itemType === "dependency" ? (
              <>
                <KeyValue label="Dependency type">{selected.type as string}</KeyValue>
                <KeyValue label="Target">{selected.target as string}</KeyValue>
                <KeyValue label="Command">{selected.data as string}</KeyValue>
                <KeyValue label="Result code">{selected.resultCode as string}</KeyValue>
                <KeyValue label="Successful call">{String(selected.success)}</KeyValue>
                <KeyValue label="Duration">{`${selected.duration as number} ms`}</KeyValue>
              </>
            ) : (
              <>
                <KeyValue label="Name">{selected.name as string}</KeyValue>
                <KeyValue label="URL">{selected.url as string}</KeyValue>
                <KeyValue label="Response code">{selected.resultCode as string}</KeyValue>
                <KeyValue label="Successful request">{String(selected.success)}</KeyValue>
                <KeyValue label="Response time">{`${selected.duration as number} ms`}</KeyValue>
              </>
            )}
            <KeyValue label="Event time">{formatTime((selected.timestamp as KqlDate).ms)}</KeyValue>
            <KeyValue label="Cloud role name">{selected.cloud_RoleName as string}</KeyValue>
            <KeyValue label="Cloud role instance">{selected.cloud_RoleInstance as string}</KeyValue>
            <KeyValue label="Application version">{selected.application_Version as string}</KeyValue>
          </dl>
        </Card>
      </div>
      <Card title={`Traces & events (${operation.traces.length})`} className="mt-4">
        <div className="space-y-1 border-t border-[#eef2f7] px-5 py-3 text-[13px]">
          {operation.traces.length === 0 && <p className="text-[#536780]">No traces for this operation.</p>}
          {operation.traces.map((row) => (
            <p key={(row.timestamp as KqlDate).ms}>
              <span className="text-[#536780]">{formatTime((row.timestamp as KqlDate).ms)}</span> · {row.severityLevel === 2 ? "Warning" : "Information"} · {row.message as string}
            </p>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Failures and Performance                                               */
/* ---------------------------------------------------------------------- */

function FailuresPage({ telemetry, go, initialTab, onRefresh }: { telemetry: Telemetry; go: Go; initialTab: FailuresTab; onRefresh: () => void }) {
  const [tab, setTab] = useState<FailuresTab>(initialTab);
  const [range, setRange] = useState(60);
  const from = telemetry.clock - range;
  const summary = operationSummary(telemetry, from, telemetry.clock);
  const series = metricSeries(telemetry, "requests/failed", "Count", from, telemetry.clock);
  const drill = (search: Partial<SearchFilter>) => go({ name: "ai", page: "search", search: { ...defaultSearchFilter(), rangeMinutes: Math.min(range, 240), ...search } });
  return (
    <div>
      <AiHeader go={go} page="Failures" />
      <CommandBar>
        <RefreshCommand onRefresh={onRefresh} />
        <Command label="View in Logs" onClick={() => go({ name: "ai", page: "logs" })} />
        <SimClock clock={telemetry.clock} />
      </CommandBar>
      <div className="mb-4">
        <RangeSelect id="failures-range" value={range} onChange={setRange} options={RANGES.slice(0, 3)} />
      </div>
      <div className="mb-4">
        <SeriesChart title="Failed requests" minutes={series.minutes} points={series.points} summary="Count, 5-minute bins" />
      </div>
      <Tabs
        label="Failures"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "operations", label: "Operations" },
          { id: "dependencies", label: "Dependencies" },
          { id: "exceptions", label: "Exceptions" },
        ]}
      />
      {tab === "operations" && (
        <DataTable
          variant="azure"
          label="Failed operations"
          rows={summary.operations}
          rowKey={(row) => row.name}
          columns={[
            { header: "Operation name", cell: (row) => row.name, text: (row) => row.name },
            { header: "Failed", cell: (row) => <span className={row.failed ? "font-semibold text-[#b52b3a]" : ""}>{row.failed}</span> },
            { header: "Count", cell: (row) => row.count },
            {
              header: "Samples",
              cell: (row) =>
                row.failed > 0 ? <RowLink onClick={() => drill({ operationName: row.name, types: ["request"], resultCode: row.name === "GET /api/products/{id}" ? "404" : "500" })}>Drill into {row.failed} samples</RowLink> : "",
            },
          ]}
        />
      )}
      {tab === "dependencies" && (
        <DataTable
          variant="azure"
          label="Failed dependencies"
          rows={summary.dependencies}
          rowKey={(row) => row.target}
          columns={[
            { header: "Dependency name", cell: (row) => row.name, text: (row) => row.name },
            { header: "Type", cell: (row) => row.type },
            { header: "Target", cell: (row) => row.target },
            { header: "Failed", cell: (row) => <span className={row.failed ? "font-semibold text-[#b52b3a]" : ""}>{row.failed}</span> },
            { header: "Count", cell: (row) => row.count },
            { header: "Avg duration", cell: (row) => `${row.avgMs} ms` },
            {
              header: "Samples",
              cell: (row) => (row.failed > 0 ? <RowLink onClick={() => drill({ types: ["dependency"], resultCode: row.type === "HTTP" ? "Canceled" : "1205" })}>Drill into {row.failed} samples</RowLink> : ""),
            },
          ]}
        />
      )}
      {tab === "exceptions" && (
        <DataTable
          variant="azure"
          label="Exception types"
          rows={summary.exceptionTypes}
          rowKey={(row) => row.type}
          emptyTitle="No exceptions in this time range"
          columns={[
            { header: "Exception type", cell: (row) => row.type, text: (row) => row.type },
            { header: "Count", cell: (row) => row.count },
            { header: "Samples", cell: (row) => <RowLink onClick={() => drill({ types: ["exception"], text: row.type })}>Drill into {row.count} samples</RowLink> },
          ]}
        />
      )}
    </div>
  );
}

function PerformancePage({ telemetry, go, onRefresh }: { telemetry: Telemetry; go: Go; onRefresh: () => void }) {
  const [range, setRange] = useState(60);
  const from = telemetry.clock - range;
  const summary = operationSummary(telemetry, from, telemetry.clock);
  const series = metricSeries(telemetry, "requests/duration", "Average", from, telemetry.clock);
  return (
    <div>
      <AiHeader go={go} page="Performance" />
      <CommandBar>
        <RefreshCommand onRefresh={onRefresh} />
        <Command label="View in Logs" onClick={() => go({ name: "ai", page: "logs" })} />
        <SimClock clock={telemetry.clock} />
      </CommandBar>
      <div className="mb-4">
        <RangeSelect id="performance-range" value={range} onChange={setRange} options={RANGES.slice(0, 3)} />
      </div>
      <div className="mb-4">
        <SeriesChart title="Server response time" minutes={series.minutes} points={series.points} unit=" ms" summary="Average, 5-minute bins" />
      </div>
      <DataTable
        variant="azure"
        label="Operations"
        rows={summary.operations}
        rowKey={(row) => row.name}
        columns={[
          { header: "Operation name", cell: (row) => row.name, text: (row) => row.name },
          { header: "Duration (avg)", cell: (row) => `${row.avgMs} ms` },
          { header: "Duration (50th)", cell: (row) => `${row.p50Ms} ms` },
          { header: "Duration (95th)", cell: (row) => `${row.p95Ms} ms` },
          { header: "Count", cell: (row) => row.count },
        ]}
      />
      <p className="mt-3 text-[12.5px] text-[#536780]">
        Tip: a timeout can make response time look better. Slow calls that used to succeed are now cut off early and fail.
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Pages shared by Application Insights and Monitor                      */
/* ---------------------------------------------------------------------- */

function SharedPage({
  area,
  page,
  sim,
  telemetry,
  go,
  onRefresh,
  logsDraft,
  setLogsDraft,
  onRun,
  onCreateActionGroup,
  onOpenAlert,
  onDeleteRule,
}: {
  area: Area;
  page: string;
  sim: IncidentState;
  telemetry: Telemetry;
  go: Go;
  onRefresh: () => void;
  logsDraft: string;
  setLogsDraft: (value: string) => void;
  onRun: (query: string, range: number) => KqlResult;
  onCreateActionGroup: () => void;
  onOpenAlert: (id: string) => void;
  onDeleteRule: (rule: string) => void;
}) {
  const header =
    area === "ai" ? (
      <AiHeader go={go} page={page === "alert-rules" ? "Alert rules" : page[0].toUpperCase() + page.slice(1)} />
    ) : (
      <>
        <Breadcrumbs items={page === "alert-rules" ? [...monitorCrumbs(go), { label: "Alerts", onClick: () => go({ name: "monitor", page: "alerts" }) }] : monitorCrumbs(go)} />
        <PageHeading title={page === "alert-rules" ? "Alert rules" : `${MONITOR_LABEL} | ${page[0].toUpperCase() + page.slice(1)}`} />
      </>
    );
  switch (page) {
    case "logs":
      return (
        <div>
          {header}
          <LogsPage key={area} sim={sim} draft={logsDraft} setDraft={setLogsDraft} onRun={onRun} />
        </div>
      );
    case "workbooks":
      return (
        <div>
          {header}
          <WorkbooksGallery area={area} sim={sim} go={go} />
        </div>
      );
    case "alerts":
      return (
        <div>
          {header}
          <AlertsPage area={area} sim={sim} go={go} onRefresh={onRefresh} onCreateActionGroup={onCreateActionGroup} onOpenAlert={onOpenAlert} />
        </div>
      );
    case "alert-rules":
      return (
        <div>
          {header}
          <AlertRulesPage area={area} sim={sim} go={go} onDeleteRule={onDeleteRule} />
        </div>
      );
    default:
      return (
        <div>
          {header}
          <MetricsPage telemetry={telemetry} />
        </div>
      );
  }
}

/* ---------------------------------------------------------------------- */
/* Logs                                                                   */
/* ---------------------------------------------------------------------- */

const SAMPLE_QUERIES = [
  { label: "Failed requests by operation", query: "requests\n| where success == false\n| summarize count() by name, resultCode" },
  { label: "Requests over time", query: "requests\n| summarize count() by bin(timestamp, 5m)\n| render timechart" },
  { label: "Recent warnings", query: "traces\n| where severityLevel >= 2\n| order by timestamp desc\n| take 20" },
];

function chartFromResult(result: Extract<KqlResult, { ok: true }>) {
  const timeIndex = result.columns.findIndex((_, position) => result.rows.some((row) => typeof row[position] === "object" && row[position] !== null && (row[position] as KqlDate).kind === "datetime"));
  const valueIndexes = result.columns
    .map((_, position) => position)
    .filter((position) => position !== timeIndex && result.rows.some((row) => typeof row[position] === "number"));
  if (timeIndex < 0 || valueIndexes.length === 0) {
    return null;
  }
  const sorted = [...result.rows].sort((a, b) => (a[timeIndex] as KqlDate).ms - (b[timeIndex] as KqlDate).ms);
  return valueIndexes.slice(0, 3).map((position) => ({
    title: result.columns[position],
    minutes: sorted.map((row) => msMinute((row[timeIndex] as KqlDate).ms)),
    points: sorted.map((row) => (typeof row[position] === "number" ? Math.round((row[position] as number) * 100) / 100 : 0)),
  }));
}

function ResultsGrid({ result, limit = 100, label = "Query results" }: { result: Extract<KqlResult, { ok: true }>; limit?: number; label?: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[#d7e2f2] bg-white">
      <table aria-label={label} className="w-full text-left text-[12.5px]">
        <thead>
          <tr className="border-b border-[#d7e2f2] font-semibold text-[#334a68]">
            {result.columns.map((column) => (
              <th key={column} scope="col" className="whitespace-nowrap px-3 py-2">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.slice(0, limit).map((row, index) => (
            <tr key={index} className="border-b border-[#eef2f7] last:border-b-0">
              {row.map((value: KqlValue, position) => (
                <td key={position} className="max-w-[420px] truncate px-3 py-1.5 font-mono text-[12px]" title={formatValue(value)}>
                  {formatValue(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {result.rows.length === 0 && <p className="px-5 py-6 text-center text-[13px] text-[#536780]">No results found in the selected time range.</p>}
    </div>
  );
}

function LogsPage({ sim, draft, setDraft, onRun }: { sim: IncidentState; draft: string; setDraft: (value: string) => void; onRun: (query: string, range: number) => KqlResult }) {
  const [range, setRange] = useState(1440);
  const [result, setResult] = useState<KqlResult | null>(null);
  const [tab, setTab] = useState<"results" | "chart">("results");
  const [openTable, setOpenTable] = useState<string | null>(null);
  const run = () => {
    const next = onRun(draft, range);
    setResult(next);
    setTab(next.ok && next.render ? "chart" : "results");
  };
  const chart = result?.ok ? chartFromResult(result) : null;
  return (
    <div>
      <CommandBar>
        <Button variant="primary" onClick={run}>
          <PlayIcon width={12} height={12} />
          Run
        </Button>
        <Command label="Save" />
        <Command label="Share" />
        <Command label="New alert rule" />
        <SimClock clock={sim.clock} />
      </CommandBar>
      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <Card title="Tables" description={`Scope: ${AI_NAME}`}>
          <ul className="space-y-1 border-t border-[#eef2f7] px-4 py-3 text-[13px]">
            {KQL_TABLES.map((table) => (
              <li key={table}>
                <button type="button" aria-expanded={openTable === table} onClick={() => setOpenTable(openTable === table ? null : table)} className="font-semibold text-[#2453d4] hover:underline">
                  {table}
                </button>
                {openTable === table && (
                  <ul className="ml-3 mt-1 space-y-0.5 font-mono text-[11.5px] text-[#536780]">
                    {TABLE_COLUMNS[table].map((column) => (
                      <li key={column}>{column}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          <div className="border-t border-[#eef2f7] px-4 py-3">
            <p className="text-[12px] font-semibold text-[#536780]">Example queries</p>
            <ul className="mt-1 space-y-1">
              {SAMPLE_QUERIES.map((sample) => (
                <li key={sample.label}>
                  <button type="button" onClick={() => setDraft(sample.query)} className="text-left text-[12.5px] text-[#2453d4] hover:underline">
                    {sample.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </Card>
        <div className="min-w-0 space-y-3">
          <RangeSelect id="logs-range" value={range} onChange={setRange} />
          <Field id="kql-query" label="Query" description="Kusto Query Language (KQL). Start with a table, then pipe it into operators like where, summarize, order by and take.">
            <textarea id="kql-query" rows={6} spellCheck={false} value={draft} onChange={(event) => setDraft(event.target.value)} className={textareaClass} placeholder="Type your query here, for example: exceptions | summarize count() by type" />
          </Field>
          {result && !result.ok && (
            <Alert kind="error" title="Query error">
              {result.error}
            </Alert>
          )}
          {result?.ok && (
            <div>
              <Tabs
                label="Query output"
                active={tab}
                onChange={setTab}
                tabs={[
                  { id: "results", label: "Results" },
                  { id: "chart", label: "Chart" },
                ]}
              />
              <p className="mb-2 text-[12.5px] text-[#536780]">
                {result.rows.length} record{result.rows.length === 1 ? "" : "s"}
                {result.rows.length > 100 ? ". Showing the first 100." : "."}
              </p>
              {tab === "results" ? (
                <ResultsGrid result={result} />
              ) : chart ? (
                <div className="grid gap-4">
                  {chart.map((series) => (
                    <SeriesChart key={series.title} title={series.title} minutes={series.minutes} points={series.points} />
                  ))}
                </div>
              ) : (
                <Alert kind="info">A chart needs a datetime column and a number column. Try | summarize count() by bin(timestamp, 5m).</Alert>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Workbooks                                                              */
/* ---------------------------------------------------------------------- */

function WorkbooksGallery({ area, sim, go }: { area: Area; sim: IncidentState; go: Go }) {
  const create = () => go({ name: "workbook", area, id: null, editing: true });
  return (
    <div>
      <CommandBar>
        <Command label="+ New" icon={<PlusIcon width={14} height={14} />} onClick={create} />
        <Command label="Open" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <Card title="Quick start" className="mb-4">
        <div className="grid gap-3 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-4">
          <button type="button" onClick={create} className="rounded-lg border border-[#d7e2f2] px-3 py-3 text-left text-[13px] hover:border-[#2453d4]">
            <span className="block font-semibold">Empty</span>
            <span className="text-[12px] text-[#536780]">A completely empty workbook.</span>
          </button>
          {["Failure Analysis", "Performance Analysis", "Usage Analysis"].map((template) => (
            <div key={template} title="Not part of this lab" className="rounded-lg border border-[#e4ebf5] px-3 py-3 text-[13px] text-[#a7b2c2]">
              <span className="block font-semibold">{template}</span>
              <span className="text-[12px]">Template</span>
            </div>
          ))}
        </div>
      </Card>
      <Card title="Workbooks" count={sim.workbooks.length}>
        <div className="border-t border-[#eef2f7]">
          <DataTable
            variant="azure"
            label="Saved workbooks"
            rows={sim.workbooks}
            rowKey={(row) => row.id}
            emptyTitle="No workbooks yet"
            emptyBody="Select + New to build a workbook with charts for this app."
            columns={[
              { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "workbook", area, id: row.id, editing: false })}>{row.title}</RowLink>, text: (row) => row.title },
              { header: "Resource group", cell: (row) => row.resourceGroup },
              { header: "Items", cell: (row) => row.items.filter((item) => item.kind !== "text").length },
              { header: "Modified", cell: (row) => formatClock(row.savedAtMinute) },
            ]}
          />
        </div>
      </Card>
    </div>
  );
}

function WorkbookItemView({ item, telemetry }: { item: WorkbookItem; telemetry: Telemetry }) {
  if (item.kind === "text") {
    return (
      <div className="space-y-1 text-[13px]">
        {item.markdown.split("\n").map((line, index) =>
          line.startsWith("#") ? (
            <h2 key={index} className="font-[family-name:var(--font-inter)] text-[17px] font-bold">
              {line.replace(/^#+\s*/, "")}
            </h2>
          ) : line.trim() === "---" ? (
            <hr key={index} className="border-[#d7e2f2]" />
          ) : (
            <p key={index}>{line}</p>
          ),
        )}
      </div>
    );
  }
  if (item.kind === "metric") {
    const series = metricSeries(telemetry, item.metric, item.aggregation, telemetry.clock - 240, telemetry.clock);
    return (
      <SeriesChart
        title={item.title.trim() || `${metricInfo(item.metric).label} (${item.aggregation})`}
        minutes={series.minutes}
        points={series.points}
        unit={metricInfo(item.metric).unit}
        summary={`${AI_NAME} · ${metricInfo(item.metric).label}, ${item.aggregation} · ${item.visualization === "bar" ? "Bar chart" : "Line chart"}`}
      />
    );
  }
  const result = runKql(item.query, telemetry, { fromMinute: telemetry.clock - 240 });
  if (!result.ok) {
    return (
      <Alert kind="error" title={item.title.trim() || "Query error"}>
        {result.error}
      </Alert>
    );
  }
  const chart = item.visualization !== "table" ? chartFromResult(result) : null;
  if (chart) {
    return (
      <div className="grid gap-3">
        {chart.map((series) => (
          <SeriesChart key={series.title} title={`${item.title.trim() || "Query"}: ${series.title}`} minutes={series.minutes} points={series.points} />
        ))}
      </div>
    );
  }
  return <ResultsGrid result={result} limit={10} label={item.title.trim() || "Query results"} />;
}

function MetricItemEditor({ item, onChange }: { item: Extract<WorkbookItem, { kind: "metric" }>; onChange: (item: WorkbookItem) => void }) {
  const info = metricInfo(item.metric);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field id={`${item.id}-resource`} label="Resource">
        <Select id={`${item.id}-resource`} value={AI_NAME} onChange={() => undefined} options={[{ value: AI_NAME, label: AI_NAME }]} />
      </Field>
      <Field id={`${item.id}-metric`} label="Metric">
        <Select
          id={`${item.id}-metric`}
          value={item.metric}
          onChange={(value) => {
            const metric = value as MetricId;
            const aggregations = metricInfo(metric).aggregations;
            onChange({ ...item, metric, aggregation: aggregations.includes(item.aggregation) ? item.aggregation : aggregations[0] });
          }}
          options={METRICS.map((metric) => ({ value: metric.id, label: metric.label }))}
        />
      </Field>
      <Field id={`${item.id}-aggregation`} label="Aggregation">
        <Select
          id={`${item.id}-aggregation`}
          value={item.aggregation}
          onChange={(value) => onChange({ ...item, aggregation: value as Aggregation })}
          options={info.aggregations.map((value) => ({ value, label: value }))}
        />
      </Field>
      <Field id={`${item.id}-visualization`} label="Visualization">
        <Select
          id={`${item.id}-visualization`}
          value={item.visualization}
          onChange={(value) => onChange({ ...item, visualization: value as "line" | "bar" })}
          options={[
            { value: "line", label: "Line chart" },
            { value: "bar", label: "Bar chart" },
          ]}
        />
      </Field>
      <Field id={`${item.id}-title`} label="Chart title" description="Optional. Leave empty to use the metric name.">
        <TextInput id={`${item.id}-title`} value={item.title} onChange={(event) => onChange({ ...item, title: event.target.value })} />
      </Field>
    </div>
  );
}

function QueryItemEditor({ item, onChange, onRun }: { item: Extract<WorkbookItem, { kind: "query" }>; onChange: (item: WorkbookItem) => void; onRun: () => void }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id={`${item.id}-source`} label="Data source">
          <Select id={`${item.id}-source`} value="logs" onChange={() => undefined} options={[{ value: "logs", label: "Logs (Analytics)" }]} />
        </Field>
        <Field id={`${item.id}-visualization`} label="Visualization">
          <Select
            id={`${item.id}-visualization`}
            value={item.visualization}
            onChange={(value) => onChange({ ...item, visualization: value as "timechart" | "barchart" | "table" })}
            options={[
              { value: "timechart", label: "Time chart" },
              { value: "barchart", label: "Bar chart" },
              { value: "table", label: "Grid" },
            ]}
          />
        </Field>
        <Field id={`${item.id}-title`} label="Chart title">
          <TextInput id={`${item.id}-title`} value={item.title} onChange={(event) => onChange({ ...item, title: event.target.value })} />
        </Field>
      </div>
      <Field id={`${item.id}-query`} label="Log query" description={`Runs against ${AI_NAME} over the last 4 hours.`}>
        <textarea id={`${item.id}-query`} rows={4} spellCheck={false} value={item.query} onChange={(event) => onChange({ ...item, query: event.target.value })} className={textareaClass} />
      </Field>
      <Button onClick={onRun}>
        <PlayIcon width={12} height={12} />
        Run Query
      </Button>
    </div>
  );
}

function WorkbookEditor({
  area,
  telemetry,
  workbook,
  startEditing,
  go,
  onSave,
}: {
  area: Area;
  telemetry: Telemetry;
  workbook: Workbook | undefined;
  startEditing: boolean;
  go: Go;
  onSave: (input: { id?: string; title: string; resourceGroup: string; items: WorkbookItem[] }) => string | null;
}) {
  const [items, setItems] = useState<WorkbookItem[]>(
    () => workbook?.items ?? [{ kind: "text", id: "item-1", markdown: "## New workbook\n---\nWelcome to your new workbook. Use Add to add charts for this app." }],
  );
  const [editing, setEditing] = useState(startEditing);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [counter, setCounter] = useState(() => (workbook?.items.length ?? 1) + 1);
  const [ranQueries, setRanQueries] = useState<Record<string, string>>(() =>
    Object.fromEntries((workbook?.items ?? []).filter((item) => item.kind === "query").map((item) => [item.id, (item as Extract<WorkbookItem, { kind: "query" }>).query])),
  );
  const [saveOpen, setSaveOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = (kind: "text" | "metric" | "query") => {
    const id = `item-${counter}-${kind}`;
    const item: WorkbookItem =
      kind === "metric"
        ? { kind, id, title: "", metric: "requests/count", aggregation: "Count", visualization: "line" }
        : kind === "query"
          ? { kind, id, title: "", query: "", visualization: "timechart" }
          : { kind, id, markdown: "" };
    setCounter((value) => value + 1);
    setItems((current) => [...current, item]);
    setOpenItem(id);
  };
  const update = (next: WorkbookItem) => setItems((current) => current.map((item) => (item.id === next.id ? next : item)));
  const remove = (id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
    setOpenItem(null);
  };
  const save = (title: string, resourceGroup: string) => {
    // Unrun query edits are saved as typed, like the real editor.
    const problem = onSave({ id: workbook?.id, title, resourceGroup, items });
    setError(problem);
    if (!problem) {
      setSaveOpen(false);
    }
    return problem;
  };

  const title = workbook?.title ?? "New Workbook";
  return (
    <div>
      <Breadcrumbs items={[...areaCrumbs(go, area), { label: "Workbooks", onClick: () => go(pageOf(area, "workbooks")) }, { label: title }]} />
      <PageHeading title={`${title}${editing ? " (editing)" : ""}`} description={`${area === "ai" ? AI_NAME : MONITOR_LABEL} · Workbook`} />
      <CommandBar>
        {editing ? (
          <Command
            label="Done editing"
            onClick={() => {
              setOpenItem(null);
              setEditing(false);
            }}
          />
        ) : (
          <Command label="Edit" onClick={() => setEditing(true)} />
        )}
        <Command
          label="Save"
          onClick={() => {
            if (workbook) {
              save(workbook.title, workbook.resourceGroup);
            } else {
              setError(null);
              setSaveOpen(true);
            }
          }}
        />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
        <Command label="Share" />
      </CommandBar>
      {error && !saveOpen && (
        <div className="mb-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="space-y-4">
        {items.map((item, position) => {
          const isOpen = editing && openItem === item.id;
          const shown: WorkbookItem = item.kind === "query" ? { ...item, query: ranQueries[item.id] ?? "" } : item;
          return (
            <section key={item.id} aria-label={workbookItemTitle(item, position)} className={editing ? "rounded-xl border border-dashed border-[#9db3d9] bg-white p-3" : ""}>
              {editing && (
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="text-[12px] font-semibold text-[#536780]">{workbookItemTitle(item, position)}</span>
                  {!isOpen && (
                    <Button variant="ghost" onClick={() => setOpenItem(item.id)}>
                      Edit item
                    </Button>
                  )}
                  <Button variant="ghost" onClick={() => remove(item.id)} aria-label={`Remove ${workbookItemTitle(item, position)}`}>
                    Remove
                  </Button>
                </div>
              )}
              {isOpen && (
                <div className="mb-3 rounded-lg bg-[#f8fafd] p-3">
                  {item.kind === "metric" && <MetricItemEditor item={item} onChange={update} />}
                  {item.kind === "query" && <QueryItemEditor item={item} onChange={update} onRun={() => setRanQueries((current) => ({ ...current, [item.id]: item.query }))} />}
                  {item.kind === "text" && (
                    <Field id={`${item.id}-markdown`} label="Markdown text">
                      <textarea id={`${item.id}-markdown`} rows={4} value={item.markdown} onChange={(event) => update({ ...item, markdown: event.target.value })} className={textareaClass} />
                    </Field>
                  )}
                  <div className="mt-3">
                    <Button
                      variant="primary"
                      onClick={() => {
                        if (item.kind === "query") {
                          setRanQueries((current) => ({ ...current, [item.id]: item.query }));
                        }
                        setOpenItem(null);
                      }}
                    >
                      Done Editing
                    </Button>
                  </div>
                </div>
              )}
              {item.kind === "query" && !ranQueries[item.id] ? (
                <p className="text-[12.5px] text-[#536780]">The query hasn&apos;t run yet. Select Run Query.</p>
              ) : (
                <WorkbookItemView item={item.kind === "query" ? shown : item} telemetry={telemetry} />
              )}
            </section>
          );
        })}
      </div>
      {editing && (
        <div className="mt-4">
          <CommandMenu
            label="Add"
            variant="button"
            items={[
              { label: "Add text", onClick: () => add("text") },
              { label: "Add parameters" },
              { label: "Add links/tabs" },
              { label: "Add query", onClick: () => add("query") },
              { label: "Add metric", onClick: () => add("metric") },
              { label: "Add group" },
            ]}
          />
        </div>
      )}
      {saveOpen && <SaveWorkbookDialog error={error} onClose={() => setSaveOpen(false)} onSave={save} />}
    </div>
  );
}

function SaveWorkbookDialog({ error, onClose, onSave }: { error: string | null; onClose: () => void; onSave: (title: string, resourceGroup: string) => string | null }) {
  const [title, setTitle] = useState("");
  const [group, setGroup] = useState<string>(RESOURCE_GROUP);
  return (
    <Modal
      title="Save As"
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => onSave(title, group)}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="workbook-title" label="Title">
          <TextInput id="workbook-title" value={title} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field id="workbook-subscription" label="Subscription">
          <Select id="workbook-subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
        </Field>
        <Field id="workbook-group" label="Resource group" description="Workbooks are Azure resources. Keep them with the app they describe.">
          <Select id="workbook-group" value={group} onChange={setGroup} options={RESOURCE_GROUPS.map((value) => ({ value, label: value }))} />
        </Field>
        <Field id="workbook-location" label="Location">
          <Select id="workbook-location" value="eastus" onChange={() => undefined} options={[{ value: "eastus", label: REGION_LABEL }]} disabled />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Alerts                                                                 */
/* ---------------------------------------------------------------------- */

function AlertsPage({
  area,
  sim,
  go,
  onRefresh,
  onCreateActionGroup,
  onOpenAlert,
}: {
  area: Area;
  sim: IncidentState;
  go: Go;
  onRefresh: () => void;
  onCreateActionGroup: () => void;
  onOpenAlert: (id: string) => void;
}) {
  const alerts = [...sim.alerts].reverse();
  return (
    <div>
      <CommandBar>
        <CommandMenu
          label="+ Create"
          items={[
            { label: "Alert rule", onClick: () => go({ name: "create-alert", area }) },
            { label: "Action group", onClick: onCreateActionGroup },
            { label: "Alert processing rule" },
          ]}
        />
        <Command label="Alert rules" onClick={() => go(pageOf(area, "alert-rules"))} />
        <Command label="Action groups" onClick={() => go({ name: "monitor", page: "action-groups" })} />
        <RefreshCommand onRefresh={onRefresh} />
        <SimClock clock={sim.clock} />
      </CommandBar>
      <div className="mb-4 grid grid-cols-3 gap-3 sm:grid-cols-6">
        {[{ label: "Total alerts", count: sim.alerts.length }, ...SEVERITIES.map((severity) => ({ label: `Sev${severity.value}`, count: sim.alerts.filter((alert) => alert.severity === severity.value).length }))].map((tile) => (
          <div key={tile.label} className="rounded-lg border border-[#d7e2f2] bg-white px-3 py-2">
            <p className="text-[12px] text-[#536780]">{tile.label}</p>
            <p className="text-[20px] font-bold">{tile.count}</p>
          </div>
        ))}
      </div>
      <DataTable
        variant="azure"
        label="Alerts"
        rows={alerts}
        rowKey={(row) => row.id}
        emptyTitle="No alerts"
        emptyBody="Alerts appear here when an alert rule's condition is met. Create an alert rule with + Create."
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => onOpenAlert(row.id)}>{row.rule}</RowLink>, text: (row) => row.rule },
          { header: "Severity", cell: (row) => `Sev${row.severity}` },
          {
            header: "Monitor condition",
            cell: (row) => (row.resolvedAt === null ? <StatusIndicator tone="error">Fired</StatusIndicator> : <StatusIndicator tone="ok">Resolved</StatusIndicator>),
            text: (row) => (row.resolvedAt === null ? "Fired" : "Resolved"),
          },
          { header: "Alert state", cell: () => "New" },
          { header: "Affected resource", cell: () => AI_NAME },
          { header: "Fired time", cell: (row) => formatClock(row.firedAt) },
          { header: "Resolved time", cell: (row) => (row.resolvedAt === null ? "" : formatClock(row.resolvedAt)) },
        ]}
      />
      <p className="mt-3 text-[12.5px] text-[#536780]">
        Rules are evaluated on each {REFRESH_LABEL.replace("Refresh ", "refresh ")}. A fired alert resolves on its own once the condition is no longer met (when Automatically resolve alerts is on).
      </p>
    </div>
  );
}

function AlertDetailDialog({ sim, alert, onClose }: { sim: IncidentState; alert: AlertInstance; onClose: () => void }) {
  const rule = sim.rules.find((item) => item.name === alert.rule);
  return (
    <Modal title={alert.rule} side onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      <dl className="space-y-3">
        <KeyValue label="Severity">{`Sev${alert.severity}`}</KeyValue>
        <KeyValue label="Monitor condition">{alert.resolvedAt === null ? "Fired" : "Resolved"}</KeyValue>
        <KeyValue label="Affected resource">{AI_NAME}</KeyValue>
        <KeyValue label="Fired time">{formatClock(alert.firedAt)}</KeyValue>
        <KeyValue label="Resolved time">{alert.resolvedAt === null ? "Not resolved" : formatClock(alert.resolvedAt)}</KeyValue>
        <KeyValue label="Condition">{rule ? conditionSummary(rule.condition) : "Rule deleted"}</KeyValue>
        <KeyValue label="Value when fired">{String(alert.firedValue)}</KeyValue>
        {alert.resolvedValue !== null && <KeyValue label="Value when resolved">{String(alert.resolvedValue)}</KeyValue>}
        <KeyValue label="Notifications">
          {alert.notified.length === 0 ? "None. The rule has no action group with notifications." : `Email sent to ${alert.notified.join(", ")} (simulated)`}
        </KeyValue>
      </dl>
    </Modal>
  );
}

function AlertRulesPage({ area, sim, go, onDeleteRule }: { area: Area; sim: IncidentState; go: Go; onDeleteRule: (rule: string) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <div>
      <CommandBar>
        <Command label="+ Create" icon={<PlusIcon width={14} height={14} />} onClick={() => go({ name: "create-alert", area })} />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={selected[0] ? () => onDeleteRule(selected[0]) : undefined} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Alert rules"
        rows={sim.rules}
        rowKey={(row) => row.name}
        selectable
        selected={selected}
        onSelect={setSelected}
        emptyTitle="No alert rules"
        columns={[
          { header: "Name", cell: (row) => row.name, text: (row) => row.name },
          { header: "Condition", cell: (row) => conditionSummary(row.condition) },
          { header: "Severity", cell: (row) => `${row.severity}` },
          { header: "Target resource", cell: (row) => row.scope },
          { header: "Signal type", cell: (row) => (row.condition.kind === "log" ? "Log search" : "Metrics") },
          { header: "Status", cell: (row) => (row.enabled ? "Enabled" : "Disabled") },
        ]}
      />
    </div>
  );
}

type RuleTab = "scope" | "condition" | "actions" | "details" | "tags" | "review";
type Signal = "" | MetricId | "log";

function CreateAlertRuleView({
  area,
  sim,
  telemetry,
  go,
  onCreate,
  onCreateActionGroup,
}: {
  area: Area;
  sim: IncidentState;
  telemetry: Telemetry;
  go: Go;
  onCreate: (input: AlertRuleInput) => string | null;
  onCreateActionGroup: (onCreated: (name: string) => void) => void;
}) {
  const [tab, setTab] = useState<RuleTab>("scope");
  const [scope, setScope] = useState(area === "ai" ? AI_NAME : "");
  const [signal, setSignal] = useState<Signal>("");
  const [thresholdType, setThresholdType] = useState<"static" | "dynamic">("static");
  const [aggregation, setAggregation] = useState<Aggregation>("Count");
  const [operator, setOperator] = useState<Operator>("GreaterThan");
  const [threshold, setThreshold] = useState("");
  const [sensitivity, setSensitivity] = useState<Sensitivity>("Medium");
  const [query, setQuery] = useState("");
  const [measure, setMeasure] = useState("");
  const [logAggregation, setLogAggregation] = useState<LogAggregation>("Average");
  const [frequency, setFrequency] = useState(5);
  const [lookback, setLookback] = useState(5);
  const [groups, setGroups] = useState<string[]>([]);
  const [severity, setSeverity] = useState(3);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [resourceGroup, setResourceGroup] = useState(RESOURCE_GROUP);
  const [enabled, setEnabled] = useState(true);
  const [autoResolve, setAutoResolve] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const measures = useMemo(() => (signal === "log" && query.trim() ? measureOptions(query, telemetry) : null), [signal, query, telemetry]);
  const measureList = measures?.ok ? measures.columns : [];
  const chosenMeasure = measureList.includes(measure) ? measure : (measureList[0] ?? "");

  let condition: AlertCondition | null = null;
  if (signal === "log") {
    condition = { kind: "log", query, measure: chosenMeasure, aggregation: logAggregation, operator, threshold: threshold.trim() === "" ? Number.NaN : Number(threshold) };
  } else if (signal) {
    condition = {
      kind: "metric",
      metric: signal,
      thresholdType,
      aggregation,
      operator,
      threshold: thresholdType === "dynamic" ? 0 : threshold.trim() === "" ? Number.NaN : Number(threshold),
      sensitivity,
    };
  }
  const input: AlertRuleInput = { scope, condition, frequency, lookback, actionGroups: groups, severity, name, description, resourceGroup, enabled, autoResolve };
  const errors = validateAlertRule(sim, input);
  const preview = condition && errors.every((item) => !item.startsWith("Condition")) ? evaluateRule({ condition, lookback }, telemetry) : null;

  const chooseSignal = (value: Signal) => {
    setSignal(value);
    if (value && value !== "log") {
      setAggregation(metricInfo(value).aggregations[0]);
    }
  };

  const operatorField = (
    <Field id="rule-operator" label="Operator">
      <Select id="rule-operator" value={operator} onChange={(value) => setOperator(value as Operator)} options={OPERATORS.map((item) => ({ value: item.value, label: item.label }))} />
    </Field>
  );
  const thresholdField = (
    <Field id="rule-threshold" label="Threshold value">
      <TextInput id="rule-threshold" inputMode="decimal" value={threshold} onChange={(event) => setThreshold(event.target.value)} />
    </Field>
  );

  return (
    <AzureCreateWizard
      title="Create an alert rule"
      breadcrumbs={[...areaCrumbs(go, area), { label: "Alerts", onClick: () => go(pageOf(area, "alerts")) }, { label: "Create an alert rule" }]}
      tabs={[
        { id: "scope", label: "Scope", enabled: true },
        { id: "condition", label: "Condition", enabled: true },
        { id: "actions", label: "Actions", enabled: true },
        { id: "details", label: "Details", enabled: true },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={setTab}
      valid={errors.length === 0}
      onCancel={() => go(pageOf(area, "alerts"))}
      onCreate={() => setError(onCreate(input))}
    >
      {tab === "scope" && (
        <FormSection title="Select scope" description="The resource the alert rule monitors.">
          <Field id="rule-scope" label="Resource">
            <Select id="rule-scope" value={scope} onChange={setScope} options={[{ value: "", label: "Select a resource" }, { value: AI_NAME, label: `${AI_NAME} (Application Insights)` }]} />
          </Field>
        </FormSection>
      )}
      {tab === "condition" && (
        <>
          <FormSection title="Condition" description="Choose the signal and the logic that fires the alert.">
            <Field id="rule-signal" label="Signal name">
              <Select
                id="rule-signal"
                value={signal}
                onChange={(value) => chooseSignal(value as Signal)}
                options={[
                  { value: "", label: "Select a signal" },
                  ...METRICS.map((metric) => ({ value: metric.id, label: `${metric.label} (Metric)` })),
                  { value: "log", label: "Custom log search" },
                ]}
              />
            </Field>
            {signal && signal !== "log" && (
              <>
                <RadioCards
                  legend="Threshold"
                  name="threshold-type"
                  value={thresholdType}
                  onChange={setThresholdType}
                  options={[
                    { value: "static", label: "Static", description: "You set a fixed value." },
                    { value: "dynamic", label: "Dynamic", description: "Azure learns the metric's normal pattern and alerts on unusual values." },
                  ]}
                />
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field id="rule-aggregation" label="Aggregation type">
                    <Select
                      id="rule-aggregation"
                      value={aggregation}
                      onChange={(value) => setAggregation(value as Aggregation)}
                      options={metricInfo(signal).aggregations.map((value) => ({ value, label: value }))}
                    />
                  </Field>
                  {operatorField}
                  {thresholdType === "static" ? (
                    thresholdField
                  ) : (
                    <Field id="rule-sensitivity" label="Threshold sensitivity">
                      <Select
                        id="rule-sensitivity"
                        value={sensitivity}
                        onChange={(value) => setSensitivity(value as Sensitivity)}
                        options={["High", "Medium", "Low"].map((value) => ({ value, label: value }))}
                      />
                    </Field>
                  )}
                </div>
              </>
            )}
            {signal === "log" && (
              <>
                <Field id="rule-query" label="Search query" description="The query runs on each evaluation over the lookback period.">
                  <textarea id="rule-query" rows={4} spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} className={textareaClass} />
                </Field>
                {measures && !measures.ok && <Alert kind="error">{measures.error}</Alert>}
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field id="rule-measure" label="Measure">
                    <Select
                      id="rule-measure"
                      value={chosenMeasure}
                      onChange={setMeasure}
                      options={measureList.length ? measureList.map((value) => ({ value, label: value })) : [{ value: "", label: "Run a valid query first" }]}
                    />
                  </Field>
                  <Field id="rule-log-aggregation" label="Aggregation type">
                    <Select
                      id="rule-log-aggregation"
                      value={logAggregation}
                      onChange={(value) => setLogAggregation(value as LogAggregation)}
                      options={["Average", "Maximum", "Minimum", "Total", "Count"].map((value) => ({ value, label: value }))}
                    />
                  </Field>
                  <Field id="rule-granularity" label="Aggregation granularity">
                    <Select id="rule-granularity" value="5" onChange={() => undefined} options={[{ value: "5", label: "5 minutes" }]} disabled />
                  </Field>
                  {operatorField}
                  {thresholdField}
                </div>
              </>
            )}
          </FormSection>
          <FormSection title="When to evaluate">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="rule-frequency" label="Check every">
                <Select id="rule-frequency" value={String(frequency)} onChange={(value) => setFrequency(Number(value))} options={FREQUENCIES.map((value) => ({ value: String(value), label: `${value} minute${value === 1 ? "" : "s"}` }))} />
              </Field>
              <Field id="rule-lookback" label="Lookback period">
                <Select id="rule-lookback" value={String(lookback)} onChange={(value) => setLookback(Number(value))} options={LOOKBACKS.map((value) => ({ value: String(value), label: `${value} minutes` }))} />
              </Field>
            </div>
            {preview && (
              <Alert kind={preview.breached ? "warning" : "info"} title="Preview (simulated)">
                {preview.description} {preview.breached ? "The alert would fire now." : "The alert wouldn't fire now."}
              </Alert>
            )}
          </FormSection>
        </>
      )}
      {tab === "actions" && (
        <FormSection title="Actions" description="Action groups notify people or run automation when the alert fires.">
          {sim.actionGroups.length === 0 && <p className="text-[13px] text-[#536780]">No action groups yet.</p>}
          {sim.actionGroups.map((group) => (
            <Checkbox
              key={group.name}
              label={group.name}
              description={`${group.notifications.length} notification${group.notifications.length === 1 ? "" : "s"}: ${group.notifications.map((item) => item.email).join(", ") || "none"}`}
              checked={groups.includes(group.name)}
              onChange={(on) => setGroups(on ? [...groups, group.name] : groups.filter((item) => item !== group.name))}
            />
          ))}
          <div>
            <Button onClick={() => onCreateActionGroup((created) => setGroups((current) => [...current, created]))}>+ Create action group</Button>
          </div>
        </FormSection>
      )}
      {tab === "details" && (
        <>
          <FormSection title="Project details">
            <Field id="rule-subscription" label="Subscription">
              <Select id="rule-subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
            </Field>
            <Field id="rule-group" label="Resource group">
              <Select id="rule-group" value={resourceGroup} onChange={setResourceGroup} options={RESOURCE_GROUPS.map((value) => ({ value, label: value }))} />
            </Field>
          </FormSection>
          <FormSection title="Alert rule details">
            <Field id="rule-severity" label="Severity">
              <Select id="rule-severity" value={String(severity)} onChange={(value) => setSeverity(Number(value))} options={SEVERITIES.map((item) => ({ value: String(item.value), label: item.label }))} />
            </Field>
            <Field id="rule-name" label="Alert rule name">
              <TextInput id="rule-name" value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            <Field id="rule-description" label="Alert rule description">
              <textarea id="rule-description" rows={2} value={description} onChange={(event) => setDescription(event.target.value)} className={textareaClass} />
            </Field>
            <Checkbox label="Enable upon creation" checked={enabled} onChange={setEnabled} />
            <Checkbox label="Automatically resolve alerts" description="The alert resolves when the condition is no longer met." checked={autoResolve} onChange={setAutoResolve} />
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          {errors.length > 0 && (
            <Alert kind="error" title="Fix these before you create the rule">
              <ul className="list-disc pl-4">
                {errors.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </Alert>
          )}
          {error && <Alert kind="error">{error}</Alert>}
          <Card title="Summary">
            <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
              <KeyValue label="Scope">{scope || "None"}</KeyValue>
              <KeyValue label="Condition">{condition ? conditionSummary(condition) : "None"}</KeyValue>
              <KeyValue label="Evaluation">{`Every ${frequency} minutes, lookback ${lookback} minutes`}</KeyValue>
              <KeyValue label="Action groups">{groups.join(", ") || "None"}</KeyValue>
              <KeyValue label="Severity">{SEVERITIES[severity]?.label ?? ""}</KeyValue>
              <KeyValue label="Alert rule name">{name || "None"}</KeyValue>
              <KeyValue label="Estimated monthly cost">$1.50 per log search rule (simulated)</KeyValue>
            </dl>
          </Card>
        </>
      )}
    </AzureCreateWizard>
  );
}

function ActionGroupDialog({ sim, onClose, onCreate }: { sim: IncidentState; onClose: () => void; onCreate: (input: ActionGroupInput) => string | null }) {
  const [group, setGroup] = useState<string>(RESOURCE_GROUP);
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [type, setType] = useState("");
  const [notificationName, setNotificationName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const input: ActionGroupInput = {
    name,
    displayName,
    resourceGroup: group,
    notifications: type ? [{ name: notificationName, email }] : [],
  };
  return (
    <Modal
      title="Create action group"
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(validateActionGroup(sim, input) ?? onCreate(input))}>
            Create
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] font-semibold">Basics</p>
        <Field id="ag-group" label="Resource group">
          <Select id="ag-group" value={group} onChange={setGroup} options={RESOURCE_GROUPS.map((value) => ({ value, label: value }))} />
        </Field>
        <Field id="ag-region" label="Region">
          <Select id="ag-region" value="global" onChange={() => undefined} options={[{ value: "global", label: "Global" }]} disabled />
        </Field>
        <Field id="ag-name" label="Action group name">
          <TextInput id="ag-name" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field id="ag-display" label="Display name" description="Up to 12 characters. Shown in email and SMS notifications.">
          <TextInput id="ag-display" value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
        </Field>
        <p className="border-t border-[#eef2f7] pt-4 text-[13px] font-semibold">Notifications</p>
        <Field id="ag-type" label="Notification type">
          <Select
            id="ag-type"
            value={type}
            onChange={setType}
            options={[
              { value: "", label: "None" },
              { value: "email", label: "Email/SMS message/Push/Voice" },
              { value: "arm-role", label: "Email Azure Resource Manager Role", disabled: true },
            ]}
          />
        </Field>
        {type && (
          <>
            <Field id="ag-notification-name" label="Name">
              <TextInput id="ag-notification-name" value={notificationName} onChange={(event) => setNotificationName(event.target.value)} />
            </Field>
            <Field id="ag-email" label="Email">
              <TextInput id="ag-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="oncall@example.com" />
            </Field>
            <p className="text-[12px] text-[#536780]">SMS, push and voice aren&apos;t part of this lab. Emails are simulated.</p>
          </>
        )}
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function ActionGroupsPage({ sim, go, onCreate }: { sim: IncidentState; go: Go; onCreate: () => void }) {
  return (
    <div>
      <Breadcrumbs items={[...monitorCrumbs(go), { label: "Alerts", onClick: () => go({ name: "monitor", page: "alerts" }) }, { label: "Action groups" }]} />
      <PageHeading title="Action groups" />
      <CommandBar>
        <Command label="+ Create" icon={<PlusIcon width={14} height={14} />} onClick={onCreate} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Action groups"
        rows={sim.actionGroups}
        rowKey={(row) => row.name}
        emptyTitle="No action groups"
        columns={[
          { header: "Name", cell: (row) => row.name, text: (row) => row.name },
          { header: "Display name", cell: (row) => row.displayName },
          { header: "Resource group", cell: (row) => row.resourceGroup },
          { header: "Notifications", cell: (row) => row.notifications.map((item) => `Email ${item.email}`).join(", ") || "None" },
        ]}
      />
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Metrics and Monitor overview                                           */
/* ---------------------------------------------------------------------- */

function MetricsPage({ telemetry }: { telemetry: Telemetry }) {
  const [metric, setMetric] = useState<MetricId>("requests/failed");
  const [aggregation, setAggregation] = useState<Aggregation>("Count");
  const info = metricInfo(metric);
  const series = metricSeries(telemetry, metric, aggregation, telemetry.clock - 240, telemetry.clock);
  return (
    <div>
      <Card className="mb-4">
        <div className="grid gap-4 px-5 py-4 sm:grid-cols-3">
          <Field id="metrics-scope" label="Scope">
            <Select id="metrics-scope" value={AI_NAME} onChange={() => undefined} options={[{ value: AI_NAME, label: AI_NAME }]} />
          </Field>
          <Field id="metrics-metric" label="Metric">
            <Select
              id="metrics-metric"
              value={metric}
              onChange={(value) => {
                const next = value as MetricId;
                setMetric(next);
                setAggregation(metricInfo(next).aggregations[0]);
              }}
              options={METRICS.map((item) => ({ value: item.id, label: item.label }))}
            />
          </Field>
          <Field id="metrics-aggregation" label="Aggregation">
            <Select id="metrics-aggregation" value={aggregation} onChange={(value) => setAggregation(value as Aggregation)} options={info.aggregations.map((value) => ({ value, label: value }))} />
          </Field>
        </div>
      </Card>
      <SeriesChart title={`${info.label} (${aggregation})`} minutes={series.minutes} points={series.points} unit={info.unit} summary={`${AI_NAME} · last 4 hours · ${BIN_MINUTES}-minute bins`} />
    </div>
  );
}

function MonitorOverview({ sim, go }: { sim: IncidentState; go: Go }) {
  const fired = sim.alerts.filter((alert) => alert.resolvedAt === null).length;
  const tiles: Array<{ label: string; description: string; view: View }> = [
    { label: "Alerts", description: `${fired} fired alert${fired === 1 ? "" : "s"}`, view: { name: "monitor", page: "alerts" } },
    { label: "Metrics", description: "Chart metrics from your resources", view: { name: "monitor", page: "metrics" } },
    { label: "Logs", description: "Query logs with KQL", view: { name: "monitor", page: "logs" } },
    { label: "Workbooks", description: "Interactive reports", view: { name: "monitor", page: "workbooks" } },
    { label: "Applications", description: `${AI_NAME} (Application Insights)`, view: { name: "ai", page: "overview" } },
  ];
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: MONITOR_LABEL }]} />
      <PageHeading title={`${MONITOR_LABEL} | Overview`} description="Collect, analyze and act on telemetry from your cloud resources." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((tile) => (
          <button key={tile.label} type="button" onClick={() => go(tile.view)} className="rounded-xl border border-[#d7e2f2] bg-white px-4 py-4 text-left hover:border-[#2453d4]">
            <span className="block text-[14px] font-bold">{tile.label}</span>
            <span className="text-[12.5px] text-[#536780]">{tile.description}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* App Service                                                            */
/* ---------------------------------------------------------------------- */

const appCrumbs = (go: Go) => [homeCrumb(go), { label: APP_LABEL, onClick: () => go({ name: "app-list" }) }];

function AppHeader({ go, page }: { go: Go; page: string }) {
  return (
    <ResourceHeader
      title={page === "Overview" ? APP_NAME : `${APP_NAME} | ${page}`}
      subtitle="Web App"
      crumbs={page === "Overview" ? appCrumbs(go) : [...appCrumbs(go), { label: APP_NAME, onClick: () => go({ name: "app", page: "overview" }) }]}
      icon={<ServerGlyph width={20} height={20} />}
    />
  );
}

function AppListView({ sim, go }: { sim: IncidentState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: APP_LABEL }]} />
      <PageHeading title={APP_LABEL} description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" />
        <Command label="Manage view" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="App Services"
        filterPlaceholder="Filter for any field..."
        rows={[APP_NAME]}
        rowKey={(row) => row}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "app", page: "overview" })}>{row}</RowLink>, text: (row) => row },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Running</StatusIndicator> },
          { header: "Location", cell: () => REGION_LABEL },
          { header: "Pricing tier", cell: () => "PremiumV3" },
          { header: "App Service plan", cell: () => PLAN_NAME },
          { header: "Build (simulated)", cell: () => sim.production.version },
        ]}
      />
    </div>
  );
}

function AppOverview({ sim, go, onSwap }: { sim: IncidentState; go: Go; onSwap: () => void }) {
  return (
    <div>
      <AppHeader go={go} page="Overview" />
      <CommandBar>
        <Command label="Browse" />
        <Command label="Stop" />
        <Command label="Swap" onClick={onSwap} />
        <Command label="Restart" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Resource group", value: RESOURCE_GROUP },
          { label: "Status", value: "Running" },
          { label: "Location", value: REGION_LABEL },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Default domain", value: `${APP_NAME}.azurewebsites.net` },
          { label: "App Service plan", value: `${PLAN_NAME} (P1v3: 1)` },
          { label: "Operating System", value: "Linux" },
          { label: "Runtime stack", value: ".NET 8" },
          { label: "Application Insights", value: AI_NAME },
          { label: "Deployment slots", value: `1 (${STAGING_NAME})` },
          { label: "Build in production (simulated)", value: sim.production.version },
          { label: "Payment timeout (simulated)", value: `${slotTimeout(sim.production)} ms` },
        ]}
      />
      <Alert kind="info">
        The last deployment swapped {STAGING_NAME} into production at {formatClock(-40)}. See Activity log and Deployment slots.
      </Alert>
    </div>
  );
}

function ActivityLogPage({ sim, go }: { sim: IncidentState; go: Go }) {
  const rows = [...sim.activity].reverse();
  return (
    <div>
      <AppHeader go={go} page="Activity log" />
      <DataTable
        variant="azure"
        label="Activity log"
        rows={rows}
        rowKey={(row) => `${row.atMinute}-${row.operation}-${row.detail}`}
        columns={[
          { header: "Operation name", cell: (row) => row.operation, text: (row) => row.operation },
          { header: "Status", cell: (row) => <StatusIndicator tone={row.status === "Succeeded" ? "ok" : "error"}>{row.status}</StatusIndicator> },
          { header: "Time", cell: (row) => formatClock(row.atMinute) },
          { header: "Event initiated by", cell: (row) => row.initiatedBy },
          { header: "Details", cell: (row) => <span className="whitespace-normal">{row.detail}</span>, className: "min-w-[280px]" },
        ]}
      />
    </div>
  );
}

function SlotsPage({ sim, go, onSwap }: { sim: IncidentState; go: Go; onSwap: () => void }) {
  const rows = [
    { name: APP_NAME, production: true, version: sim.production.version, traffic: 100 },
    { name: STAGING_NAME, production: false, version: sim.staging.version, traffic: 0 },
  ];
  return (
    <div>
      <AppHeader go={go} page="Deployment slots" />
      <CommandBar>
        <Command label="+ Add slot" />
        <Command label="Swap" onClick={onSwap} />
        <Command label="Logs" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <p className="mb-3 max-w-3xl text-[13px] text-[#4b607a]">
        Deployment slots are live apps with their own host names. Swapping exchanges the content and settings of two slots, so you can roll back by swapping again.
      </p>
      <DataTable
        variant="azure"
        label="Deployment slots"
        rows={rows}
        rowKey={(row) => row.name}
        columns={[
          {
            header: "Name",
            cell: (row) => (
              <span className="font-medium">
                {row.name} {row.production && <StatusPill tone="neutral">PRODUCTION</StatusPill>}
              </span>
            ),
            text: (row) => row.name,
          },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Running</StatusIndicator> },
          { header: "App Service plan", cell: () => PLAN_NAME },
          { header: "Build (simulated)", cell: (row) => row.version },
          { header: "Traffic %", cell: (row) => `${row.traffic}` },
        ]}
      />
    </div>
  );
}

function SwapDialog({ sim, onClose, onSwap }: { sim: IncidentState; onClose: () => void; onSwap: (source: string, target: string) => string | null }) {
  const [source, setSource] = useState(STAGING_NAME);
  const [target, setTarget] = useState(APP_NAME);
  const [error, setError] = useState<string | null>(null);
  const slotOptions = [
    { value: STAGING_NAME, label: STAGING_NAME },
    { value: APP_NAME, label: `${APP_NAME} (production)` },
  ];
  const names = [...new Set([...sim.production.settings, ...sim.staging.settings].map((item) => item.name))];
  const changes = names
    .map((name) => ({
      name,
      from: sim.production.settings.find((item) => item.name === name)?.value ?? "(not set)",
      to: sim.staging.settings.find((item) => item.name === name)?.value ?? "(not set)",
    }))
    .filter((item) => item.from !== item.to);
  return (
    <Modal
      title="Swap"
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(onSwap(source, target))}>
            Start Swap
          </Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="swap-source" label="Source">
          <Select id="swap-source" value={source} onChange={setSource} options={slotOptions} />
        </Field>
        <Field id="swap-target" label="Target">
          <Select id="swap-target" value={target} onChange={setTarget} options={slotOptions} />
        </Field>
        <Checkbox label="Perform swap with preview" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
        <Card title="Changes">
          <dl className="space-y-2 border-t border-[#eef2f7] px-5 py-3">
            <KeyValue label="Production after the swap">{`Build ${sim.staging.version} (now in ${STAGING_NAME})`}</KeyValue>
            <KeyValue label={`${STAGING_NAME} after the swap`}>{`Build ${sim.production.version} (now in production)`}</KeyValue>
            <KeyValue label="Configuration changes in production">
              {changes.length === 0 ? "None. Both slots have the same app settings." : changes.map((item) => `${item.name}: ${item.from} → ${item.to}`).join("; ")}
            </KeyValue>
          </dl>
        </Card>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function ConfigurationPage({ sim, go, onSave }: { sim: IncidentState; go: Go; onSave: (settings: AppSetting[]) => string | null }) {
  const [settings, setSettings] = useState<AppSetting[]>(sim.production.settings);
  const [editing, setEditing] = useState<{ index: number | null; name: string; value: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(settings) !== JSON.stringify(sim.production.settings);
  const masked = (setting: AppSetting) => (setting.name === "APPLICATIONINSIGHTS_CONNECTION_STRING" ? `${setting.value.slice(0, 24)}...` : setting.value);
  return (
    <div>
      <AppHeader go={go} page="Configuration" />
      <CommandBar>
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => setSettings(sim.production.settings)} />
        <Command label="Save" onClick={dirty ? () => setConfirm(true) : undefined} title={dirty ? undefined : "No changes to save"} />
        <Command label="Discard" onClick={dirty ? () => setSettings(sim.production.settings) : undefined} title={dirty ? undefined : "No changes to discard"} />
      </CommandBar>
      <Tabs
        label="Configuration"
        active="app"
        onChange={() => undefined}
        tabs={[
          { id: "app", label: "Application settings" },
          { id: "general", label: "General settings", disabled: true },
          { id: "paths", label: "Path mappings", disabled: true },
        ]}
      />
      {dirty && (
        <div className="mb-3">
          <Alert kind="warning">You have unsaved changes. Select Save to apply them. The app restarts when you save.</Alert>
        </div>
      )}
      {error && (
        <div className="mb-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <p className="mb-3 max-w-3xl text-[13px] text-[#4b607a]">
        App settings are passed to the app as environment variables. Changing one restarts the app. A config fix keeps the new build running; a slot swap rolls back the whole build.
      </p>
      <div className="mb-3">
        <Button onClick={() => setEditing({ index: null, name: "", value: "" })}>
          <PlusIcon width={14} height={14} />
          New application setting
        </Button>
      </div>
      <DataTable
        variant="azure"
        label="Application settings"
        rows={settings.map((setting, index) => ({ ...setting, index }))}
        rowKey={(row) => row.name || `row-${row.index}`}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => setEditing({ index: row.index, name: row.name, value: row.value })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Value", cell: (row) => <span className="font-mono text-[12px]">{masked(row)}</span> },
          { header: "Source", cell: () => "App Service" },
          { header: "Deployment slot setting", cell: () => "" },
        ]}
      />
      {editing && (
        <Modal
          title={editing.index === null ? "Add application setting" : "Edit application setting"}
          onClose={() => setEditing(null)}
          footer={
            <>
              {editing.index !== null && (
                <Button
                  variant="danger"
                  onClick={() => {
                    setSettings(settings.filter((_, index) => index !== editing.index));
                    setEditing(null);
                  }}
                >
                  Delete
                </Button>
              )}
              <Button
                variant="primary"
                onClick={() => {
                  const next = { name: editing.name.trim(), value: editing.value };
                  setSettings(editing.index === null ? [...settings, next] : settings.map((item, index) => (index === editing.index ? next : item)));
                  setEditing(null);
                }}
              >
                OK
              </Button>
              <Button onClick={() => setEditing(null)}>Cancel</Button>
            </>
          }
        >
          <div className="space-y-4">
            <Field id="setting-name" label="Name">
              <TextInput id="setting-name" value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
            </Field>
            <Field id="setting-value" label="Value">
              <TextInput id="setting-value" value={editing.value} onChange={(event) => setEditing({ ...editing, value: event.target.value })} />
            </Field>
            <Checkbox label="Deployment slot setting" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
          </div>
        </Modal>
      )}
      {confirm && (
        <Modal
          title="Save changes"
          onClose={() => setConfirm(false)}
          footer={
            <>
              <Button
                variant="primary"
                onClick={() => {
                  setConfirm(false);
                  setError(onSave(settings));
                }}
              >
                Continue
              </Button>
              <Button onClick={() => setConfirm(false)}>Cancel</Button>
            </>
          }
        >
          <p className="text-[13.5px]">Any changes to application settings will restart your app. Are you sure you want to continue?</p>
        </Modal>
      )}
    </div>
  );
}
