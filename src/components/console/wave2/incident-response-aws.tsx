"use client";

/**
 * Lab 11 on AWS: troubleshooting a production incident on the checkout API.
 * One console covers CloudWatch (dashboards, alarms, log groups, Logs
 * Insights and the X-Ray Trace Map and Traces) and Lambda (the function, its
 * versions and the live alias). The side navigation, title and product label
 * follow the service area of the current page, like the real console.
 * All data comes from the seeded simulator; Refresh moves time 10 minutes.
 */

import Alert from "@cloudscape-design/components/alert";
import BarChart from "@cloudscape-design/components/bar-chart";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import LineChart, { type LineChartProps } from "@cloudscape-design/components/line-chart";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import Multiselect from "@cloudscape-design/components/multiselect";
import Pagination from "@cloudscape-design/components/pagination";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator, { type StatusIndicatorProps } from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TextFilter from "@cloudscape-design/components/text-filter";
import Textarea from "@cloudscape-design/components/textarea";
import Tiles from "@cloudscape-design/components/tiles";
import WizardComponent from "@cloudscape-design/components/wizard";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  addWidget,
  ALARM_STATE_LABEL,
  alarmArn,
  COMPARISONS,
  createAlarm,
  createDashboard,
  createInitialIncidentState,
  createTopic,
  DEFAULT_QUERY,
  defaultWidgetTitle,
  deleteAlarm,
  deleteDashboard,
  filterTraces,
  findAlarm,
  findAlias,
  findDashboard,
  findFunction,
  findLogGroup,
  findTrace,
  formatMinute,
  formatMinuteFull,
  formatTimestamp,
  functionArn,
  handlerCode,
  incidentResponseAwsResources,
  incidentResponseAwsTasks,
  INSIGHTS_RANGES,
  invokeTest,
  listTraces,
  LOG_GROUPS,
  logGroupArn,
  logStreams,
  metricCatalog,
  metricKey,
  metricSeries,
  metricUnit,
  MISSING_DATA,
  NAMESPACES,
  observeAlarm,
  openTrace,
  PAYMENTS_HOST,
  PERIODS,
  periodLabel,
  refresh,
  REGION_LABEL,
  removeWidget,
  routingLabel,
  runQuery,
  saveDashboard,
  specLabel,
  specSeries,
  specSummary,
  STATISTICS,
  topicArn,
  TRACE_FILTER_EXAMPLE,
  traceMap,
  traceSegments,
  updateAlias,
  updateGeneralConfig,
  validateAlarmStep,
  WIDGET_TYPES,
  widgetLabel,
  type Alarm,
  type AlarmAction,
  type AlarmInput,
  type AlarmMetricSpec,
  type AlarmQueryMetric,
  type AlarmStateValue,
  type Comparison,
  type Dashboard,
  type Datapoint,
  type FunctionAlias,
  type IncidentState,
  type InsightsResult,
  type LambdaFunction,
  type MapNode,
  type MetricRef,
  type MissingData,
  type Namespace,
  type Segment,
  type SimResult,
  type Statistic,
  type TraceSummary,
  type Widget,
  type WidgetMetric,
  type WidgetType,
} from "@/lib/console/wave2/incident-response-aws-sim";
import { AwsConsoleFrame } from "../aws/aws-frame";
import { ConfirmModal, Crumbs, Details, NOT_IN_LAB } from "../aws/aws-ui";
import type { NavGroup } from "../console-shell";
import { useConsole, useLabState, type Flash } from "../kit";

type FnTab = "code" | "test" | "monitor" | "configuration" | "aliases" | "versions";

type View =
  | { name: "cw-dashboards" }
  | { name: "cw-dashboard"; dashboard: string }
  | { name: "cw-add-widget"; dashboard: string; type: WidgetType }
  | { name: "cw-alarms" }
  | { name: "cw-alarm-create" }
  | { name: "cw-alarm"; alarm: string }
  | { name: "cw-log-groups" }
  | { name: "cw-log-group"; group: string }
  | { name: "cw-insights" }
  | { name: "xr-map" }
  | { name: "xr-traces" }
  | { name: "xr-trace"; id: string }
  | { name: "fn-list" }
  | { name: "fn"; fn: string; tab: FnTab }
  | { name: "fn-edit-general"; fn: string }
  | { name: "fn-alias"; fn: string; alias: string }
  | { name: "fn-alias-edit"; fn: string; alias: string }
  | { name: "fn-version"; fn: string; version: string };

type Dialog =
  | { kind: "create-dashboard" }
  | { kind: "add-widget"; dashboard: string }
  | { kind: "delete-dashboard"; dashboard: string }
  | { kind: "delete-alarm"; alarm: string }
  | null;

interface InsightsState {
  groups: string[];
  query: string;
  range: number;
  result: InsightsResult | null;
  error: string | null;
  ranAt: number | null;
}

interface TracesState {
  input: string;
  filter: string;
  range: number;
}

const info = <Link variant="info">Info</Link>;
const round = (value: number) => Math.round(value * 100) / 100;
const formatValue = (value: number | null, unit = "") => (value === null ? "-" : `${round(value).toLocaleString("en-US")}${unit}`);
const unitSuffix = (ref: MetricRef) => (metricUnit(ref) === "Milliseconds" ? " ms" : "");

const STATE_TYPE: Record<AlarmStateValue, StatusIndicatorProps.Type> = { OK: "success", ALARM: "error", INSUFFICIENT_DATA: "pending" };

function AlarmState({ state }: { state: AlarmStateValue }) {
  return <StatusIndicator type={STATE_TYPE[state]}>{ALARM_STATE_LABEL[state]}</StatusIndicator>;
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

/* ---------------------------------------------------------------------- */
/* Charts                                                                  */
/* ---------------------------------------------------------------------- */

type ChartSeries = { title: string; points: Datapoint[] };

function niceMax(value: number): number {
  if (value <= 1) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const steps = [1, 2, 2.5, 5, 10];
  return (steps.find((step) => step * magnitude >= value * 1.1) ?? 10) * magnitude;
}

/** A CloudWatch metric graph: one line per series over time (UTC), with an optional alarm threshold. */
function TimeChart({ title, series, threshold, unit = "", height = 200 }: { title: string; series: ChartSeries[]; threshold?: number; unit?: string; height?: number }) {
  const values = series.flatMap((entry) => entry.points.map((point) => point.value).filter((value): value is number => value !== null));
  const minutes = series.flatMap((entry) => entry.points.map((point) => point.minute));
  const xMin = minutes.length ? Math.min(...minutes) : 0;
  const xMax = minutes.length ? Math.max(...minutes) : 1;
  const chartSeries: LineChartProps<number>["series"] = [
    ...series.map((entry) => ({
      title: entry.title,
      type: "line" as const,
      data: entry.points.filter((point) => point.value !== null).map((point) => ({ x: point.minute, y: round(point.value!) })),
    })),
    ...(threshold === undefined ? [] : [{ title: `Threshold (${threshold}${unit})`, type: "threshold" as const, y: threshold }]),
  ];
  return (
    <LineChart
      series={chartSeries}
      xDomain={[xMin, Math.max(xMax, xMin + 1)]}
      yDomain={[0, niceMax(Math.max(...values, threshold ?? 0, 1))]}
      xScaleType="linear"
      xTickFormatter={(x) => formatMinute(Math.round(x))}
      yTickFormatter={(y) => `${round(y).toLocaleString("en-US")}${unit}`}
      height={height}
      hideFilter
      ariaLabel={`${title} chart`}
      xTitle="Time (UTC)"
      empty={
        <Box textAlign="center" color="inherit">
          No data available. Try adjusting the dashboard time range.
        </Box>
      }
      i18nStrings={{ legendAriaLabel: "Legend", chartAriaRoleDescription: "line chart", xTickFormatter: (x) => formatMinute(Math.round(x)) }}
    />
  );
}

const DASHBOARD_RANGES = [
  { id: "60", text: "1h" },
  { id: "180", text: "3h" },
  { id: "720", text: "12h" },
];

function WidgetBody({ sim, widget, range }: { sim: IncidentState; widget: Widget; range: number }) {
  const from = Math.max(0, sim.clock - range);
  const series = widget.metrics.map((metric) => ({
    metric,
    title: `${metric.ref.metricName} (${metric.stat})`,
    points: metricSeries(sim, metric.ref, metric.stat, widget.period, from, sim.clock),
  }));
  const latest = (points: Datapoint[]) => [...points].reverse().find((point) => point.value !== null)?.value ?? null;
  if (widget.type === "number") {
    return (
      <KeyValuePairs
        columns={Math.min(3, Math.max(1, series.length)) as 1 | 2 | 3}
        items={series.map((entry) => ({
          label: `${entry.metric.ref.dimensionValue} ${entry.title}`,
          value: (
            <Box fontSize="display-l" fontWeight="bold">
              {formatValue(latest(entry.points), unitSuffix(entry.metric.ref))}
            </Box>
          ),
        }))}
      />
    );
  }
  if (widget.type === "bar") {
    return (
      <BarChart
        series={[{ title: `Latest ${periodLabel(widget.period)}`, type: "bar", data: series.map((entry) => ({ x: entry.title, y: round(latest(entry.points) ?? 0) })) }]}
        xScaleType="categorical"
        height={200}
        hideFilter
        ariaLabel={`${widget.title} chart`}
        i18nStrings={{ legendAriaLabel: "Legend", chartAriaRoleDescription: "bar chart" }}
      />
    );
  }
  const unit = series.every((entry) => metricUnit(entry.metric.ref) === "Milliseconds") ? " ms" : "";
  return <TimeChart title={widget.title} series={series} unit={unit} />;
}

/* ---------------------------------------------------------------------- */
/* Metrics browser (widgets and alarms)                                    */
/* ---------------------------------------------------------------------- */

interface Selection {
  metrics: AlarmQueryMetric[];
  expression: AlarmMetricSpec["expression"];
  returnId: string;
}

const statOptions = STATISTICS.map((stat) => ({ value: stat, label: stat }));

function MetricsBrowser({ selection, onChange, allowMath }: { selection: Selection; onChange: (next: Selection) => void; allowMath: boolean }) {
  const [namespace, setNamespace] = useState<Namespace | null>(selection.metrics[0]?.ref.namespace ?? null);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"browse" | "graphed">("browse");
  const catalog = namespace ? metricCatalog(namespace) : [];
  const rows = catalog.filter((ref) => `${ref.dimensionValue} ${ref.metricName}`.toLowerCase().includes(query.trim().toLowerCase()));
  const selectedKeys = new Set(selection.metrics.map((metric) => metricKey(metric.ref)));

  function setSelected(refs: MetricRef[]) {
    const keys = new Set(refs.map(metricKey));
    // Keep metrics from other namespaces, drop the ones unticked here, add new ones at the end.
    const kept = selection.metrics.filter((metric) => metric.ref.namespace !== namespace || keys.has(metricKey(metric.ref)));
    const added = refs.filter((ref) => !selectedKeys.has(metricKey(ref)));
    const used = new Set(kept.map((metric) => metric.id));
    let counter = 1;
    const nextId = () => {
      while (used.has(`m${counter}`)) counter += 1;
      used.add(`m${counter}`);
      return `m${counter}`;
    };
    const metrics = [...kept, ...added.map((ref) => ({ id: nextId(), ref, stat: "Average" as Statistic }))];
    const ids = new Set([...metrics.map((metric) => metric.id), ...(selection.expression ? [selection.expression.id] : [])]);
    onChange({ ...selection, metrics, returnId: ids.has(selection.returnId) ? selection.returnId : (metrics[0]?.id ?? "") });
  }

  const ids = [...selection.metrics.map((metric) => metric.id), ...(selection.expression ? [selection.expression.id] : [])];

  return (
    <Tabs
      ariaLabel="Metrics"
      activeTabId={tab}
      onChange={({ detail }) => setTab(detail.activeTabId as "browse" | "graphed")}
      tabs={[
        {
          id: "browse",
          label: "Browse",
          content: (
            <SpaceBetween size="m">
              <FormField label="Namespace" description="Metrics are grouped first by namespace, then by dimension.">
                <Select
                  selectedOption={namespace ? { value: namespace, label: namespace } : null}
                  onChange={({ detail }) => setNamespace(detail.selectedOption.value as Namespace)}
                  options={NAMESPACES.map((entry) => ({ value: entry, label: entry, description: entry === "AWS/ApiGateway" ? "By Api Name" : "By Function Name" }))}
                  placeholder="Choose a namespace"
                />
              </FormField>
              {namespace && (
                <Table
                  variant="embedded"
                  items={rows}
                  trackBy={(ref) => metricKey(ref)}
                  selectionType="multi"
                  selectedItems={rows.filter((ref) => selectedKeys.has(metricKey(ref)))}
                  onSelectionChange={({ detail }) => setSelected([...catalog.filter((ref) => selectedKeys.has(metricKey(ref)) && !rows.includes(ref)), ...detail.selectedItems])}
                  ariaLabels={{
                    selectionGroupLabel: "Metric selection",
                    allItemsSelectionLabel: () => "Select all metrics",
                    itemSelectionLabel: (_, ref) => `Select ${ref.dimensionValue} ${ref.metricName}`,
                    tableLabel: "Metrics",
                  }}
                  header={
                    <Header variant="h3" counter={`(${catalog.length})`} description={namespace === "AWS/ApiGateway" ? "By Api Name" : "By Function Name"}>
                      {namespace}
                    </Header>
                  }
                  filter={
                    <TextFilter
                      filteringText={query}
                      onChange={({ detail }) => setQuery(detail.filteringText)}
                      filteringPlaceholder="Search for any metric, dimension or resource id"
                      filteringAriaLabel="Search metrics"
                    />
                  }
                  columnDefinitions={[
                    { id: "dimension", header: namespace === "AWS/ApiGateway" ? "ApiName" : "FunctionName", cell: (ref) => ref.dimensionValue, isRowHeader: true },
                    { id: "metric", header: "Metric name", cell: (ref) => ref.metricName },
                  ]}
                  empty={<EmptyState title="No metrics" body={`No metrics match "${query}".`} />}
                />
              )}
            </SpaceBetween>
          ),
        },
        {
          id: "graphed",
          label: `Graphed metrics (${selection.metrics.length})`,
          content: (
            <SpaceBetween size="m">
              <Table
                variant="embedded"
                items={[...selection.metrics.map((metric) => ({ kind: "metric" as const, id: metric.id, metric })), ...(selection.expression ? [{ kind: "expression" as const, id: selection.expression.id, metric: null }] : [])]}
                trackBy="id"
                ariaLabels={{ tableLabel: "Graphed metrics" }}
                header={
                  <Header
                    variant="h3"
                    actions={
                      allowMath && (
                        <SpaceBetween direction="horizontal" size="xs">
                          {selection.expression ? (
                            <Button onClick={() => onChange({ ...selection, expression: null, returnId: selection.metrics[0]?.id ?? "" })}>Remove math</Button>
                          ) : (
                            <Button iconName="add-plus" onClick={() => onChange({ ...selection, expression: { id: "e1", expression: "", label: "Expression1" }, returnId: "e1" })}>
                              Add math
                            </Button>
                          )}
                        </SpaceBetween>
                      )
                    }
                  >
                    Graphed metrics
                  </Header>
                }
                columnDefinitions={[
                  { id: "id", header: "Id", cell: (row) => row.id, isRowHeader: true },
                  {
                    id: "label",
                    header: "Label",
                    cell: (row) =>
                      row.metric ? (
                        row.metric.ref.metricName
                      ) : (
                        <Input
                          value={selection.expression?.label ?? ""}
                          ariaLabel={`Label for ${row.id}`}
                          onChange={({ detail }) => selection.expression && onChange({ ...selection, expression: { ...selection.expression, label: detail.value } })}
                        />
                      ),
                  },
                  {
                    id: "details",
                    header: "Details",
                    cell: (row) =>
                      row.metric ? (
                        `${row.metric.ref.namespace} • ${row.metric.ref.metricName} • ${row.metric.ref.dimensionName}: ${row.metric.ref.dimensionValue}`
                      ) : (
                        <Input
                          value={selection.expression?.expression ?? ""}
                          ariaLabel={`Expression for ${row.id}`}
                          placeholder="100 * m2 / m1"
                          onChange={({ detail }) => selection.expression && onChange({ ...selection, expression: { ...selection.expression, expression: detail.value } })}
                        />
                      ),
                  },
                  {
                    id: "stat",
                    header: "Statistic",
                    cell: (row) =>
                      row.metric ? (
                        <Select
                          ariaLabel={`Statistic for ${row.id}`}
                          selectedOption={{ value: row.metric.stat, label: row.metric.stat }}
                          options={statOptions}
                          expandToViewport
                          onChange={({ detail }) =>
                            onChange({
                              ...selection,
                              metrics: selection.metrics.map((metric) => (metric.id === row.id ? { ...metric, stat: detail.selectedOption.value as Statistic } : metric)),
                            })
                          }
                        />
                      ) : (
                        "-"
                      ),
                  },
                  {
                    id: "remove",
                    header: "Actions",
                    cell: (row) =>
                      row.metric ? (
                        <Button
                          variant="icon"
                          iconName="remove"
                          ariaLabel={`Remove ${row.id}`}
                          onClick={() => {
                            const metrics = selection.metrics.filter((metric) => metric.id !== row.id);
                            onChange({ ...selection, metrics, returnId: selection.returnId === row.id ? (selection.expression?.id ?? metrics[0]?.id ?? "") : selection.returnId });
                          }}
                        />
                      ) : null,
                  },
                ]}
                empty={<EmptyState title="No metrics graphed" body="Choose metrics in Browse to graph them." />}
              />
              {allowMath && ids.length > 1 && (
                <FormField label="Metric to alarm on" description="An alarm watches one metric or expression. The others only feed the expression.">
                  <RadioGroup value={selection.returnId} onChange={({ detail }) => onChange({ ...selection, returnId: detail.value })} items={ids.map((id) => ({ value: id, label: id }))} />
                </FormField>
              )}
            </SpaceBetween>
          ),
        },
      ]}
    />
  );
}

/* ---------------------------------------------------------------------- */
/* Dashboards                                                              */
/* ---------------------------------------------------------------------- */

function DashboardsView({ sim, onCreate, onOpen }: { sim: IncidentState; onCreate: () => void; onOpen: (name: string) => void }) {
  const [query, setQuery] = useState("");
  const rows = sim.dashboards.filter((dashboard) => dashboard.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "CloudWatch" }, { label: "Dashboards" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="name"
        ariaLabels={{ tableLabel: "Custom dashboards" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.dashboards.length})`}
            info={info}
            actions={
              <Button variant="primary" onClick={onCreate}>
                Create dashboard
              </Button>
            }
          >
            Custom dashboards
          </Header>
        }
        filter={<TextFilter filteringText={query} onChange={({ detail }) => setQuery(detail.filteringText)} filteringPlaceholder="Filter dashboards" filteringAriaLabel="Filter dashboards" />}
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (dashboard) => (
              <Button variant="inline-link" onClick={() => onOpen(dashboard.name)}>
                {dashboard.name}
              </Button>
            ),
          },
          { id: "widgets", header: "Widgets", cell: (dashboard) => dashboard.widgets.length },
          { id: "updated", header: "Last updated (UTC)", cell: (dashboard) => (dashboard.savedMinute === null ? "Not saved yet" : formatMinuteFull(dashboard.savedMinute)) },
          { id: "sharing", header: "Sharing", cell: () => "Not shared" },
        ]}
        empty={<EmptyState title="No dashboards" body="Create a dashboard to see your metrics in one place." />}
      />
    </ContentLayout>
  );
}

function CreateDashboardModal({ onCreate, onClose }: { onCreate: (name: string) => string | null; onClose: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    setError(onCreate(name));
  };
  return (
    <Modal
      visible
      header="Create new dashboard"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => submit()}>
              Create dashboard
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <form onSubmit={submit}>
        <FormField label="Dashboard name" constraintText="Valid characters: letters, numbers, hyphens (-) and underscores (_)." errorText={error}>
          <Input
            value={name}
            onChange={({ detail }) => {
              setName(detail.value);
              setError(null);
            }}
            placeholder="my-dashboard"
            autoComplete={false}
            invalid={Boolean(error)}
          />
        </FormField>
      </form>
    </Modal>
  );
}

function AddWidgetModal({ onNext, onClose }: { onNext: (type: WidgetType) => void; onClose: () => void }) {
  const [type, setType] = useState<WidgetType>("line");
  return (
    <Modal
      visible
      size="large"
      header="Add widget"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => onNext(type)}>
              Next
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="l">
        <FormField label="Data type">
          <Tiles
            ariaLabel="Data type"
            value="metrics"
            columns={3}
            items={[
              { value: "metrics", label: "Metrics", description: "Graph CloudWatch metrics" },
              { value: "logs", label: "Logs", description: NOT_IN_LAB, disabled: true },
              { value: "alarms", label: "Alarms", description: NOT_IN_LAB, disabled: true },
            ]}
          />
        </FormField>
        <FormField label="Widget type">
          <Tiles
            ariaLabel="Widget type"
            value={type}
            onChange={({ detail }) => setType(detail.value as WidgetType)}
            columns={3}
            items={[
              ...WIDGET_TYPES.map((entry) => ({ value: entry.value, label: entry.label, description: entry.description })),
              { value: "pie", label: "Pie", description: NOT_IN_LAB, disabled: true },
              { value: "text", label: "Text", description: NOT_IN_LAB, disabled: true },
            ]}
          />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

function AddWidgetView({
  sim,
  dashboard,
  type,
  onCancel,
  onCreate,
}: {
  sim: IncidentState;
  dashboard: Dashboard;
  type: WidgetType;
  onCancel: () => void;
  onCreate: (input: { type: WidgetType; title: string; period: number; metrics: WidgetMetric[] }) => string | null;
}) {
  const [selection, setSelection] = useState<Selection>({ metrics: [], expression: null, returnId: "" });
  const [title, setTitle] = useState("");
  const [period, setPeriod] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const metrics = selection.metrics.map((metric) => ({ ref: metric.ref, stat: metric.stat }));
  const preview: Widget = { id: "preview", type, title: title || defaultWidgetTitle(metrics), period, metrics };
  const typeLabel = WIDGET_TYPES.find((entry) => entry.value === type)?.label ?? "Line";
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "CloudWatch", onClick: onCancel }, { label: "Dashboards", onClick: onCancel }, { label: dashboard.name, onClick: onCancel }, { label: "Add widget" }]} />}
      header={
        <Header variant="h1" description={`${typeLabel} widget for ${dashboard.name}. Choose metrics in Browse, then set each statistic in Graphed metrics.`}>
          Add metric graph
        </Header>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError(onCreate({ type, title, period, metrics }));
        }}
      >
        <Form actions={<FormButtons onCancel={onCancel} submitLabel="Create widget" />} errorText={error}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Preview</Header>}>
              <SpaceBetween size="m">
                <FormField label="Widget title" description="Leave it empty to use the metric names.">
                  <Input value={title} onChange={({ detail }) => setTitle(detail.value)} placeholder={defaultWidgetTitle(metrics)} />
                </FormField>
                {metrics.length > 0 ? <WidgetBody sim={sim} widget={preview} range={180} /> : <Box color="text-body-secondary">Your CloudWatch graph is empty. Select some metrics to appear here.</Box>}
              </SpaceBetween>
            </Container>
            <Container>
              <SpaceBetween size="m">
                <MetricsBrowser
                  selection={selection}
                  onChange={(next) => {
                    setSelection(next);
                    setError(null);
                  }}
                  allowMath={false}
                />
                <FormField label="Period" description="The length of time for each datapoint.">
                  <Select
                    selectedOption={{ value: String(period), label: periodLabel(period) }}
                    options={PERIODS.map((entry) => ({ value: String(entry.minutes), label: entry.label }))}
                    onChange={({ detail }) => setPeriod(Number(detail.selectedOption.value))}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function DashboardView({
  sim,
  dashboard,
  range,
  onRange,
  onBack,
  onAddWidget,
  onSave,
  onRefresh,
  onRemoveWidget,
  onDelete,
}: {
  sim: IncidentState;
  dashboard: Dashboard;
  range: number;
  onRange: (range: number) => void;
  onBack: () => void;
  onAddWidget: () => void;
  onSave: () => void;
  onRefresh: () => void;
  onRemoveWidget: (id: string) => void;
  onDelete: () => void;
}) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "CloudWatch", onClick: onBack }, { label: "Dashboards", onClick: onBack }, { label: dashboard.name }]} />}
      header={
        <Header
          variant="h1"
          description={`Now: ${formatMinuteFull(sim.clock)}. Refresh moves the simulated clock forward 10 minutes.`}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <SegmentedControl label="Time range" selectedId={String(range)} onChange={({ detail }) => onRange(Number(detail.selectedId))} options={DASHBOARD_RANGES} />
              <Button iconName="refresh" ariaLabel="Refresh" onClick={onRefresh} />
              <ButtonDropdown items={[{ id: "delete", text: "Delete dashboard" }]} onItemClick={({ detail }) => detail.id === "delete" && onDelete()}>
                Actions
              </ButtonDropdown>
              <Button onClick={onAddWidget}>Add widget</Button>
              <Button variant="primary" onClick={onSave} disabled={!dashboard.unsaved}>
                Save
              </Button>
            </SpaceBetween>
          }
        >
          {dashboard.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        {dashboard.unsaved && (
          <Alert type="info" header="Unsaved changes">
            Your changes to {dashboard.name} aren&apos;t saved yet. Choose Save to keep them.
          </Alert>
        )}
        {dashboard.widgets.length === 0 ? (
          <Container>
            <EmptyState title="This dashboard is empty" body="Add a widget to start graphing metrics." action={<Button onClick={onAddWidget}>Add widget</Button>} />
          </Container>
        ) : (
          <Grid gridDefinition={dashboard.widgets.map(() => ({ colspan: { default: 12, m: 6 } }))}>
            {dashboard.widgets.map((widget) => (
              <Container
                key={widget.id}
                header={
                  <Header
                    variant="h2"
                    description={`${widget.metrics.map(widgetLabel).join(", ")} • ${periodLabel(widget.period)}`}
                    actions={
                      <ButtonDropdown
                        variant="icon"
                        ariaLabel={`Widget actions for ${widget.title}`}
                        items={[{ id: "delete", text: "Delete" }]}
                        onItemClick={({ detail }) => detail.id === "delete" && onRemoveWidget(widget.id)}
                      />
                    }
                  >
                    {widget.title}
                  </Header>
                }
              >
                <WidgetBody sim={sim} widget={widget} range={range} />
              </Container>
            ))}
          </Grid>
        )}
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Alarms                                                                  */
/* ---------------------------------------------------------------------- */

function conditionText(alarm: Alarm): string {
  const symbol = COMPARISONS.find((entry) => entry.value === alarm.comparison)?.symbol ?? ">";
  const label = alarm.spec.expression && alarm.spec.expression.id === alarm.spec.returnId ? alarm.spec.returnId : specLabel(alarm.spec);
  return `${label} ${symbol} ${alarm.threshold} for ${alarm.datapoints} datapoints within ${alarm.evaluationPeriods * alarm.spec.period} minutes`;
}

function AlarmsView({ sim, onCreate, onOpen, onRefresh, onDelete }: { sim: IncidentState; onCreate: () => void; onOpen: (name: string) => void; onRefresh: () => void; onDelete: (name: string) => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const rows = sim.alarms.filter((alarm) => alarm.name.toLowerCase().includes(query.trim().toLowerCase()));
  const selectedAlarm = selected ? findAlarm(sim, selected) : undefined;
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "CloudWatch" }, { label: "Alarms" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="name"
        selectionType="single"
        selectedItems={selectedAlarm ? [selectedAlarm] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems[0]?.name ?? null)}
        ariaLabels={{ selectionGroupLabel: "Alarm selection", itemSelectionLabel: (_, alarm) => `Select ${alarm.name}`, tableLabel: "Alarms" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.alarms.length})`}
            info={info}
            description={`Now: ${formatMinuteFull(sim.clock)}. Refresh moves the simulated clock forward 10 minutes and evaluates every alarm.`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={onRefresh} />
                <ButtonDropdown
                  items={[
                    { id: "delete", text: "Delete", disabled: !selectedAlarm },
                    { id: "edit", text: "Edit", disabled: true, disabledReason: NOT_IN_LAB },
                  ]}
                  onItemClick={({ detail }) => detail.id === "delete" && selectedAlarm && onDelete(selectedAlarm.name)}
                >
                  Actions
                </ButtonDropdown>
                <Button variant="primary" onClick={onCreate}>
                  Create alarm
                </Button>
              </SpaceBetween>
            }
          >
            Alarms
          </Header>
        }
        filter={<TextFilter filteringText={query} onChange={({ detail }) => setQuery(detail.filteringText)} filteringPlaceholder="Search" filteringAriaLabel="Filter alarms" />}
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (alarm) => (
              <Button variant="inline-link" onClick={() => onOpen(alarm.name)}>
                {alarm.name}
              </Button>
            ),
          },
          { id: "state", header: "State", cell: (alarm) => <AlarmState state={alarm.state} /> },
          { id: "updated", header: "Last state update (UTC)", cell: (alarm) => formatMinuteFull(alarm.stateMinute) },
          { id: "conditions", header: "Conditions", cell: conditionText },
          { id: "actions", header: "Actions", cell: (alarm) => (alarm.actions.length > 0 ? <StatusIndicator type="success">Actions enabled</StatusIndicator> : <StatusIndicator type="stopped">No actions</StatusIndicator>) },
        ]}
        empty={<EmptyState title="No alarms" body="No alarms to display." />}
      />
    </ContentLayout>
  );
}

function AlarmView({ sim, alarm, onBack, onRefresh, onDelete }: { sim: IncidentState; alarm: Alarm; onBack: () => void; onRefresh: () => void; onDelete: () => void }) {
  const [tab, setTab] = useState("details");
  const from = Math.max(0, sim.clock - 180);
  const points = specSeries(sim, alarm.spec, from, sim.clock);
  const comparison = COMPARISONS.find((entry) => entry.value === alarm.comparison);
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "CloudWatch", onClick: onBack }, { label: "Alarms", onClick: onBack }, { label: alarm.name }]} />}
      header={
        <Header
          variant="h1"
          description={`Now: ${formatMinuteFull(sim.clock)}.`}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh" onClick={onRefresh} />
              <ButtonDropdown
                items={[
                  { id: "delete", text: "Delete" },
                  { id: "edit", text: "Edit", disabled: true, disabledReason: NOT_IN_LAB },
                ]}
                onItemClick={({ detail }) => detail.id === "delete" && onDelete()}
              >
                Actions
              </ButtonDropdown>
            </SpaceBetween>
          }
        >
          {alarm.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2" description={conditionText(alarm)}>Graph</Header>}>
          <SpaceBetween size="s">
            <AlarmState state={alarm.state} />
            <TimeChart title={specLabel(alarm.spec)} series={[{ title: specLabel(alarm.spec), points }]} threshold={alarm.threshold} />
          </SpaceBetween>
        </Container>
        <Tabs
          ariaLabel="Alarm details"
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          tabs={[
            {
              id: "details",
              label: "Details",
              content: (
                <Container header={<Header variant="h2">Details</Header>}>
                  <Details
                    columns={2}
                    items={[
                      { label: "Name", value: alarm.name },
                      { label: "Type", value: "Metric alarm" },
                      { label: "Description", value: alarm.description || "-" },
                      { label: "State", value: <AlarmState state={alarm.state} /> },
                      { label: "State reason", value: alarm.stateReason || "-" },
                      { label: "Last state update", value: formatMinuteFull(alarm.stateMinute) },
                      { label: "Threshold", value: `${specLabel(alarm.spec)} ${comparison?.symbol ?? ">"} ${alarm.threshold} for ${alarm.datapoints} datapoints within ${alarm.evaluationPeriods * alarm.spec.period} minutes` },
                      { label: "Metric", value: specSummary(alarm.spec) },
                      { label: "Period", value: periodLabel(alarm.spec.period) },
                      { label: "Datapoints to alarm", value: `${alarm.datapoints} out of ${alarm.evaluationPeriods}` },
                      { label: "Missing data treatment", value: MISSING_DATA.find((entry) => entry.value === alarm.missingData)?.label ?? alarm.missingData },
                      { label: "ARN", value: alarmArn(alarm.name) },
                    ]}
                  />
                </Container>
              ),
            },
            {
              id: "actions",
              label: "Actions",
              content: (
                <Table
                  items={alarm.actions}
                  ariaLabels={{ tableLabel: "Alarm actions" }}
                  header={<Header variant="h2" counter={`(${alarm.actions.length})`}>Actions</Header>}
                  columnDefinitions={[
                    { id: "type", header: "Type", cell: () => "Notification", isRowHeader: true },
                    { id: "trigger", header: "Alarm state", cell: (action) => ALARM_STATE_LABEL[action.trigger] },
                    { id: "topic", header: "Description", cell: (action) => `When in ${ALARM_STATE_LABEL[action.trigger]}, send message to topic "${action.topic}"` },
                    { id: "arn", header: "Config", cell: (action) => topicArn(action.topic) },
                  ]}
                  empty={<EmptyState title="No actions" body="This alarm doesn't notify anyone." />}
                />
              ),
            },
            {
              id: "history",
              label: "History",
              content: (
                <Table
                  items={[...alarm.history].reverse()}
                  ariaLabels={{ tableLabel: "Alarm history" }}
                  header={<Header variant="h2" counter={`(${alarm.history.length})`}>History</Header>}
                  columnDefinitions={[
                    { id: "date", header: "Date (UTC)", cell: (item) => formatMinuteFull(item.minute), isRowHeader: true },
                    { id: "type", header: "Type", cell: (item) => item.type },
                    { id: "summary", header: "Description", cell: (item) => item.summary },
                  ]}
                />
              ),
            },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

interface AlarmDraft {
  selection: Selection | null;
  period: number;
  stat: Statistic;
  comparison: Comparison;
  threshold: string;
  datapoints: string;
  evaluationPeriods: string;
  missingData: MissingData;
  notify: boolean;
  trigger: AlarmStateValue;
  topicMode: "existing" | "new";
  topic: string;
  newTopic: string;
  emails: string;
  name: string;
  description: string;
}

function draftSpec(draft: AlarmDraft): AlarmMetricSpec | null {
  if (!draft.selection || draft.selection.metrics.length === 0) return null;
  return { metrics: draft.selection.metrics, expression: draft.selection.expression, returnId: draft.selection.returnId, period: draft.period };
}

function draftInput(draft: AlarmDraft): AlarmInput {
  const actions: AlarmAction[] = draft.notify ? [{ trigger: draft.trigger, topic: draft.topicMode === "existing" ? draft.topic : draft.newTopic.trim() }] : [];
  return {
    name: draft.name,
    description: draft.description,
    spec: draftSpec(draft),
    comparison: draft.comparison,
    threshold: draft.threshold,
    datapoints: draft.datapoints,
    evaluationPeriods: draft.evaluationPeriods,
    missingData: draft.missingData,
    actions,
  };
}

function SelectMetricModal({ initial, onSelect, onClose }: { initial: Selection | null; onSelect: (selection: Selection) => void; onClose: () => void }) {
  const [selection, setSelection] = useState<Selection>(initial ?? { metrics: [], expression: null, returnId: "" });
  return (
    <Modal
      visible
      size="max"
      header="Select metric"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" disabled={selection.metrics.length === 0} onClick={() => onSelect(selection)}>
              Select metric
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <MetricsBrowser selection={selection} onChange={setSelection} allowMath />
    </Modal>
  );
}

const WIZARD_STEPS = ["Specify metric and conditions", "Configure actions", "Add name and description", "Preview and create"];

function CreateAlarmView({ sim, onCancel, onTopic, onCreate }: { sim: IncidentState; onCancel: () => void; onTopic: (name: string, emails: string) => string | null; onCreate: (input: AlarmInput) => string | null }) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [topicError, setTopicError] = useState<string | null>(null);
  const [draft, setDraft] = useState<AlarmDraft>({
    selection: null,
    period: 5,
    stat: "Average",
    comparison: "GreaterThanThreshold",
    threshold: "",
    datapoints: "1",
    evaluationPeriods: "1",
    missingData: "missing",
    notify: true,
    trigger: "ALARM",
    topicMode: "existing",
    topic: "",
    newTopic: "Default_CloudWatch_Alarms_Topic",
    emails: "",
    name: "",
    description: "",
  });
  const update = (patch: Partial<AlarmDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setError(null);
  };
  const spec = draftSpec(draft);
  const input = draftInput(draft);
  const label = spec ? (spec.expression && spec.expression.id === spec.returnId ? spec.returnId : specLabel(spec)) : "the metric";
  const single = spec && !(spec.expression && spec.expression.id === spec.returnId) ? spec.metrics.find((metric) => metric.id === spec.returnId) : undefined;

  function navigate(target: number) {
    if (target > step) {
      for (let index = step; index < target; index += 1) {
        const problem = validateAlarmStep(sim, input, index);
        if (problem) {
          setError(problem);
          setStep(index);
          return;
        }
      }
    }
    setError(null);
    setStep(target);
  }

  const topicOptions = sim.topics.map((topic) => ({ value: topic.name, label: topic.name, description: topic.emails.join(", ") }));
  const comparisonText = COMPARISONS.find((entry) => entry.value === draft.comparison);

  const steps: ReactNode[] = [
    <SpaceBetween size="l" key="metric">
      <Container
        header={
          <Header
            variant="h2"
            actions={
              spec && (
                <Button onClick={() => setPicking(true)}>Edit</Button>
              )
            }
          >
            Metric
          </Header>
        }
      >
        {spec ? (
          <SpaceBetween size="m">
            <TimeChart title={specLabel(spec)} series={[{ title: specLabel(spec), points: specSeries(sim, spec, Math.max(0, sim.clock - 180), sim.clock) }]} threshold={draft.threshold.trim() !== "" && !Number.isNaN(Number(draft.threshold)) ? Number(draft.threshold) : undefined} />
            <Details
              columns={2}
              items={[
                spec.expression && spec.expression.id === spec.returnId
                  ? { label: "Math expression", value: `${spec.expression.id} = ${spec.expression.expression || "(empty)"}` }
                  : { label: "Metric name", value: single?.ref.metricName ?? "-" },
                { label: "Metrics", value: spec.metrics.map((metric) => `${metric.id}: ${metric.ref.metricName} (${metric.ref.dimensionValue}, ${metric.stat})`).join("; ") },
              ]}
            />
            {single && (
              <FormField label="Statistic">
                <Select
                  selectedOption={{ value: single.stat, label: single.stat }}
                  options={statOptions}
                  onChange={({ detail }) =>
                    draft.selection &&
                    update({ selection: { ...draft.selection, metrics: draft.selection.metrics.map((metric) => (metric.id === single.id ? { ...metric, stat: detail.selectedOption.value as Statistic } : metric)) } })
                  }
                />
              </FormField>
            )}
            <FormField label="Period" description="The length of time to evaluate the metric or expression to create each individual data point for an alarm.">
              <Select
                selectedOption={{ value: String(draft.period), label: periodLabel(draft.period) }}
                options={PERIODS.map((entry) => ({ value: String(entry.minutes), label: entry.label }))}
                onChange={({ detail }) => update({ period: Number(detail.selectedOption.value) })}
              />
            </FormField>
          </SpaceBetween>
        ) : (
          <SpaceBetween size="s">
            <Box color="text-body-secondary">Choose the metric or the metric math expression the alarm watches.</Box>
            <Button onClick={() => setPicking(true)}>Select metric</Button>
          </SpaceBetween>
        )}
      </Container>
      <Container header={<Header variant="h2">Conditions</Header>}>
        <SpaceBetween size="l">
          <FormField label="Threshold type">
            <Tiles
              ariaLabel="Threshold type"
              value="static"
              columns={2}
              items={[
                { value: "static", label: "Static", description: "Use a value as a threshold" },
                { value: "anomaly", label: "Anomaly detection", description: NOT_IN_LAB, disabled: true },
              ]}
            />
          </FormField>
          <FormField label={`Whenever ${label} is...`} description="Define the alarm condition.">
            <RadioGroup value={draft.comparison} onChange={({ detail }) => update({ comparison: detail.value as Comparison })} items={COMPARISONS.map((entry) => ({ value: entry.value, label: entry.label, description: `${entry.symbol} threshold` }))} />
          </FormField>
          <FormField label="than..." description="Define the threshold value." constraintText="Must be a number">
            <Input value={draft.threshold} onChange={({ detail }) => update({ threshold: detail.value })} inputMode="decimal" placeholder="5" />
          </FormField>
          <ExpandableSection headerText="Additional configuration" variant="footer">
            <SpaceBetween size="l">
              <FormField
                label="Datapoints to alarm"
                description="Define the number of datapoints within the evaluation period that must be breaching to cause the alarm to go to ALARM state."
              >
                <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                  <Input value={draft.datapoints} onChange={({ detail }) => update({ datapoints: detail.value })} ariaLabel="Datapoints to alarm" inputMode="numeric" />
                  <Box>out of</Box>
                  <Input value={draft.evaluationPeriods} onChange={({ detail }) => update({ evaluationPeriods: detail.value })} ariaLabel="Evaluation periods" inputMode="numeric" />
                </SpaceBetween>
              </FormField>
              <FormField label="Missing data treatment" description="How to treat missing data when evaluating the alarm.">
                <Select
                  selectedOption={{ value: draft.missingData, label: MISSING_DATA.find((entry) => entry.value === draft.missingData)?.label ?? "" }}
                  options={MISSING_DATA.map((entry) => ({ value: entry.value, label: entry.label }))}
                  onChange={({ detail }) => update({ missingData: detail.selectedOption.value as MissingData })}
                />
              </FormField>
            </SpaceBetween>
          </ExpandableSection>
        </SpaceBetween>
      </Container>
    </SpaceBetween>,
    <SpaceBetween size="l" key="actions">
      <Container
        header={
          <Header variant="h2" actions={draft.notify && <Button onClick={() => update({ notify: false })}>Remove</Button>}>
            Notification
          </Header>
        }
      >
        {draft.notify ? (
          <SpaceBetween size="l">
            <FormField label="Alarm state trigger" description="Define the alarm state that will trigger this action.">
              <RadioGroup
                value={draft.trigger}
                onChange={({ detail }) => update({ trigger: detail.value as AlarmStateValue })}
                items={[
                  { value: "ALARM", label: "In alarm", description: "The metric or expression is outside of the defined threshold." },
                  { value: "OK", label: "OK", description: "The metric or expression is within the defined threshold." },
                  { value: "INSUFFICIENT_DATA", label: "Insufficient data", description: "The alarm has just started or not enough data is available." },
                ]}
              />
            </FormField>
            <FormField label="Send a notification to the following SNS topic" description="Define the SNS (Simple Notification Service) topic that will receive the notification.">
              <RadioGroup
                value={draft.topicMode}
                onChange={({ detail }) => {
                  update({ topicMode: detail.value as "existing" | "new" });
                  setTopicError(null);
                }}
                items={[
                  { value: "existing", label: "Select an existing SNS topic" },
                  { value: "new", label: "Create new topic" },
                  { value: "arn", label: "Use topic ARN to notify other accounts", disabled: true },
                ]}
              />
            </FormField>
            {draft.topicMode === "existing" ? (
              <FormField label="Send a notification to...">
                <Select
                  selectedOption={topicOptions.find((option) => option.value === draft.topic) ?? null}
                  options={topicOptions}
                  placeholder="Select an SNS topic"
                  onChange={({ detail }) => update({ topic: detail.selectedOption.value ?? "" })}
                />
              </FormField>
            ) : (
              <SpaceBetween size="m">
                <FormField label="Create a new topic..." constraintText="Topic names can contain only letters, numbers, hyphens (-) and underscores (_).">
                  <Input value={draft.newTopic} onChange={({ detail }) => update({ newTopic: detail.value })} />
                </FormField>
                <FormField label="Email endpoints that will receive the notification..." description="Add a comma-separated list of email addresses. Each address will be added as a subscription to the topic above." errorText={topicError}>
                  <Input value={draft.emails} onChange={({ detail }) => update({ emails: detail.value })} placeholder="user1@example.com, user2@example.com" type="email" />
                </FormField>
                <Button
                  onClick={() => {
                    const problem = onTopic(draft.newTopic, draft.emails);
                    setTopicError(problem);
                    if (!problem) {
                      update({ topicMode: "existing", topic: draft.newTopic.trim() });
                    }
                  }}
                >
                  Create topic
                </Button>
              </SpaceBetween>
            )}
            {draft.topicMode === "existing" && draft.topic && findTopicEmails(sim, draft.topic) && (
              <StatusIndicator type="info">Email endpoints: {findTopicEmails(sim, draft.topic)} (subscription confirmation is simulated)</StatusIndicator>
            )}
          </SpaceBetween>
        ) : (
          <SpaceBetween size="s">
            <Box color="text-body-secondary">No notification. Nobody hears about this alarm.</Box>
            <Button onClick={() => update({ notify: true })}>Add notification</Button>
          </SpaceBetween>
        )}
      </Container>
      <Container header={<Header variant="h2">Other actions</Header>}>
        <SpaceBetween direction="horizontal" size="xs">
          <Button disabled disabledReason={NOT_IN_LAB}>
            Add Lambda action
          </Button>
          <Button disabled disabledReason={NOT_IN_LAB}>
            Add Auto Scaling action
          </Button>
          <Button disabled disabledReason={NOT_IN_LAB}>
            Add EC2 action
          </Button>
        </SpaceBetween>
      </Container>
    </SpaceBetween>,
    <Container key="name" header={<Header variant="h2">Name and description</Header>}>
      <SpaceBetween size="l">
        <FormField label="Alarm name">
          <Input value={draft.name} onChange={({ detail }) => update({ name: detail.value })} placeholder="checkout-error-rate" />
        </FormField>
        <FormField label={<>Alarm description <i>- optional</i></>}>
          <Textarea value={draft.description} onChange={({ detail }) => update({ description: detail.value })} rows={3} />
        </FormField>
      </SpaceBetween>
    </Container>,
    <SpaceBetween size="l" key="preview">
      <Container header={<Header variant="h2">Step 1: Specify metric and conditions</Header>}>
        <Details
          columns={2}
          items={[
            { label: "Metric", value: spec ? specSummary(spec) : "-" },
            { label: "Period", value: periodLabel(draft.period) },
            { label: "Conditions", value: `${label} ${comparisonText?.symbol ?? ">"} ${draft.threshold || "-"}` },
            { label: "Datapoints to alarm", value: `${draft.datapoints} out of ${draft.evaluationPeriods}` },
            { label: "Missing data treatment", value: MISSING_DATA.find((entry) => entry.value === draft.missingData)?.label ?? "" },
          ]}
        />
      </Container>
      <Container header={<Header variant="h2">Step 2: Configure actions</Header>}>
        <Box>{input.actions.length > 0 ? input.actions.map((action) => `When in ${ALARM_STATE_LABEL[action.trigger]}, send a notification to "${action.topic}"`).join("; ") : "No actions"}</Box>
      </Container>
      <Container header={<Header variant="h2">Step 3: Add name and description</Header>}>
        <Details columns={2} items={[{ label: "Name", value: draft.name || "-" }, { label: "Description", value: draft.description || "-" }]} />
      </Container>
    </SpaceBetween>,
  ];

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "CloudWatch", onClick: onCancel }, { label: "Alarms", onClick: onCancel }, { label: "Create alarm" }]} />}
    >
      <Wizard
        step={step}
        error={error}
        onNavigate={navigate}
        onCancel={onCancel}
        onSubmit={() => {
          const problem = onCreate(input);
          if (problem) setError(problem);
        }}
        steps={steps}
      />
      {picking && (
        <SelectMetricModal
          initial={draft.selection}
          onClose={() => setPicking(false)}
          onSelect={(selection) => {
            update({ selection });
            setPicking(false);
          }}
        />
      )}
    </ContentLayout>
  );
}

function findTopicEmails(sim: IncidentState, name: string): string {
  return sim.topics.find((topic) => topic.name === name)?.emails.join(", ") ?? "";
}

function Wizard({ step, error, onNavigate, onCancel, onSubmit, steps }: { step: number; error: string | null; onNavigate: (step: number) => void; onCancel: () => void; onSubmit: () => void; steps: ReactNode[] }) {
  return (
    <WizardComponent
      activeStepIndex={step}
      onNavigate={({ detail }) => onNavigate(detail.requestedStepIndex)}
      onCancel={onCancel}
      onSubmit={onSubmit}
      i18nStrings={{
        stepNumberLabel: (number) => `Step ${number}`,
        collapsedStepsLabel: (number, count) => `Step ${number} of ${count}`,
        skipToButtonLabel: (target) => `Skip to ${target.title}`,
        navigationAriaLabel: "Steps",
        cancelButton: "Cancel",
        previousButton: "Previous",
        nextButton: "Next",
        submitButton: "Create alarm",
        optional: "optional",
      }}
      steps={WIZARD_STEPS.map((title, index) => ({
        title,
        content: index === step ? steps[index] : null,
        errorText: index === step ? (error ?? undefined) : undefined,
      }))}
    />
  );
}

/* ---------------------------------------------------------------------- */
/* Logs                                                                    */
/* ---------------------------------------------------------------------- */

const formatBytes = (bytes: number) => (bytes >= 1_000_000_000 ? `${(bytes / 1_000_000_000).toFixed(1)} GB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

function LogGroupsView({ onOpen }: { onOpen: (name: string) => void }) {
  const [query, setQuery] = useState("");
  const rows = LOG_GROUPS.filter((group) => group.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "CloudWatch" }, { label: "Log groups" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="name"
        ariaLabels={{ tableLabel: "Log groups" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${LOG_GROUPS.length})`}
            info={info}
            description="By default, we only load up to 10000 log groups."
            actions={
              <Button variant="primary" disabled disabledReason={NOT_IN_LAB}>
                Create log group
              </Button>
            }
          >
            Log groups
          </Header>
        }
        filter={<TextFilter filteringText={query} onChange={({ detail }) => setQuery(detail.filteringText)} filteringPlaceholder="Filter log groups or try prefix search" filteringAriaLabel="Filter log groups" />}
        columnDefinitions={[
          {
            id: "name",
            header: "Log group",
            isRowHeader: true,
            cell: (group) => (
              <Button variant="inline-link" onClick={() => onOpen(group.name)}>
                {group.name}
              </Button>
            ),
          },
          { id: "class", header: "Log class", cell: () => "Standard" },
          { id: "retention", header: "Retention", cell: (group) => group.retention },
          { id: "bytes", header: "Stored bytes", cell: (group) => formatBytes(group.storedBytes) },
        ]}
      />
    </ContentLayout>
  );
}

function LogGroupView({ sim, name, onBack, onInsights }: { sim: IncidentState; name: string; onBack: () => void; onInsights: () => void }) {
  const group = findLogGroup(name)!;
  const streams = useMemo(() => logStreams(sim, name), [sim, name]);
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "CloudWatch", onClick: onBack }, { label: "Log groups", onClick: onBack }, { label: name }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button disabled disabledReason={NOT_IN_LAB}>
                Search log group
              </Button>
              <Button variant="primary" onClick={onInsights}>
                View in Logs Insights
              </Button>
            </SpaceBetween>
          }
        >
          {name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Log group details</Header>}>
          <Details
            items={[
              { label: "Log class", value: "Standard" },
              { label: "Retention", value: group.retention },
              { label: "Stored bytes", value: formatBytes(group.storedBytes) },
              { label: "ARN", value: logGroupArn(name) },
            ]}
          />
        </Container>
        <Table
          items={streams}
          trackBy="name"
          ariaLabels={{ tableLabel: "Log streams" }}
          header={
            <Header variant="h2" counter={`(${streams.length})`} description="Lambda writes a stream per execution environment. The [n] in a stream name is the function version.">
              Log streams
            </Header>
          }
          columnDefinitions={[
            { id: "name", header: "Log stream", cell: (stream) => stream.name, isRowHeader: true },
            { id: "last", header: "Last event time (UTC)", cell: (stream) => formatMinuteFull(stream.lastEventMinute) },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

const PAGE_SIZE = 50;

function InsightsView({ sim, insights, onChange, onRun }: { sim: IncidentState; insights: InsightsState; onChange: (patch: Partial<InsightsState>) => void; onRun: () => void }) {
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState("logs");
  const result = insights.result;
  const pages = result ? Math.max(1, Math.ceil(result.rows.length / PAGE_SIZE)) : 1;
  const visible = result ? result.rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : [];
  const rows = visible.map((row, index) => ({ index: (page - 1) * PAGE_SIZE + index + 1, row }));
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "CloudWatch" }, { label: "Logs Insights" }]} />}
      header={
        <Header variant="h1" info={info} description="Interactively search and analyze your log data with the Logs Insights query language.">
          Logs Insights
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container>
          <SpaceBetween size="m">
            <SegmentedControl
              label="Time range"
              selectedId={String(insights.range)}
              onChange={({ detail }) => onChange({ range: Number(detail.selectedId) })}
              options={INSIGHTS_RANGES.map((range) => ({ id: String(range.minutes), text: range.label }))}
            />
            <FormField label="Log group selection" description="Select up to 50 log groups to query.">
              <Multiselect
                selectedOptions={insights.groups.map((group) => ({ value: group, label: group }))}
                options={LOG_GROUPS.map((group) => ({ value: group.name, label: group.name }))}
                onChange={({ detail }) => onChange({ groups: detail.selectedOptions.map((option) => option.value ?? "") })}
                placeholder="Select log groups"
                filteringType="auto"
              />
            </FormField>
            <FormField label="Query" description="Commands are separated by |. This lab supports fields, filter, stats, sort and limit." stretch>
              <Textarea value={insights.query} onChange={({ detail }) => onChange({ query: detail.value })} rows={6} spellcheck={false} />
            </FormField>
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="primary"
                onClick={() => {
                  setPage(1);
                  setTab("logs");
                  onRun();
                }}
              >
                Run query
              </Button>
              <Button disabled disabledReason={NOT_IN_LAB}>
                Save
              </Button>
              <Button disabled disabledReason={NOT_IN_LAB}>
                History
              </Button>
            </SpaceBetween>
          </SpaceBetween>
        </Container>
        {insights.error && (
          <Alert type="error" header="Query failed">
            {insights.error.replace(/^Query failed: /, "")}
          </Alert>
        )}
        {result && !insights.error && (
          <Tabs
            ariaLabel="Query results"
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: "logs",
                label: `Logs (${result.rows.length})`,
                content: (
                  <Table
                    items={rows}
                    trackBy="index"
                    wrapLines
                    ariaLabels={{ tableLabel: "Query results" }}
                    header={
                      <Header
                        variant="h2"
                        description={`${result.scanned.toLocaleString("en-US")} records (${formatBytes(result.bytesScanned)}) scanned in the last ${INSIGHTS_RANGES.find((range) => range.minutes === insights.range)?.label ?? ""} up to ${formatMinute(insights.ranAt ?? sim.clock)} UTC.`}
                      >
                        {`Showing ${result.rows.length.toLocaleString("en-US")} of ${result.matched.toLocaleString("en-US")} records matched`}
                      </Header>
                    }
                    columnDefinitions={[
                      { id: "#", header: "#", cell: (entry) => entry.index },
                      ...result.columns.map((column, columnIndex) => ({
                        id: column,
                        header: column,
                        isRowHeader: columnIndex === 0,
                        cell: (entry: { index: number; row: Record<string, string | number | null> }) => {
                          const value = entry.row[column];
                          return value === null || value === undefined ? "-" : typeof value === "number" ? value.toLocaleString("en-US") : value;
                        },
                      })),
                    ]}
                    pagination={
                      <Pagination
                        currentPageIndex={page}
                        pagesCount={pages}
                        onChange={({ detail }) => setPage(detail.currentPageIndex)}
                        ariaLabels={{ nextPageLabel: "Next page", previousPageLabel: "Previous page", pageLabel: (number) => `Page ${number}` }}
                      />
                    }
                    empty={<EmptyState title="No data found" body="No records matched the query in this time range." />}
                  />
                ),
              },
              {
                id: "visualization",
                label: "Visualization",
                disabled: !result.visualization,
                disabledReason: "Visualizations need a stats command grouped by bin(), like stats count(*) by bin(5m).",
                content: result.visualization ? (
                  <Container header={<Header variant="h2">{result.visualization.column}</Header>}>
                    <TimeChart
                      title={result.visualization.column}
                      series={result.visualization.series.map((series) => ({ title: series.title, points: series.points.map((point) => ({ minute: point.minute, value: point.value })) }))}
                      height={260}
                    />
                  </Container>
                ) : null,
              },
            ]}
          />
        )}
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* X-Ray traces                                                            */
/* ---------------------------------------------------------------------- */

const TRACE_RANGES = [
  { id: "5", text: "5m" },
  { id: "15", text: "15m" },
  { id: "30", text: "30m" },
  { id: "60", text: "1h" },
  { id: "180", text: "3h" },
];

const nodeColor = (node: MapNode) => (node.faultPercent >= 5 ? "#d91515" : node.errorPercent >= 5 ? "#e07700" : "#037f0c");

function TraceMapView({ sim, range, onRange, onTraces }: { sim: IncidentState; range: number; onRange: (range: number) => void; onTraces: (filter: string) => void }) {
  const map = useMemo(() => traceMap(sim, range), [sim, range]);
  const [selected, setSelected] = useState<string>("payments");
  const node = map.nodes.find((entry) => entry.id === selected) ?? map.nodes[0];
  const positions = [60, 220, 380, 540];
  const description = map.nodes.map((entry) => `${entry.name}: ${entry.faultPercent}% faults`).join(", ");
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "CloudWatch" }, { label: "X-Ray traces" }, { label: "Trace Map" }]} />}
      header={
        <Header
          variant="h1"
          info={info}
          description="The trace map shows the services in your application and how requests flow between them, from the sampled traces."
          actions={<SegmentedControl label="Time range" selectedId={String(range)} onChange={({ detail }) => onRange(Number(detail.selectedId))} options={TRACE_RANGES} />}
        >
          Trace Map
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2" description={`${map.perMinute} sampled traces per minute. Red rings are faults (5xx), orange rings are errors (4xx).`}>Map</Header>}>
          <svg viewBox="0 0 600 170" role="img" aria-label={`Trace map. ${description}`} style={{ width: "100%", maxWidth: 760, display: "block" }}>
            {map.nodes.slice(1).map((entry, index) => {
              const x1 = positions[index] + 32;
              const x2 = positions[index + 1] - 32;
              const bad = entry.id === "payments" && entry.faultPercent >= 5;
              return (
                <g key={entry.id}>
                  <line x1={x1} y1={70} x2={x2} y2={70} stroke={bad ? "#d91515" : "#687078"} strokeWidth={bad ? 2.5 : 1.5} />
                  <text x={(x1 + x2) / 2} y={60} textAnchor="middle" fontSize={11} fill="#414d5c">
                    {`${entry.avgLatencyMs} ms`}
                  </text>
                </g>
              );
            })}
            {map.nodes.map((entry, index) => (
              <g key={entry.id}>
                <circle cx={positions[index]} cy={70} r={30} fill="#ffffff" stroke={nodeColor(entry)} strokeWidth={entry.id === selected ? 6 : 4} />
                <text x={positions[index]} y={74} textAnchor="middle" fontSize={11} fontWeight={600} fill="#16191f">
                  {entry.faultPercent > 0 ? `${entry.faultPercent}%` : "OK"}
                </text>
                <text x={positions[index]} y={122} textAnchor="middle" fontSize={11.5} fontWeight={600} fill="#16191f">
                  {entry.name}
                </text>
                <text x={positions[index]} y={138} textAnchor="middle" fontSize={10.5} fill="#5f6b7a">
                  {entry.type === "remote" ? "Remote" : entry.type === "client" ? "Client" : entry.type.replace("AWS::", "")}
                </text>
              </g>
            ))}
          </svg>
        </Container>
        <Table
          items={map.nodes}
          trackBy="id"
          ariaLabels={{ tableLabel: "Nodes" }}
          header={<Header variant="h2" counter={`(${map.nodes.length})`}>Nodes</Header>}
          columnDefinitions={[
            {
              id: "name",
              header: "Node",
              isRowHeader: true,
              cell: (entry) => (
                <Button variant="inline-link" onClick={() => setSelected(entry.id)}>
                  {entry.name}
                </Button>
              ),
            },
            { id: "type", header: "Type", cell: (entry) => (entry.type === "remote" ? "Remote" : entry.type) },
            { id: "latency", header: "Average latency", cell: (entry) => `${entry.avgLatencyMs} ms` },
            { id: "requests", header: "Requests (sampled)", cell: (entry) => entry.requests },
            {
              id: "faults",
              header: "Faults (5xx)",
              cell: (entry) => <StatusIndicator type={entry.faultPercent >= 5 ? "error" : "success"}>{`${entry.faultPercent}%`}</StatusIndicator>,
            },
            { id: "errors", header: "Errors (4xx)", cell: (entry) => `${entry.errorPercent}%` },
          ]}
        />
        <Container
          header={
            <Header
              variant="h2"
              actions={<Button onClick={() => onTraces(node.id === "payments" ? `service("${PAYMENTS_HOST}") { fault }` : "fault")}>View traces</Button>}
            >
              {`Node details: ${node.name}`}
            </Header>
          }
        >
          <Details
            columns={4}
            items={[
              { label: "Type", value: node.type === "remote" ? "Remote service (not instrumented)" : node.type },
              { label: "Average latency", value: `${node.avgLatencyMs} ms` },
              { label: "Faults (5xx)", value: `${node.faultPercent}%` },
              { label: "Errors (4xx)", value: `${node.errorPercent}%` },
            ]}
          />
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

const traceStatus = (trace: TraceSummary) =>
  trace.fault ? <StatusIndicator type="error">Fault (5xx)</StatusIndicator> : trace.error ? <StatusIndicator type="warning">Error (4xx)</StatusIndicator> : <StatusIndicator type="success">OK</StatusIndicator>;

function TracesView({ sim, traces, onChange, onRun, onOpen }: { sim: IncidentState; traces: TracesState; onChange: (patch: Partial<TracesState>) => void; onRun: () => void; onOpen: (id: string) => void }) {
  const [page, setPage] = useState(1);
  const [sorting, setSorting] = useState<{ field: "timestamp" | "response"; descending: boolean }>({ field: "timestamp", descending: true });
  const all = useMemo(() => listTraces(sim, traces.range), [sim, traces.range]);
  const filtered = filterTraces(all, traces.filter);
  const items = filtered.ok
    ? [...filtered.traces].sort((a, b) => {
        const order = sorting.field === "response" ? a.responseTimeMs - b.responseTimeMs : a.timestampMs - b.timestampMs;
        return sorting.descending ? -order : order;
      })
    : [];
  const pages = Math.max(1, Math.ceil(items.length / 25));
  const columns = [
    {
      id: "id",
      header: "ID",
      isRowHeader: true,
      cell: (trace: TraceSummary) => (
        <Button variant="inline-link" onClick={() => onOpen(trace.id)}>
          {trace.id}
        </Button>
      ),
    },
    { id: "status", header: "Trace status", cell: traceStatus },
    { id: "timestamp", header: "Timestamp (UTC)", sortingField: "timestamp", cell: (trace: TraceSummary) => formatTimestamp(trace.timestampMs) },
    { id: "code", header: "Response code", cell: (trace: TraceSummary) => trace.status },
    { id: "response", header: "Response time", sortingField: "response", cell: (trace: TraceSummary) => `${(trace.responseTimeMs / 1000).toFixed(3)}s` },
    { id: "method", header: "HTTP method", cell: (trace: TraceSummary) => trace.method },
    { id: "url", header: "URL address", cell: (trace: TraceSummary) => trace.url },
    { id: "ip", header: "Client IP", cell: (trace: TraceSummary) => trace.clientIp },
  ];
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "CloudWatch" }, { label: "X-Ray traces" }, { label: "Traces" }]} />}
      header={
        <Header variant="h1" info={info} description="Find traces with a filter expression, then open one to see its segments timeline.">
          Traces
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Query traces</Header>}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              onRun();
            }}
          >
            <SpaceBetween size="m">
              <SegmentedControl label="Time range" selectedId={String(traces.range)} onChange={({ detail }) => onChange({ range: Number(detail.selectedId) })} options={TRACE_RANGES} />
              <FormField label="Filter expression" description={`Examples: ${TRACE_FILTER_EXAMPLE}. Combine them with AND and OR.`} stretch errorText={filtered.ok ? null : filtered.error}>
                <Input value={traces.input} onChange={({ detail }) => onChange({ input: detail.value })} placeholder="responsetime > 1 AND fault" spellcheck={false} />
              </FormField>
              <Button variant="primary">Run query</Button>
            </SpaceBetween>
          </form>
        </Container>
        <Table
          items={items.slice((page - 1) * 25, page * 25)}
          trackBy="id"
          ariaLabels={{ tableLabel: "Trace list" }}
          sortingColumn={columns.find((column) => column.sortingField === sorting.field)}
          sortingDescending={sorting.descending}
          onSortingChange={({ detail }) => setSorting({ field: (detail.sortingColumn.sortingField as "timestamp" | "response") ?? "timestamp", descending: detail.isDescending ?? false })}
          header={
            <Header variant="h2" counter={`(${items.length})`} description={traces.filter ? `Filtered by: ${traces.filter}` : "All sampled traces in the time range."}>
              Trace list
            </Header>
          }
          columnDefinitions={columns}
          pagination={
            <Pagination
              currentPageIndex={page}
              pagesCount={pages}
              onChange={({ detail }) => setPage(detail.currentPageIndex)}
              ariaLabels={{ nextPageLabel: "Next page", previousPageLabel: "Previous page", pageLabel: (number) => `Page ${number}` }}
            />
          }
          empty={<EmptyState title="No traces" body="No traces match the filter in this time range." />}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

const segmentStatus = (segment: Segment) =>
  segment.status === "Fault" ? <StatusIndicator type="error">Fault</StatusIndicator> : segment.status === "Error" ? <StatusIndicator type="warning">Error</StatusIndicator> : <StatusIndicator type="success">OK</StatusIndicator>;

function TimelineBar({ segment, total }: { segment: Segment; total: number }) {
  const color = segment.status === "Fault" ? "#d91515" : segment.status === "Error" ? "#e07700" : "#0972d3";
  return (
    <div style={{ position: "relative", width: 220, height: 12, background: "#f2f3f3", borderRadius: 2 }} aria-hidden="true">
      <div style={{ position: "absolute", left: `${(segment.startMs / total) * 100}%`, width: `${Math.max(1, (segment.durationMs / total) * 100)}%`, top: 0, bottom: 0, background: color, borderRadius: 2 }} />
    </div>
  );
}

function TraceView({ trace, onBack, onMap }: { trace: TraceSummary; onBack: () => void; onMap: () => void }) {
  const segments = traceSegments(trace);
  const firstFault = segments.find((segment) => segment.depth === 4 && segment.status === "Fault") ?? segments.find((segment) => segment.origin === "AWS::Lambda::Function")!;
  const [selectedId, setSelectedId] = useState(firstFault.id);
  const selected = segments.find((segment) => segment.id === selectedId) ?? firstFault;
  const total = segments[0].durationMs;
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "CloudWatch", onClick: onBack }, { label: "Traces", onClick: onBack }, { label: trace.id }]} />}
      header={
        <Header variant="h1" actions={<Button onClick={onMap}>Trace Map</Button>}>
          {`Trace ${trace.id}`}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Overview</Header>}>
          <Details
            columns={4}
            items={[
              { label: "Timestamp", value: formatTimestamp(trace.timestampMs) },
              { label: "Duration", value: `${(trace.responseTimeMs / 1000).toFixed(3)}s` },
              { label: "Response code", value: trace.status },
              { label: "Trace status", value: traceStatus(trace) },
              { label: "HTTP method", value: trace.method },
              { label: "URL", value: trace.url },
              { label: "Client IP", value: trace.clientIp },
              { label: "Annotations", value: `version = ${trace.version}, alias = live` },
            ]}
          />
        </Container>
        <Table
          items={segments}
          trackBy="id"
          ariaLabels={{ tableLabel: "Segments timeline" }}
          header={<Header variant="h2" description="Choose a segment to see its details.">Segments Timeline</Header>}
          columnDefinitions={[
            {
              id: "name",
              header: "Name",
              isRowHeader: true,
              cell: (segment) => (
                <div style={{ paddingLeft: segment.depth * 16 }}>
                  <Button variant="inline-link" onClick={() => setSelectedId(segment.id)}>
                    {segment.name}
                  </Button>
                </div>
              ),
            },
            { id: "origin", header: "Hosted in", cell: (segment) => segment.origin },
            { id: "status", header: "Segment status", cell: segmentStatus },
            { id: "code", header: "Response code", cell: (segment) => segment.responseCode ?? "-" },
            { id: "duration", header: "Duration", cell: (segment) => `${segment.durationMs} ms` },
            { id: "timeline", header: "Timeline", cell: (segment) => <TimelineBar segment={segment} total={total} /> },
          ]}
        />
        <Container header={<Header variant="h2">{`Segment details: ${selected.name}${selected.annotations.attempt ? ` (attempt ${selected.annotations.attempt})` : ""}`}</Header>}>
          <SpaceBetween size="m">
            <Details
              columns={3}
              items={[
                { label: "Hosted in", value: selected.origin },
                { label: "Start time", value: `${selected.startMs} ms` },
                { label: "Duration", value: `${selected.durationMs} ms` },
                { label: "Status", value: segmentStatus(selected) },
                { label: "Response code", value: selected.responseCode ?? "-" },
                { label: "URL", value: selected.url ?? "-" },
                { label: "Annotations", value: Object.keys(selected.annotations).length > 0 ? Object.entries(selected.annotations).map(([key, value]) => `${key} = ${value}`).join(", ") : "-" },
              ]}
            />
            {selected.exception && (
              <Alert type="error" header="Exception">
                {selected.exception}
              </Alert>
            )}
          </SpaceBetween>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Lambda                                                                  */
/* ---------------------------------------------------------------------- */

const routingCell = (alias: FunctionAlias) =>
  alias.routing.additionalVersion && alias.routing.additionalWeight > 0
    ? `${alias.routing.version}: ${100 - alias.routing.additionalWeight}%, ${alias.routing.additionalVersion}: ${alias.routing.additionalWeight}%`
    : alias.routing.version;

function FunctionsView({ sim, onOpen }: { sim: IncidentState; onOpen: (name: string) => void }) {
  const [query, setQuery] = useState("");
  const rows = sim.functions.filter((fn) => fn.name.includes(query.trim().toLowerCase()));
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Lambda" }, { label: "Functions" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="name"
        ariaLabels={{ tableLabel: "Functions" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.functions.length})`}
            info={info}
            actions={
              <Button variant="primary" disabled disabledReason={NOT_IN_LAB}>
                Create function
              </Button>
            }
          >
            Functions
          </Header>
        }
        filter={<TextFilter filteringText={query} onChange={({ detail }) => setQuery(detail.filteringText)} filteringPlaceholder="Filter by attributes or search by keyword" filteringAriaLabel="Filter functions" />}
        columnDefinitions={[
          {
            id: "name",
            header: "Function name",
            isRowHeader: true,
            cell: (fn) => (
              <Button variant="inline-link" onClick={() => onOpen(fn.name)}>
                {fn.name}
              </Button>
            ),
          },
          { id: "description", header: "Description", cell: (fn) => fn.description },
          { id: "package", header: "Package type", cell: () => "Zip" },
          { id: "runtime", header: "Runtime", cell: (fn) => fn.runtime },
          { id: "modified", header: "Last modified (UTC)", cell: (fn) => formatMinuteFull(fn.lastModifiedMinute) },
        ]}
      />
    </ContentLayout>
  );
}

const DEFAULT_EVENT = '{\n  "body": "{\\"orderId\\": \\"o-1001\\", \\"amount\\": 49.99}"\n}';

function FunctionView({
  sim,
  fn,
  tab,
  onTab,
  onBack,
  onEditGeneral,
  onAlias,
  onEditAlias,
  onVersion,
  onLogs,
  onTest,
}: {
  sim: IncidentState;
  fn: LambdaFunction;
  tab: FnTab;
  onTab: (tab: FnTab) => void;
  onBack: () => void;
  onEditGeneral: () => void;
  onAlias: (alias: string) => void;
  onEditAlias: (alias: string) => void;
  onVersion: (version: string) => void;
  onLogs: () => void;
  onTest: (event: string) => string | null;
}) {
  const [event, setEvent] = useState(DEFAULT_EVENT);
  const [testError, setTestError] = useState<string | null>(null);
  const [selectedAlias, setSelectedAlias] = useState<string | null>(null);
  const live = findAlias(fn, "live");
  const from = Math.max(0, sim.clock - 180);
  const lambdaMetric = (metricName: string): MetricRef => ({ namespace: "AWS/Lambda", metricName, dimensionName: "FunctionName", dimensionValue: fn.name });
  const aliasRow = selectedAlias ? fn.aliases.find((alias) => alias.name === selectedAlias) : undefined;
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Lambda", onClick: onBack }, { label: "Functions", onClick: onBack }, { label: fn.name }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button disabled disabledReason={NOT_IN_LAB}>
                Throttle
              </Button>
              <ButtonDropdown
                items={[
                  { id: "publish", text: "Publish new version", disabled: true, disabledReason: NOT_IN_LAB },
                  { id: "alias", text: "Create alias", disabled: true, disabledReason: NOT_IN_LAB },
                  { id: "delete", text: "Delete function", disabled: true, disabledReason: NOT_IN_LAB },
                ]}
              >
                Actions
              </ButtonDropdown>
            </SpaceBetween>
          }
        >
          {fn.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Function overview</Header>}>
          <Details
            items={[
              { label: "Description", value: fn.description },
              { label: "Last modified", value: formatMinuteFull(fn.lastModifiedMinute) },
              { label: "Function ARN", value: functionArn(fn.name) },
              { label: "Triggers", value: fn.name === "checkout-api" ? "API Gateway: checkout-api (prod), through the live alias" : "API Gateway: catalog-api (prod)" },
              { label: "Aliases", value: live ? `live → ${routingLabel(live.routing)}` : "-" },
              { label: "Function URL", value: "-" },
            ]}
          />
        </Container>
        <Tabs
          ariaLabel="Function details"
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as FnTab)}
          tabs={[
            {
              id: "code",
              label: "Code",
              content: (
                <Container
                  header={
                    <Header
                      variant="h2"
                      description="You're viewing $LATEST, the unpublished code. Each published version keeps the code it was published with."
                      actions={
                        <Button disabled disabledReason="Code changes aren't part of this lab. Roll back with the live alias instead.">
                          Deploy
                        </Button>
                      }
                    >
                      Code source
                    </Header>
                  }
                >
                  <FormField label="index.mjs" stretch>
                    <Textarea value={handlerCode(fn.latestPaymentTimeoutMs)} readOnly rows={22} spellcheck={false} onChange={() => undefined} />
                  </FormField>
                </Container>
              ),
            },
            {
              id: "test",
              label: "Test",
              content: (
                <Container
                  header={
                    <Header variant="h2" description="Invokes $LATEST once with the event below (simulated)." actions={<Button onClick={() => setTestError(onTest(event))}>Test</Button>}>
                      Test event
                    </Header>
                  }
                >
                  <SpaceBetween size="m">
                    <FormField label="Event JSON" errorText={testError} stretch>
                      <Textarea value={event} onChange={({ detail }) => setEvent(detail.value)} rows={5} spellcheck={false} />
                    </FormField>
                    {sim.lastTest && (
                      <Alert type={sim.lastTest.status === "Succeeded" ? "success" : "error"} header={`Executing function: ${sim.lastTest.status === "Succeeded" ? "succeeded" : "failed"}`}>
                        <SpaceBetween size="s">
                          <Box>{`Duration ${sim.lastTest.durationMs} ms • Request ID ${sim.lastTest.requestId}`}</Box>
                          <ExpandableSection headerText="Details">
                            <SpaceBetween size="s">
                              <FormField label="Response" stretch>
                                <Textarea value={sim.lastTest.response} readOnly rows={6} onChange={() => undefined} />
                              </FormField>
                              <FormField label="Log output" stretch>
                                <Textarea value={sim.lastTest.logs} readOnly rows={5} onChange={() => undefined} />
                              </FormField>
                            </SpaceBetween>
                          </ExpandableSection>
                        </SpaceBetween>
                      </Alert>
                    )}
                  </SpaceBetween>
                </Container>
              ),
            },
            {
              id: "monitor",
              label: "Monitor",
              content: (
                <Container
                  header={
                    <Header variant="h2" description="CloudWatch metrics for all versions and aliases, last 3 hours." actions={<Button onClick={onLogs}>View CloudWatch logs</Button>}>
                      Metrics
                    </Header>
                  }
                >
                  <Grid gridDefinition={[{ colspan: { default: 12, m: 4 } }, { colspan: { default: 12, m: 4 } }, { colspan: { default: 12, m: 4 } }]}>
                    <SpaceBetween size="xs">
                      <Box variant="h3">Invocations</Box>
                      <TimeChart title="Invocations" series={[{ title: "Invocations (Sum)", points: metricSeries(sim, lambdaMetric("Invocations"), "Sum", 5, from, sim.clock) }]} height={160} />
                    </SpaceBetween>
                    <SpaceBetween size="xs">
                      <Box variant="h3">Duration</Box>
                      <TimeChart
                        title="Duration"
                        unit=" ms"
                        series={[
                          { title: "Average", points: metricSeries(sim, lambdaMetric("Duration"), "Average", 5, from, sim.clock) },
                          { title: "p99", points: metricSeries(sim, lambdaMetric("Duration"), "p99", 5, from, sim.clock) },
                        ]}
                        height={160}
                      />
                    </SpaceBetween>
                    <SpaceBetween size="xs">
                      <Box variant="h3">Errors</Box>
                      <TimeChart title="Errors" series={[{ title: "Errors (Sum)", points: metricSeries(sim, lambdaMetric("Errors"), "Sum", 5, from, sim.clock) }]} height={160} />
                    </SpaceBetween>
                  </Grid>
                </Container>
              ),
            },
            {
              id: "configuration",
              label: "Configuration",
              content: (
                <SpaceBetween size="l">
                  {sim.latestConfigEdited && fn.name === "checkout-api" && live?.routing.version === "8" && (
                    <Alert type="warning" header="These settings apply to $LATEST">
                      The live alias still serves version 8. Published versions are immutable, so version 8 keeps its code, including the 300 ms payment client timeout. To roll back, edit the live alias.
                    </Alert>
                  )}
                  <Container header={<Header variant="h2" actions={<Button onClick={onEditGeneral}>Edit</Button>}>General configuration</Header>}>
                    <Details
                      items={[
                        { label: "Description", value: fn.description || "-" },
                        { label: "Memory", value: `${fn.memoryMb} MB` },
                        { label: "Ephemeral storage", value: "512 MB" },
                        { label: "Timeout", value: `${Math.floor(fn.timeoutSec / 60)} min ${fn.timeoutSec % 60} sec` },
                        { label: "SnapStart", value: "None" },
                        { label: "Handler", value: fn.handler },
                      ]}
                    />
                  </Container>
                </SpaceBetween>
              ),
            },
            {
              id: "aliases",
              label: "Aliases",
              content: (
                <Table
                  items={fn.aliases}
                  trackBy="name"
                  selectionType="single"
                  selectedItems={aliasRow ? [aliasRow] : []}
                  onSelectionChange={({ detail }) => setSelectedAlias(detail.selectedItems[0]?.name ?? null)}
                  ariaLabels={{ selectionGroupLabel: "Alias selection", itemSelectionLabel: (_, alias) => `Select ${alias.name}`, tableLabel: "Aliases" }}
                  header={
                    <Header
                      variant="h2"
                      counter={`(${fn.aliases.length})`}
                      actions={
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button disabled disabledReason={NOT_IN_LAB}>
                            Delete
                          </Button>
                          <Button disabled={!aliasRow} onClick={() => aliasRow && onEditAlias(aliasRow.name)}>
                            Edit
                          </Button>
                          <Button disabled disabledReason={NOT_IN_LAB}>
                            Create alias
                          </Button>
                        </SpaceBetween>
                      }
                    >
                      Aliases
                    </Header>
                  }
                  columnDefinitions={[
                    {
                      id: "name",
                      header: "Name",
                      isRowHeader: true,
                      cell: (alias) => (
                        <Button variant="inline-link" onClick={() => onAlias(alias.name)}>
                          {alias.name}
                        </Button>
                      ),
                    },
                    { id: "versions", header: "Versions", cell: routingCell },
                    { id: "description", header: "Description", cell: (alias) => alias.description || "-" },
                    { id: "arn", header: "ARN", cell: (alias) => functionArn(fn.name, alias.name) },
                  ]}
                />
              ),
            },
            {
              id: "versions",
              label: "Versions",
              content: (
                <Table
                  items={[...fn.versions].reverse()}
                  trackBy="version"
                  ariaLabels={{ tableLabel: "Versions" }}
                  header={
                    <Header
                      variant="h2"
                      counter={`(${fn.versions.length})`}
                      description="A published version is a snapshot of the code and configuration. You can't change it."
                      actions={
                        <Button disabled disabledReason={NOT_IN_LAB}>
                          Publish new version
                        </Button>
                      }
                    >
                      Versions
                    </Header>
                  }
                  columnDefinitions={[
                    {
                      id: "version",
                      header: "Version",
                      isRowHeader: true,
                      cell: (version) => (
                        <Button variant="inline-link" ariaLabel={`Version ${version.version}`} onClick={() => onVersion(version.version)}>
                          {version.version}
                        </Button>
                      ),
                    },
                    { id: "aliases", header: "Aliases", cell: (version) => fn.aliases.filter((alias) => alias.routing.version === version.version || alias.routing.additionalVersion === version.version).map((alias) => alias.name).join(", ") || "-" },
                    { id: "description", header: "Description", cell: (version) => version.description },
                    { id: "modified", header: "Last modified (UTC)", cell: (version) => formatMinuteFull(version.publishedMinute) },
                  ]}
                />
              ),
            },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function EditGeneralView({ fn, onBack, onCancel, onSave }: { fn: LambdaFunction; onBack: () => void; onCancel: () => void; onSave: (input: { description: string; memoryMb: string; timeoutSec: string }) => string | null }) {
  const [description, setDescription] = useState(fn.description);
  const [memory, setMemory] = useState(String(fn.memoryMb));
  const [minutes, setMinutes] = useState(String(Math.floor(fn.timeoutSec / 60)));
  const [seconds, setSeconds] = useState(String(fn.timeoutSec % 60));
  const [error, setError] = useState<string | null>(null);
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Lambda", onClick: onBack }, { label: "Functions", onClick: onBack }, { label: fn.name, onClick: onCancel }, { label: "Edit basic settings" }]} />}
      header={<Header variant="h1">Edit basic settings</Header>}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError(onSave({ description, memoryMb: memory, timeoutSec: String(Number(minutes) * 60 + Number(seconds)) }));
        }}
      >
        <Form actions={<FormButtons onCancel={onCancel} submitLabel="Save" />} errorText={error}>
          <Container header={<Header variant="h2">Basic settings</Header>}>
            <SpaceBetween size="l">
              <FormField label={<>Description <i>- optional</i></>}>
                <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
              </FormField>
              <FormField label="Memory" description="Your function is allocated CPU proportional to the memory configured." constraintText="Set memory to between 128 MB and 10240 MB">
                <Input value={memory} onChange={({ detail }) => setMemory(detail.value)} inputMode="numeric" />
              </FormField>
              <FormField label="Timeout" description="The function's maximum run time. This doesn't change the payment client's own timeout in the code.">
                <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                  <Input value={minutes} onChange={({ detail }) => setMinutes(detail.value)} ariaLabel="Timeout minutes" inputMode="numeric" />
                  <Box>min</Box>
                  <Input value={seconds} onChange={({ detail }) => setSeconds(detail.value)} ariaLabel="Timeout seconds" inputMode="numeric" />
                  <Box>sec</Box>
                </SpaceBetween>
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function AliasView({ sim, fn, alias, onBack, onFunction, onEdit }: { sim: IncidentState; fn: LambdaFunction; alias: FunctionAlias; onBack: () => void; onFunction: () => void; onEdit: () => void }) {
  const recent = useMemo(() => {
    const counts = new Map<string, number>();
    for (let minute = Math.max(0, sim.clock - 10); minute < sim.clock; minute += 1) {
      const routing = alias.history.reduce((current, change) => (change.minute <= minute ? change.routing : current), alias.history[0].routing);
      const label = routingLabel(routing);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts.keys()].join("; ");
  }, [sim.clock, alias.history]);
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Lambda", onClick: onBack }, { label: "Functions", onClick: onBack }, { label: fn.name, onClick: onFunction }, { label: alias.name }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button disabled disabledReason={NOT_IN_LAB}>
                Delete
              </Button>
              <Button onClick={onEdit}>Edit</Button>
            </SpaceBetween>
          }
        >
          {`${fn.name}:${alias.name}`}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Alias configuration</Header>}>
          <Details
            columns={2}
            items={[
              { label: "Name", value: alias.name },
              { label: "Description", value: alias.description || "-" },
              { label: "Version", value: alias.routing.version },
              { label: "Weighted alias", value: alias.routing.additionalVersion && alias.routing.additionalWeight > 0 ? `${alias.routing.additionalVersion}: ${alias.routing.additionalWeight}%` : "-" },
              { label: "Function ARN", value: functionArn(fn.name, alias.name) },
              { label: "Served in the last 10 minutes", value: recent || "-" },
            ]}
          />
        </Container>
        <Table
          items={[...alias.history].reverse()}
          trackBy={(change) => String(change.minute)}
          ariaLabels={{ tableLabel: "Alias history (simulated)" }}
          header={<Header variant="h2" description="When the alias changed, from CloudTrail events (simulated).">Alias history</Header>}
          columnDefinitions={[
            { id: "when", header: "Updated (UTC)", cell: (change) => formatMinuteFull(change.minute), isRowHeader: true },
            { id: "routing", header: "Routes to", cell: (change) => routingLabel(change.routing) },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function EditAliasView({ fn, alias, onBack, onCancel, onSave }: { fn: LambdaFunction; alias: FunctionAlias; onBack: () => void; onCancel: () => void; onSave: (input: { description: string; version: string; additionalVersion: string | null; weight: string }) => string | null }) {
  const [description, setDescription] = useState(alias.description);
  const [version, setVersion] = useState(alias.routing.version);
  const [additional, setAdditional] = useState(alias.routing.additionalVersion ?? "");
  const [weight, setWeight] = useState(alias.routing.additionalVersion ? String(alias.routing.additionalWeight) : "");
  const [error, setError] = useState<string | null>(null);
  const versionOptions = [
    ...[...fn.versions].reverse().map((entry) => ({ value: entry.version, label: entry.version, description: entry.description })),
    { value: "$LATEST", label: "$LATEST", description: "Unpublished code" },
  ];
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Lambda", onClick: onBack }, { label: "Functions", onClick: onBack }, { label: fn.name, onClick: onCancel }, { label: alias.name, onClick: onCancel }, { label: "Edit alias" }]} />}
      header={<Header variant="h1">Edit alias</Header>}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError(onSave({ description, version, additionalVersion: additional || null, weight }));
        }}
      >
        <Form actions={<FormButtons onCancel={onCancel} submitLabel="Save" />} errorText={error}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Alias configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="Name">
                  <Input value={alias.name} disabled />
                </FormField>
                <FormField label={<>Description <i>- optional</i></>}>
                  <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
                </FormField>
                <FormField label="Version" description="The version this alias points to.">
                  <Select
                    selectedOption={versionOptions.find((option) => option.value === version) ?? null}
                    options={versionOptions}
                    onChange={({ detail }) => {
                      setVersion(detail.selectedOption.value ?? "");
                      setError(null);
                    }}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" description="Send part of the traffic to a second version, for example to test a new version on a small share of requests.">Weighted alias</Header>}>
              <SpaceBetween size="l">
                <FormField label="Additional version">
                  <Select
                    selectedOption={additional ? (versionOptions.find((option) => option.value === additional) ?? null) : { value: "", label: "None" }}
                    options={[{ value: "", label: "None" }, ...versionOptions]}
                    onChange={({ detail }) => {
                      setAdditional(detail.selectedOption.value ?? "");
                      setError(null);
                    }}
                  />
                </FormField>
                {additional && (
                  <FormField label="Weight" description="Percent of traffic routed to the additional version." constraintText="0 to 100">
                    <Input value={weight} onChange={({ detail }) => setWeight(detail.value)} inputMode="decimal" />
                  </FormField>
                )}
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function VersionView({ fn, version, onBack, onFunction }: { fn: LambdaFunction; version: string; onBack: () => void; onFunction: () => void }) {
  const entry = fn.versions.find((item) => item.version === version)!;
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Lambda", onClick: onBack }, { label: "Functions", onClick: onBack }, { label: fn.name, onClick: onFunction }, { label: `Version ${version}` }]} />}
      header={
        <Header variant="h1" description="Published versions are immutable: their code and configuration can't change.">
          {`${fn.name}:${version}`}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Version details</Header>}>
          <Details
            columns={2}
            items={[
              { label: "Description", value: entry.description },
              { label: "Published", value: formatMinuteFull(entry.publishedMinute) },
              { label: "Function ARN", value: functionArn(fn.name, version) },
              { label: "Code SHA-256", value: entry.codeSha },
            ]}
          />
        </Container>
        <Container header={<Header variant="h2">Code source</Header>}>
          <FormField label="index.mjs" stretch>
            <Textarea value={handlerCode(entry.paymentTimeoutMs)} readOnly rows={22} spellcheck={false} onChange={() => undefined} />
          </FormField>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* The console                                                             */
/* ---------------------------------------------------------------------- */

const area = (view: View): "cw" | "fn" => (view.name.startsWith("fn") ? "fn" : "cw");

export function IncidentResponseAwsConsole() {
  const [sim, setSim] = useLabState<IncidentState>(createInitialIncidentState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [dashboardRange, setDashboardRange] = useState(180);
  const [traceRange, setTraceRange] = useState(30);
  const [insights, setInsights] = useState<InsightsState>({ groups: [], query: DEFAULT_QUERY, range: 60, result: null, error: null, ranAt: null });
  const [traces, setTraces] = useState<TracesState>({ input: "", filter: "", range: 30 });
  const state = useConsole<View>({ name: "cw-dashboards" }, { entries: { cloudwatch: { name: "cw-dashboards" }, xray: { name: "xr-map" }, lambda: { name: "fn-list" } } });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => incidentResponseAwsTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  const run = (result: SimResult, success?: string, next?: View): string | null => {
    if (!result.ok) return result.error;
    setSim(result.state);
    const message: Flash = success ? { kind: "success", message: success } : null;
    if (next) go(next, message);
    else setFlash(message);
    return null;
  };

  const openAlarm = (name: string) => {
    setSim((current) => observeAlarm(current, name));
    go({ name: "cw-alarm", alarm: name });
  };
  const refreshTime = (observe?: string) => {
    const next = refresh(sim, observe);
    setSim(next);
    setFlash({ kind: "info", message: `Refreshed. The simulated clock moved forward 10 minutes to ${formatMinute(next.clock)} UTC.` });
  };
  const openTraceView = (id: string) => {
    const result = openTrace(sim, id);
    if (result.ok) {
      setSim(result.state);
      go({ name: "xr-trace", id });
    } else {
      setFlash({ kind: "error", message: result.error });
    }
  };
  const runInsightsQuery = () => {
    const outcome = runQuery(sim, { logGroups: insights.groups, query: insights.query, rangeMinutes: insights.range });
    if (!outcome.ok) {
      setInsights((current) => ({ ...current, error: outcome.error, result: null }));
      return;
    }
    setSim(outcome.state);
    setInsights((current) => ({ ...current, error: null, result: outcome.result, ranAt: sim.clock }));
  };

  const section = area(view);
  let navTitle: string;
  let navGroups: NavGroup[];
  if (section === "cw") {
    navTitle = "CloudWatch";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Favorites and recents" },
          { label: "Dashboards", active: view.name.startsWith("cw-dashboard") || view.name === "cw-add-widget", onSelect: () => go({ name: "cw-dashboards" }) },
        ],
      },
      { label: "Alarms", items: [{ label: "In alarm" }, { label: "All alarms", active: view.name.startsWith("cw-alarm"), onSelect: () => go({ name: "cw-alarms" }) }] },
      {
        label: "Logs",
        items: [
          { label: "Log groups", active: view.name === "cw-log-groups" || view.name === "cw-log-group", onSelect: () => go({ name: "cw-log-groups" }) },
          { label: "Log Anomalies" },
          { label: "Live Tail" },
          { label: "Logs Insights", active: view.name === "cw-insights", onSelect: () => go({ name: "cw-insights" }) },
          { label: "Contributor Insights" },
        ],
      },
      { label: "Metrics", items: [{ label: "All metrics" }, { label: "Explorer" }, { label: "Streams" }] },
      { label: "Application Signals (APM)", items: [{ label: "Services" }, { label: "Service Map" }, { label: "SLOs" }, { label: "Synthetics Canaries" }] },
      {
        label: "X-Ray traces",
        items: [
          { label: "Trace Map", active: view.name === "xr-map", onSelect: () => go({ name: "xr-map" }) },
          { label: "Traces", active: view.name === "xr-traces" || view.name === "xr-trace", onSelect: () => go({ name: "xr-traces" }) },
        ],
      },
      { label: "Infrastructure Monitoring", items: [{ label: "Container Insights" }, { label: "Lambda Insights" }] },
      { label: "Settings", items: [{ label: "Getting Started" }] },
    ];
  } else {
    navTitle = "Lambda";
    navGroups = [
      { label: "", items: [{ label: "Dashboard" }, { label: "Applications" }, { label: "Functions", active: true, onSelect: () => go({ name: "fn-list" }) }] },
      { label: "Additional resources", items: [{ label: "Code signing configurations" }, { label: "Event source mappings" }, { label: "Layers" }, { label: "Replicas" }] },
      { label: "Related AWS resources", items: [{ label: "Step Functions state machines" }] },
    ];
  }

  const notFound = (what: string, back: View) => (
    <Alert type="error" header={`${what} not found`} action={<Button onClick={() => go(back)}>Go back</Button>}>
      It no longer exists.
    </Alert>
  );

  let content: ReactNode;
  switch (view.name) {
    case "cw-dashboards":
      content = <DashboardsView sim={sim} onCreate={() => setDialog({ kind: "create-dashboard" })} onOpen={(name) => go({ name: "cw-dashboard", dashboard: name })} />;
      break;
    case "cw-dashboard": {
      const dashboard = findDashboard(sim, view.dashboard);
      content = dashboard ? (
        <DashboardView
          sim={sim}
          dashboard={dashboard}
          range={dashboardRange}
          onRange={setDashboardRange}
          onBack={() => go({ name: "cw-dashboards" })}
          onAddWidget={() => setDialog({ kind: "add-widget", dashboard: dashboard.name })}
          onSave={() => run(saveDashboard(sim, dashboard.name), `Dashboard ${dashboard.name} saved.`)}
          onRefresh={() => refreshTime()}
          onRemoveWidget={(id) => run(removeWidget(sim, dashboard.name, id))}
          onDelete={() => setDialog({ kind: "delete-dashboard", dashboard: dashboard.name })}
        />
      ) : (
        notFound("Dashboard", { name: "cw-dashboards" })
      );
      break;
    }
    case "cw-add-widget": {
      const dashboard = findDashboard(sim, view.dashboard);
      const back: View = { name: "cw-dashboard", dashboard: view.dashboard };
      content = dashboard ? (
        <AddWidgetView sim={sim} dashboard={dashboard} type={view.type} onCancel={() => go(back)} onCreate={(input) => run(addWidget(sim, dashboard.name, input), undefined, back)} />
      ) : (
        notFound("Dashboard", { name: "cw-dashboards" })
      );
      break;
    }
    case "cw-alarms":
      content = (
        <AlarmsView sim={sim} onCreate={() => go({ name: "cw-alarm-create" })} onOpen={openAlarm} onRefresh={() => refreshTime("*")} onDelete={(name) => setDialog({ kind: "delete-alarm", alarm: name })} />
      );
      break;
    case "cw-alarm-create":
      content = (
        <CreateAlarmView
          sim={sim}
          onCancel={() => go({ name: "cw-alarms" })}
          onTopic={(name, emails) => {
            const result = createTopic(sim, name, emails);
            if (!result.ok) return result.error;
            setSim(result.state);
            return null;
          }}
          onCreate={(input) => run(createAlarm(sim, input), `Successfully created alarm ${input.name.trim()}.`, { name: "cw-alarms" })}
        />
      );
      break;
    case "cw-alarm": {
      const alarm = findAlarm(sim, view.alarm);
      content = alarm ? (
        <AlarmView sim={sim} alarm={alarm} onBack={() => go({ name: "cw-alarms" })} onRefresh={() => refreshTime(alarm.name)} onDelete={() => setDialog({ kind: "delete-alarm", alarm: alarm.name })} />
      ) : (
        notFound("Alarm", { name: "cw-alarms" })
      );
      break;
    }
    case "cw-log-groups":
      content = <LogGroupsView onOpen={(group) => go({ name: "cw-log-group", group })} />;
      break;
    case "cw-log-group":
      content = findLogGroup(view.group) ? (
        <LogGroupView
          sim={sim}
          name={view.group}
          onBack={() => go({ name: "cw-log-groups" })}
          onInsights={() => {
            setInsights((current) => ({ ...current, groups: [view.group] }));
            go({ name: "cw-insights" });
          }}
        />
      ) : (
        notFound("Log group", { name: "cw-log-groups" })
      );
      break;
    case "cw-insights":
      content = <InsightsView sim={sim} insights={insights} onChange={(patch) => setInsights((current) => ({ ...current, ...patch }))} onRun={runInsightsQuery} />;
      break;
    case "xr-map":
      content = (
        <TraceMapView
          sim={sim}
          range={traceRange}
          onRange={setTraceRange}
          onTraces={(filter) => {
            setTraces({ input: filter, filter, range: traceRange });
            go({ name: "xr-traces" });
          }}
        />
      );
      break;
    case "xr-traces":
      content = (
        <TracesView
          sim={sim}
          traces={traces}
          onChange={(patch) => setTraces((current) => ({ ...current, ...patch }))}
          onRun={() => setTraces((current) => ({ ...current, filter: current.input.trim() }))}
          onOpen={openTraceView}
        />
      );
      break;
    case "xr-trace": {
      const trace = findTrace(sim, view.id);
      content = trace ? <TraceView trace={trace} onBack={() => go({ name: "xr-traces" })} onMap={() => go({ name: "xr-map" })} /> : notFound("Trace", { name: "xr-traces" });
      break;
    }
    case "fn-list":
      content = <FunctionsView sim={sim} onOpen={(fn) => go({ name: "fn", fn, tab: "code" })} />;
      break;
    case "fn": {
      const fn = findFunction(sim, view.fn);
      content = fn ? (
        <FunctionView
          sim={sim}
          fn={fn}
          tab={view.tab}
          onTab={(tab) => state.setView({ ...view, tab })}
          onBack={() => go({ name: "fn-list" })}
          onEditGeneral={() => go({ name: "fn-edit-general", fn: fn.name })}
          onAlias={(alias) => go({ name: "fn-alias", fn: fn.name, alias })}
          onEditAlias={(alias) => go({ name: "fn-alias-edit", fn: fn.name, alias })}
          onVersion={(version) => go({ name: "fn-version", fn: fn.name, version })}
          onLogs={() => go({ name: "cw-log-group", group: `/aws/lambda/${fn.name}` })}
          onTest={(event) => run(invokeTest(sim, fn.name, event))}
        />
      ) : (
        notFound("Function", { name: "fn-list" })
      );
      break;
    }
    case "fn-edit-general": {
      const fn = findFunction(sim, view.fn);
      const back: View = { name: "fn", fn: view.fn, tab: "configuration" };
      content = fn ? (
        <EditGeneralView
          fn={fn}
          onBack={() => go({ name: "fn-list" })}
          onCancel={() => go(back)}
          onSave={(input) =>
            run(
              updateGeneralConfig(sim, fn.name, input),
              fn.name === "checkout-api"
                ? `Successfully updated the function ${fn.name}. This changed $LATEST only: the live alias still serves its version, and published versions are immutable, so version 8 keeps its 300 ms payment timeout in its code.`
                : `Successfully updated the function ${fn.name}.`,
              back,
            )
          }
        />
      ) : (
        notFound("Function", { name: "fn-list" })
      );
      break;
    }
    case "fn-alias":
    case "fn-alias-edit": {
      const fn = findFunction(sim, view.fn);
      const alias = fn && findAlias(fn, view.alias);
      const aliasView: View = { name: "fn-alias", fn: view.fn, alias: view.alias };
      if (!fn || !alias) {
        content = notFound("Alias", { name: "fn-list" });
      } else if (view.name === "fn-alias") {
        content = <AliasView sim={sim} fn={fn} alias={alias} onBack={() => go({ name: "fn-list" })} onFunction={() => go({ name: "fn", fn: fn.name, tab: "aliases" })} onEdit={() => go({ name: "fn-alias-edit", fn: fn.name, alias: alias.name })} />;
      } else {
        content = (
          <EditAliasView
            fn={fn}
            alias={alias}
            onBack={() => go({ name: "fn-list" })}
            onCancel={() => go(aliasView)}
            onSave={(input) => {
              const result = updateAlias(sim, fn.name, alias.name, input);
              if (!result.ok) return result.error;
              const routing = findAlias(findFunction(result.state, fn.name)!, alias.name)!.routing;
              return run(result, `Successfully updated alias ${alias.name}. It now routes to ${routingLabel(routing)}. New requests use it from ${formatMinute(sim.clock)} UTC.`, aliasView);
            }}
          />
        );
      }
      break;
    }
    case "fn-version": {
      const fn = findFunction(sim, view.fn);
      content =
        fn && fn.versions.some((entry) => entry.version === view.version) ? (
          <VersionView fn={fn} version={view.version} onBack={() => go({ name: "fn-list" })} onFunction={() => go({ name: "fn", fn: fn.name, tab: "versions" })} />
        ) : (
          notFound("Version", { name: "fn-list" })
        );
      break;
    }
  }

  const close = () => setDialog(null);

  return (
    <AwsConsoleFrame
      labId="incident-response"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel={section === "cw" ? "CloudWatch" : "Lambda"}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => incidentResponseAwsResources(sim)}
    >
      {content}

      {dialog?.kind === "create-dashboard" && (
        <CreateDashboardModal
          onClose={close}
          onCreate={(name) => {
            const result = createDashboard(sim, name);
            if (!result.ok) return result.error;
            setSim(result.state);
            go({ name: "cw-dashboard", dashboard: name.trim() }, { kind: "success", message: `Dashboard ${name.trim()} created. Add a widget to start graphing.` });
            setDialog({ kind: "add-widget", dashboard: name.trim() });
            return null;
          }}
        />
      )}
      {dialog?.kind === "add-widget" && (
        <AddWidgetModal
          onClose={close}
          onNext={(type) => {
            go({ name: "cw-add-widget", dashboard: dialog.dashboard, type });
            close();
          }}
        />
      )}
      {dialog?.kind === "delete-dashboard" && (
        <ConfirmModal
          title={`Delete ${dialog.dashboard}`}
          description={`Deleting ${dialog.dashboard} removes the dashboard and its widgets. The metrics stay.`}
          phrase="confirm"
          confirmLabel="Delete"
          onClose={close}
          onConfirm={() => {
            run(deleteDashboard(sim, dialog.dashboard), `Dashboard ${dialog.dashboard} deleted.`, { name: "cw-dashboards" });
            close();
          }}
        />
      )}
      {dialog?.kind === "delete-alarm" && (
        <ConfirmModal
          title={`Delete ${dialog.alarm}`}
          description={`Deleting ${dialog.alarm} stops its evaluations and notifications. You can't undo this.`}
          phrase="confirm"
          confirmLabel="Delete"
          onClose={close}
          onConfirm={() => {
            run(deleteAlarm(sim, dialog.alarm), `Alarm ${dialog.alarm} deleted.`, { name: "cw-alarms" });
            close();
          }}
        />
      )}
    </AwsConsoleFrame>
  );
}
