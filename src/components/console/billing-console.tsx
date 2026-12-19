"use client";

import Alert from "@cloudscape-design/components/alert";
import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import Badge from "@cloudscape-design/components/badge";
import BarChart from "@cloudscape-design/components/bar-chart";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TextFilter from "@cloudscape-design/components/text-filter";
import Tiles from "@cloudscape-design/components/tiles";
import Wizard from "@cloudscape-design/components/wizard";
import { useMemo, useState, type ReactNode } from "react";
import {
  ACCOUNT_ID,
  alertAmount,
  alertExceeded,
  amountUsed,
  applyTagChanges,
  budgetsLabTasks,
  budgetsProjectResources,
  costByService,
  costReport,
  createBudget,
  createInitialBudgetsState,
  CURRENT_MONTH,
  deleteBudget,
  findBudget,
  forecastedAmount,
  forecastMonth,
  formatUsd,
  isTagActive,
  lineCost,
  COST_LINES,
  monthlyTemplateAlerts,
  MONTHS,
  monthToDate,
  parseAmount,
  parseEmails,
  REGION,
  RESOURCE_TYPES,
  searchResources,
  setCostTagsActive,
  setReportParameters,
  TODAY_LABEL,
  updateBudget,
  userTagKeys,
  validateAlerts,
  validateAmount,
  validateBudgetName,
  validateEmails,
  validateTags,
  zeroSpendAlerts,
  type AlertTrigger,
  type Budget,
  type BudgetAlert,
  type BudgetInput,
  type BudgetPeriod,
  type BudgetsResult,
  type BudgetsState,
  type CostReport,
  type GroupByDimension,
  type ReportParameters,
  type ResourceSearch,
  type TagChanges,
  type ThresholdType,
} from "@/lib/console/budgets-sim";
import { AwsConsoleFrame } from "./aws/aws-frame";
import { ConfirmModal, Crumbs, Details, NOT_IN_LAB, Status } from "./aws/aws-ui";
import type { NavGroup } from "./console-shell";
import { nowIso, useConsole, useLabState } from "./kit";

type View =
  | { name: "home" }
  | { name: "budgets" }
  | { name: "create-budget" }
  | { name: "budget"; budget: string }
  | { name: "edit-budget"; budget: string }
  | { name: "cost-explorer" }
  | { name: "cost-tags" }
  | { name: "tag-editor" }
  | { name: "manage-tags"; ids: string[] };

type Dialog = { kind: "delete-budget"; budget: string } | { kind: "activate"; keys: string[] } | null;

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));
const percent = (value: number, of: number) => `${of > 0 ? ((value / of) * 100).toFixed(2) : "0.00"}%`;
const START_MONTHS = [
  { value: "2026-06", label: "Jun 2026" },
  { value: "2026-07", label: "Jul 2026" },
  { value: "2026-08", label: "Aug 2026" },
];
const monthLabel = (id: string) => START_MONTHS.find((month) => month.value === id)?.label ?? id;

const billingCrumb = (go: (view: View) => void) => ({ label: "Billing and Cost Management", onClick: () => go({ name: "home" }) });

const info = <Link variant="info">Info</Link>;

/** The option for `value`, for a Cloudscape Select. */
function pick(options: SelectProps.Option[], value: string | null | undefined): SelectProps.Option | null {
  return options.find((option) => option.value === value) ?? null;
}

const pagination = (
  <Pagination
    currentPageIndex={1}
    pagesCount={1}
    ariaLabels={{ nextPageLabel: "Next page", previousPageLabel: "Previous page", pageLabel: (page) => `Page ${page}` }}
  />
);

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

export function BillingConsole() {
  const [sim, setSim] = useLabState<BudgetsState>(createInitialBudgetsState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [search, setSearch] = useState<ResourceSearch | null>(null);
  const state = useConsole<View>({ name: "home" }, { entries: { billing: { name: "home" } } });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => budgetsLabTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  function run(result: BudgetsResult, success?: string, next?: View): string | null {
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

  const section = view.name;
  const navGroups: NavGroup[] = [
    { label: "", items: [{ label: "Home", active: section === "home", onSelect: () => go({ name: "home" }) }] },
    {
      label: "Billing and Payments",
      items: [{ label: "Bills" }, { label: "Payments" }, { label: "Credits" }, { label: "Purchase orders" }],
    },
    {
      label: "Cost and Usage Analysis",
      items: [
        { label: "Cost Explorer", active: section === "cost-explorer", onSelect: () => go({ name: "cost-explorer" }) },
        { label: "Cost Explorer Saved Reports" },
        { label: "Data Exports" },
        { label: "Cost Anomaly Detection" },
      ],
    },
    {
      label: "Cost Organization",
      items: [
        { label: "Cost categories" },
        { label: "Cost allocation tags", active: section === "cost-tags", onSelect: () => go({ name: "cost-tags" }) },
      ],
    },
    {
      label: "Budgets and Planning",
      items: [
        {
          label: "Budgets",
          active: ["budgets", "create-budget", "budget", "edit-budget"].includes(section),
          onSelect: () => go({ name: "budgets" }),
        },
        { label: "Pricing Calculator" },
      ],
    },
    {
      label: "Resource Groups & Tag Editor",
      items: [
        { label: "Tag Editor", active: ["tag-editor", "manage-tags"].includes(section), onSelect: () => go({ name: "tag-editor" }) },
      ],
    },
  ];

  const missing = (
    <Alert type="error" header="Budget not found" action={<Button onClick={() => go({ name: "budgets" })}>Go to budgets</Button>}>
      The budget no longer exists.
    </Alert>
  );

  let content: ReactNode;
  switch (view.name) {
    case "home":
      content = <HomeView sim={sim} go={go} />;
      break;
    case "budgets":
      content = <BudgetsView sim={sim} go={go} onDelete={(budget) => setDialog({ kind: "delete-budget", budget })} />;
      break;
    case "create-budget":
      content = (
        <CreateBudgetView
          sim={sim}
          go={go}
          onCreate={(input) =>
            run(createBudget(sim, input, nowIso()), `You've created the budget ${input.name.trim()}.`, { name: "budgets" })
          }
        />
      );
      break;
    case "budget": {
      const budget = findBudget(sim, view.budget);
      content = budget ? (
        <BudgetDetailView budget={budget} go={go} onDelete={() => setDialog({ kind: "delete-budget", budget: budget.name })} />
      ) : (
        missing
      );
      break;
    }
    case "edit-budget": {
      const budget = findBudget(sim, view.budget);
      content = budget ? (
        <BudgetWizard
          key={budget.name}
          sim={sim}
          go={go}
          existing={budget}
          onSubmit={(input) =>
            run(updateBudget(sim, budget.name, input), `You've updated the budget ${input.name.trim()}.`, {
              name: "budget",
              budget: input.name.trim(),
            })
          }
        />
      ) : (
        missing
      );
      break;
    }
    case "cost-tags":
      content = (
        <CostTagsView
          sim={sim}
          onActivate={(keys) => setDialog({ kind: "activate", keys })}
          onDeactivate={(keys) =>
            run(setCostTagsActive(sim, keys, false, nowIso()), `Deactivated ${keys.length} cost allocation tag${keys.length === 1 ? "" : "s"}.`)
          }
        />
      );
      break;
    case "cost-explorer":
      content = <CostExplorerView sim={sim} onChange={(params) => run(setReportParameters(sim, params))} go={go} />;
      break;
    case "tag-editor":
      content = <TagEditorView sim={sim} search={search} onSearch={setSearch} onManage={(ids) => go({ name: "manage-tags", ids })} />;
      break;
    case "manage-tags":
      content = (
        <ManageTagsView
          key={view.ids.join(",")}
          sim={sim}
          ids={view.ids}
          go={go}
          onApply={(changes) =>
            run(
              applyTagChanges(sim, view.ids, changes),
              `Tag changes were applied to all ${view.ids.length} selected resource${view.ids.length === 1 ? "" : "s"}.`,
              { name: "tag-editor" },
            )
          }
        />
      );
      break;
  }

  return (
    <AwsConsoleFrame
      labId="budget-alerts"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel="Billing and Cost Management"
      navTitle="Billing and Cost Management"
      regionLabel="Global"
      navGroups={navGroups}
      resources={() => budgetsProjectResources(sim)}
    >
      {content}

      {dialog?.kind === "delete-budget" && (
        <ConfirmModal
          title={`Delete ${dialog.budget}?`}
          description="Deleting the budget also deletes its alerts. Spending isn't affected."
          phrase="delete"
          confirmLabel="Delete budget"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            run(deleteBudget(sim, dialog.budget), `Deleted the budget ${dialog.budget}.`, { name: "budgets" });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "activate" && (
        <Modal
          visible
          header="Activate cost allocation tags"
          onDismiss={() => setDialog(null)}
          closeAriaLabel="Close dialog"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDialog(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    run(
                      setCostTagsActive(sim, dialog.keys, true, nowIso()),
                      `Activated ${dialog.keys.join(", ")}. In this simulation the tag is ready in Cost Explorer right away.`,
                    );
                    setDialog(null);
                  }}
                >
                  Activate
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="s">
            <Box variant="p">
              Activate {dialog.keys.length} tag key{dialog.keys.length === 1 ? "" : "s"}: <Box variant="strong">{dialog.keys.join(", ")}</Box>
            </Box>
            <Box variant="p">
              It can take up to 24 hours for tags to activate and appear in Cost Explorer and your cost and usage reports. Tags
              only label costs from the time they&apos;re activated.
            </Box>
            <Box variant="small" color="text-body-secondary">
              In this simulation, activation happens immediately.
            </Box>
          </SpaceBetween>
        </Modal>
      )}
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Home                                                                   */
/* ---------------------------------------------------------------------- */

function HomeView({ sim, go }: { sim: BudgetsState; go: (view: View) => void }) {
  const lastMonth = MONTHS[MONTHS.length - 2];
  const lastMonthSamePeriod = COST_LINES.reduce((sum, line) => {
    let total = 0;
    for (let day = 1; day <= CURRENT_MONTH.elapsed; day += 1) total += lineCost(line, lastMonth, day);
    return sum + total;
  }, 0);
  const services = costByService();
  const large = (value: number) => <Box variant="h2" tagOverride="span">{formatUsd(value)}</Box>;
  return (
    <ContentLayout
      header={
        <Header variant="h1" description={`Simulated costs for account ${ACCOUNT_ID}. Data through ${TODAY_LABEL}.`}>
          Home
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2" description="Simulated costs, in US dollars">Cost summary</Header>}>
          <Details
            columns={4}
            items={[
              { label: "Month-to-date cost", value: large(monthToDate()) },
              { label: "Last month's cost for same time period", value: large(lastMonthSamePeriod) },
              { label: "Total forecasted cost for current month", value: large(forecastMonth()) },
              { label: "Last month's total cost", value: large(monthToDate(lastMonth)) },
            ]}
          />
        </Container>
        <ColumnLayout columns={2}>
          <Table
            variant="container"
            items={services}
            trackBy="service"
            ariaLabels={{ tableLabel: "Cost breakdown" }}
            header={
              <Header
                variant="h2"
                description={`Month to date by service (${CURRENT_MONTH.label}, simulated)`}
                actions={<Button onClick={() => go({ name: "cost-explorer" })}>Analyze your costs in Cost Explorer</Button>}
              >
                Cost breakdown
              </Header>
            }
            columnDefinitions={[
              { id: "service", header: "Service", isRowHeader: true, cell: (item) => item.service },
              { id: "cost", header: "Cost", cell: (item) => formatUsd(item.cost) },
            ]}
          />
          <Container
            header={
              <Header
                variant="h2"
                description="Track spending against an amount and get alerts."
                actions={<Button onClick={() => go({ name: "budgets" })}>View all budgets</Button>}
              >
                Budgets
              </Header>
            }
          >
            {sim.budgets.length === 0 ? (
              <SpaceBetween size="s">
                <Box variant="p">You don&apos;t have any budgets. Nothing warns the team if spending grows.</Box>
                <Button variant="primary" onClick={() => go({ name: "create-budget" })}>
                  Create a budget
                </Button>
              </SpaceBetween>
            ) : (
              <SpaceBetween size="xs">
                {sim.budgets.map((budget) => (
                  <SpaceBetween key={budget.name} direction="horizontal" size="m">
                    <Button variant="inline-link" onClick={() => go({ name: "budget", budget: budget.name })}>
                      {budget.name}
                    </Button>
                    <Box variant="span">
                      {formatUsd(amountUsed(budget))} of {formatUsd(budget.amount)}
                    </Box>
                  </SpaceBetween>
                ))}
              </SpaceBetween>
            )}
          </Container>
        </ColumnLayout>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Budgets                                                                */
/* ---------------------------------------------------------------------- */

function thresholdStatus(budget: Budget): ReactNode {
  const exceeded = budget.alerts.filter((alert) => alertExceeded(budget, alert)).length;
  if (budget.alerts.length === 0) {
    return <Box color="text-status-inactive">-</Box>;
  }
  return exceeded ? <Status tone="error">Exceeded ({exceeded})</Status> : <Status tone="ok">OK</Status>;
}

function BudgetsView({
  sim,
  go,
  onDelete,
}: {
  sim: BudgetsState;
  go: (view: View) => void;
  onDelete: (budget: string) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const rows = sim.budgets.filter((budget) => budget.name.toLowerCase().includes(query.trim().toLowerCase()));
  const selectedItems = sim.budgets.filter((budget) => selected.includes(budget.name));
  const create = () => go({ name: "create-budget" });

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[billingCrumb(go), { label: "Budgets" }]} />}
      header={
        <Header
          variant="h1"
          info={info}
          description="Set custom budgets to track your costs and usage, and get alerts when you exceed or are forecasted to exceed your thresholds."
        >
          Budgets
        </Header>
      }
    >
      <SpaceBetween size="xs">
        <Table
          variant="container"
          items={rows}
          trackBy="name"
          selectionType="single"
          selectedItems={selectedItems}
          onSelectionChange={({ detail }) => setSelected(detail.selectedItems.map((budget) => budget.name))}
          ariaLabels={{
            selectionGroupLabel: "Budget selection",
            itemSelectionLabel: (_, budget) => `Select ${budget.name}`,
            tableLabel: "Budgets",
          }}
          header={
            <Header
              variant="h2"
              counter={`(${sim.budgets.length})`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button iconName="refresh" ariaLabel="Refresh budgets" onClick={() => setQuery((value) => value)} />
                  <Button disabled={selected.length === 0} onClick={() => onDelete(selected[0])}>
                    Delete
                  </Button>
                  <Button variant="primary" onClick={create}>
                    Create budget
                  </Button>
                </SpaceBetween>
              }
            >
              Budgets
            </Header>
          }
          filter={
            <TextFilter
              filteringText={query}
              onChange={({ detail }) => setQuery(detail.filteringText)}
              filteringPlaceholder="Find budgets by name"
              filteringAriaLabel="Find budgets by name"
              countText={query ? `${rows.length} match${rows.length === 1 ? "" : "es"}` : undefined}
            />
          }
          pagination={pagination}
          columnDefinitions={[
            {
              id: "name",
              header: "Name",
              isRowHeader: true,
              cell: (budget) => (
                <Button variant="inline-link" onClick={() => go({ name: "budget", budget: budget.name })}>
                  {budget.name}
                </Button>
              ),
            },
            { id: "thresholds", header: "Thresholds", cell: thresholdStatus },
            { id: "budget", header: "Budget", cell: (budget) => formatUsd(budget.amount) },
            { id: "used", header: "Amount used", cell: (budget) => formatUsd(amountUsed(budget)) },
            { id: "forecast", header: "Forecasted amount", cell: (budget) => formatUsd(forecastedAmount(budget)) },
            { id: "current-vs", header: "Current vs. budgeted", cell: (budget) => percent(amountUsed(budget), budget.amount) },
            { id: "forecast-vs", header: "Forecasted vs. budgeted", cell: (budget) => percent(forecastedAmount(budget), budget.amount) },
          ]}
          empty={
            sim.budgets.length === 0 ? (
              <EmptyState
                title="No budgets"
                body="You don't have any budgets yet. Create a budget to get alerts before costs grow."
                action={
                  <Button variant="primary" onClick={create}>
                    Create budget
                  </Button>
                }
              />
            ) : (
              <Box textAlign="center" color="inherit">
                No budgets match &quot;{query}&quot;.
              </Box>
            )
          }
        />
        <Box variant="small" color="text-body-secondary">
          Amounts are simulated.
        </Box>
      </SpaceBetween>
    </ContentLayout>
  );
}

function BudgetDetailView({ budget, go, onDelete }: { budget: Budget; go: (view: View) => void; onDelete: () => void }) {
  const [tab, setTab] = useState("alerts");
  const used = amountUsed(budget);
  const forecast = forecastedAmount(budget);
  const edit = () => go({ name: "edit-budget", budget: budget.name });
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[billingCrumb(go), { label: "Budgets", onClick: () => go({ name: "budgets" }) }, { label: budget.name }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onDelete}>Delete</Button>
              <Button variant="primary" onClick={edit}>
                Edit
              </Button>
            </SpaceBetween>
          }
        >
          {budget.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Details</Header>}>
          <Details
            columns={4}
            items={[
              { label: "Budget type", value: "Cost budget" },
              { label: "Period", value: budget.period },
              { label: "Renewal type", value: budget.renewal === "Recurring" ? "Recurring budget" : "Expiring budget" },
              { label: "Start month", value: monthLabel(budget.startMonth) },
              { label: "Budgeted amount", value: formatUsd(budget.amount) },
              { label: "Amount used (simulated)", value: `${formatUsd(used)} (${percent(used, budget.amount)})` },
              { label: "Forecasted amount (simulated)", value: `${formatUsd(forecast)} (${percent(forecast, budget.amount)})` },
              { label: "Budget scope", value: "All AWS services" },
            ]}
          />
        </Container>
        <Tabs
          ariaLabel="Budget details"
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          tabs={[
            {
              id: "alerts",
              label: "Alerts",
              content: (
                <Table
                  variant="container"
                  items={budget.alerts.map((alert, index) => ({ ...alert, index }))}
                  trackBy={(alert) => String(alert.index)}
                  ariaLabels={{ tableLabel: "Alerts" }}
                  header={
                    <Header
                      variant="h2"
                      counter={`(${budget.alerts.length})`}
                      description="Alerts send an email when actual or forecasted spend passes a threshold. A budget doesn't stop spending."
                      actions={<Button onClick={edit}>Edit</Button>}
                    >
                      Alerts
                    </Header>
                  }
                  columnDefinitions={[
                    {
                      id: "threshold",
                      header: "Threshold",
                      cell: (alert) =>
                        alert.thresholdType === "PERCENTAGE"
                          ? `${alert.threshold}% of budgeted amount (${formatUsd(alertAmount(budget, alert))})`
                          : `${formatUsd(alert.threshold)} absolute value`,
                    },
                    { id: "trigger", header: "Trigger", cell: (alert) => (alert.trigger === "ACTUAL" ? "Actual" : "Forecasted") },
                    {
                      id: "status",
                      header: "Status",
                      cell: (alert) =>
                        alertExceeded(budget, alert) ? <Status tone="error">Exceeded</Status> : <Status tone="ok">OK</Status>,
                    },
                    { id: "emails", header: "Email recipients", cell: (alert) => alert.emails.join(", ") },
                  ]}
                  empty={<EmptyState title="No alerts" body="This budget doesn't send any alerts. Edit the budget to add an alert threshold." />}
                />
              ),
            },
            { id: "history", label: "Budget history", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "actions", label: "Budget actions", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Create and edit budgets                                                */
/* ---------------------------------------------------------------------- */

interface AlertDraft {
  id: number;
  threshold: string;
  thresholdType: ThresholdType;
  trigger: AlertTrigger;
  emails: string;
}

function toAlerts(drafts: AlertDraft[]): { alerts: BudgetAlert[]; error: string | null } {
  const alerts: BudgetAlert[] = [];
  for (const [index, draft] of drafts.entries()) {
    const threshold = Number(draft.threshold);
    if (draft.threshold.trim() === "" || Number.isNaN(threshold)) {
      return { alerts, error: `Alert #${index + 1}: enter a threshold number.` };
    }
    alerts.push({ threshold, thresholdType: draft.thresholdType, trigger: draft.trigger, emails: parseEmails(draft.emails) });
  }
  return { alerts, error: validateAlerts(alerts) };
}

const budgetTypeItems = [
  {
    value: "cost",
    label: (
      <SpaceBetween direction="horizontal" size="xs">
        <span>Cost budget</span>
        <Badge color="green">Recommended</Badge>
      </SpaceBetween>
    ),
    description: "Monitor your costs against a specified dollar amount and receive alerts when your user-defined thresholds are met.",
  },
  { value: "usage", label: "Usage budget", description: "Monitor your usage of one or more specified usage types or usage type groups.", disabled: true },
  { value: "savings", label: "Savings Plans budget", description: "Track the utilization or coverage of your Savings Plans.", disabled: true },
  { value: "reservation", label: "Reservation budget", description: "Track the utilization or coverage of your reservations.", disabled: true },
];

type Setup = "template" | "customize";

function BudgetSetupCard({ value, onChange }: { value: Setup; onChange: (value: Setup) => void }) {
  return (
    <Container header={<Header variant="h2">Budget setup</Header>}>
      <FormField label="Choose an option" stretch>
        <Tiles
          value={value}
          onChange={({ detail }) => onChange(detail.value as Setup)}
          ariaLabel="Choose an option"
          columns={2}
          items={[
            {
              value: "template",
              label: "Use a template (simplified)",
              description: "Use the recommended configurations. You can change some configuration options after the budget is created.",
            },
            {
              value: "customize",
              label: "Customize (advanced)",
              description:
                "Customize a budget to set parameters specific to your use case. You can customize the time period, the start month, and specific accounts.",
            },
          ]}
        />
      </FormField>
    </Container>
  );
}

function CreateBudgetView({
  sim,
  go,
  onCreate,
}: {
  sim: BudgetsState;
  go: (view: View) => void;
  onCreate: (input: BudgetInput) => string | null;
}) {
  const [setup, setSetup] = useState<Setup>("template");
  if (setup === "customize") {
    return <BudgetWizard sim={sim} go={go} onSubmit={onCreate} onSetup={setSetup} />;
  }
  return <TemplateForm sim={sim} go={go} onCreate={onCreate} onSetup={setSetup} />;
}

function TemplateForm({
  sim,
  go,
  onCreate,
  onSetup,
}: {
  sim: BudgetsState;
  go: (view: View) => void;
  onCreate: (input: BudgetInput) => string | null;
  onSetup: (value: Setup) => void;
}) {
  const [template, setTemplate] = useState<"zero" | "monthly">("monthly");
  const [monthlyName, setMonthlyName] = useState("My Monthly Cost Budget");
  const [zeroName, setZeroName] = useState("My Zero-Spend Budget");
  const [amount, setAmount] = useState("");
  const [emails, setEmails] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = template === "monthly" ? monthlyName : zeroName;
  const nameError = validateBudgetName(sim, name);
  const amountError = template === "monthly" ? validateAmount(amount) : null;
  const recipients = parseEmails(emails);
  const emailError = recipients.length === 0 ? "Enter at least one email recipient." : validateEmails(recipients);
  const cancel = () => go({ name: "budgets" });

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[billingCrumb(go), { label: "Budgets", onClick: cancel }, { label: "Create budget" }]} />}
      header={
        <Header variant="h1" info={info}>
          Choose budget type
        </Header>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setShowErrors(true);
          if (nameError || amountError || emailError) {
            return;
          }
          setError(
            onCreate({
              name,
              period: "Monthly",
              renewal: "Recurring",
              startMonth: CURRENT_MONTH.id,
              amount: template === "monthly" ? amount : "1",
              alerts: template === "monthly" ? monthlyTemplateAlerts(recipients) : zeroSpendAlerts(recipients),
              template: template === "monthly" ? "Monthly cost budget" : "Zero spend budget",
            }),
          );
        }}
      >
        <Form
          errorText={error}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button formAction="none" variant="link" onClick={cancel}>
                Cancel
              </Button>
              <Button variant="primary">Create budget</Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="l">
            <BudgetSetupCard value="template" onChange={onSetup} />
            <Container header={<Header variant="h2" description="Choose a template that best matches your use case.">Templates - new</Header>}>
              <FormField label="Templates" stretch>
                <Tiles
                  value={template}
                  onChange={({ detail }) => setTemplate(detail.value as "zero" | "monthly")}
                  ariaLabel="Templates"
                  columns={2}
                  items={[
                    {
                      value: "zero",
                      label: "Zero spend budget",
                      description: "Create a budget that notifies you once your spending exceeds $0.01, which is above the AWS Free Tier limits.",
                    },
                    {
                      value: "monthly",
                      label: "Monthly cost budget",
                      description: "Create a monthly budget that notifies you if you exceed, or are forecasted to exceed, the budget amount.",
                    },
                    {
                      value: "sp",
                      label: "Daily Savings Plans coverage budget",
                      description: "Create a coverage budget for your Savings Plans that notifies you when you fall below the defined target.",
                      disabled: true,
                    },
                    {
                      value: "ri",
                      label: "Daily reservation utilization budget",
                      description: "Create a utilization budget for your reservations that notifies you when you fall below the defined target.",
                      disabled: true,
                    },
                  ]}
                />
              </FormField>
            </Container>
            <Container header={<Header variant="h2">{template === "monthly" ? "Monthly cost budget - Template" : "Zero spend budget - Template"}</Header>}>
              <SpaceBetween size="l">
                <FormField
                  label="Budget name"
                  description="Provide a descriptive name for this budget. Names must be unique within an account."
                  errorText={showErrors ? nameError : null}
                >
                  <Input
                    value={name}
                    onChange={({ detail }) => (template === "monthly" ? setMonthlyName : setZeroName)(detail.value)}
                    invalid={Boolean(showErrors && nameError)}
                  />
                </FormField>
                {template === "monthly" && (
                  <FormField label="Enter your budgeted amount ($)" errorText={showErrors ? amountError : null}>
                    <Input
                      inputMode="decimal"
                      value={amount}
                      onChange={({ detail }) => setAmount(detail.value)}
                      placeholder="50.00"
                      invalid={Boolean(showErrors && amountError)}
                    />
                  </FormField>
                )}
                <FormField
                  label="Email recipients"
                  description="Specify the email recipients you want to notify when the threshold has exceeded. Separate email addresses with commas."
                  errorText={showErrors ? emailError : null}
                >
                  <Input
                    type="email"
                    value={emails}
                    onChange={({ detail }) => setEmails(detail.value)}
                    placeholder="team@example.com"
                    invalid={Boolean(showErrors && emailError)}
                  />
                </FormField>
                <Alert type="info">
                  {template === "monthly" ? (
                    <>
                      You will be notified via email when:
                      <ol>
                        <li>your actual spend reaches 85%</li>
                        <li>your actual spend reaches 100%</li>
                        <li>your forecasted spend is expected to reach 100%</li>
                      </ol>
                    </>
                  ) : (
                    "You will be notified via email when any spend above $0.01 is incurred."
                  )}
                </Alert>
                <Details
                  items={[
                    { label: "Budget scope", value: "All AWS services" },
                    { label: "Period", value: "Monthly" },
                    { label: "Start month", value: monthLabel(CURRENT_MONTH.id) },
                  ]}
                />
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

const nextId = (items: Array<{ id: number }>) => items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
const newAlert = (id: number, patch: Partial<AlertDraft> = {}): AlertDraft => ({
  id,
  threshold: "",
  thresholdType: "PERCENTAGE",
  trigger: "ACTUAL",
  emails: "",
  ...patch,
});

const PERIOD_OPTIONS = ["Daily", "Monthly", "Quarterly", "Annually"].map((value) => ({ value, label: value }));
const THRESHOLD_TYPE_OPTIONS = [
  { value: "PERCENTAGE", label: "% of budgeted amount" },
  { value: "ABSOLUTE_VALUE", label: "Absolute value" },
];
const TRIGGER_OPTIONS = [
  { value: "ACTUAL", label: "Actual" },
  { value: "FORECASTED", label: "Forecasted" },
];

/** The "Customize (advanced)" flow, also used to edit a budget. */
function BudgetWizard({
  sim,
  go,
  existing,
  onSubmit,
  onSetup,
}: {
  sim: BudgetsState;
  go: (view: View) => void;
  existing?: Budget;
  onSubmit: (input: BudgetInput) => string | null;
  onSetup?: (value: Setup) => void;
}) {
  const editing = Boolean(existing);
  const offset = editing ? 1 : 0;
  const [step, setStep] = useState(0);
  const [name, setName] = useState(existing?.name ?? "");
  const [period, setPeriod] = useState<BudgetPeriod>(existing?.period ?? "Monthly");
  const [renewal, setRenewal] = useState<"Recurring" | "Expiring">(existing?.renewal ?? "Recurring");
  const [startMonth, setStartMonth] = useState(existing?.startMonth ?? CURRENT_MONTH.id);
  const [amount, setAmount] = useState(existing ? existing.amount.toFixed(2) : "");
  const [alerts, setAlerts] = useState<AlertDraft[]>(() =>
    existing
      ? existing.alerts.map((alert, index) => newAlert(index + 1, { ...alert, threshold: String(alert.threshold), emails: alert.emails.join(", ") }))
      : [],
  );
  const [stepError, setStepError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancel = () => go(existing ? { name: "budget", budget: existing.name } : { name: "budgets" });
  const parsedAmount = parseAmount(amount) ?? 0;

  const input = (): BudgetInput => ({
    name,
    period,
    renewal,
    startMonth,
    amount,
    alerts: toAlerts(alerts).alerts,
    template: existing?.template ?? null,
  });

  function validate(current: number): string | null {
    const index = current + offset;
    if (index === 1) {
      return validateBudgetName(sim, name, existing?.name) ?? validateAmount(amount);
    }
    if (index === 2) {
      return toAlerts(alerts).error;
    }
    return null;
  }

  const updateAlert = (id: number, patch: Partial<AlertDraft>) =>
    setAlerts((current) => current.map((alert) => (alert.id === id ? { ...alert, ...patch } : alert)));

  const allSteps = [
    {
      title: "Choose budget type",
      content: (
        <SpaceBetween size="l">
          {onSetup && <BudgetSetupCard value="customize" onChange={onSetup} />}
          <Container header={<Header variant="h2">Budget types</Header>}>
            <FormField label="Budget type" stretch>
              <Tiles value="cost" onChange={() => undefined} ariaLabel="Budget type" columns={2} items={budgetTypeItems} />
            </FormField>
          </Container>
        </SpaceBetween>
      ),
    },
    {
      title: "Set your budget",
      content: (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Details</Header>}>
            <FormField
              label="Budget name"
              description="Provide a descriptive name for this budget. Names must be unique within an account. Up to 100 characters; : and \ aren't allowed."
            >
              <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="Monthly team budget" autoComplete={false} />
            </FormField>
          </Container>
          <Container header={<Header variant="h2">Set budget amount</Header>}>
            <SpaceBetween size="l">
              <ColumnLayout columns={2}>
                <FormField label="Period">
                  <Select
                    selectedOption={pick(PERIOD_OPTIONS, period)}
                    onChange={({ detail }) => setPeriod(detail.selectedOption.value as BudgetPeriod)}
                    options={PERIOD_OPTIONS}
                  />
                </FormField>
                <FormField label="Start month">
                  <Select
                    selectedOption={pick(START_MONTHS, startMonth)}
                    onChange={({ detail }) => setStartMonth(detail.selectedOption.value ?? CURRENT_MONTH.id)}
                    options={START_MONTHS}
                  />
                </FormField>
              </ColumnLayout>
              <FormField label="Renewal type" stretch>
                <Tiles
                  value={renewal}
                  onChange={({ detail }) => setRenewal(detail.value as "Recurring" | "Expiring")}
                  ariaLabel="Renewal type"
                  columns={2}
                  items={[
                    { value: "Recurring", label: "Recurring budget", description: "A recurring budget renews on the first day of every billing period." },
                    { value: "Expiring", label: "Expiring budget", description: "An expiring budget stops on the last day of the selected period." },
                  ]}
                />
              </FormField>
              <FormField label="Budgeting method" stretch>
                <Tiles
                  value="Fixed"
                  onChange={() => undefined}
                  ariaLabel="Budgeting method"
                  columns={3}
                  items={[
                    { value: "Fixed", label: "Fixed", description: "Create a budget to monitor the same amount every budgeting period." },
                    { value: "Planned", label: "Planned", description: "Set different amounts for each period.", disabled: true },
                    { value: "Auto", label: "Auto-adjusting", description: "Base the amount on past spending.", disabled: true },
                  ]}
                />
              </FormField>
              <FormField
                label="Enter your budgeted amount ($)"
                description={`Last month's cost (simulated): ${formatUsd(monthToDate(MONTHS[MONTHS.length - 2]))}`}
              >
                <Input inputMode="decimal" value={amount} onChange={({ detail }) => setAmount(detail.value)} placeholder="50.00" />
              </FormField>
            </SpaceBetween>
          </Container>
          <Container header={<Header variant="h2">Budget scope</Header>}>
            <FormField label="Scope options" stretch>
              <Tiles
                value="all"
                onChange={() => undefined}
                ariaLabel="Scope options"
                columns={1}
                items={[
                  {
                    value: "all",
                    label: "All AWS services (Recommended)",
                    description: "Track any cost incurred from any service for this account as part of the budget scope.",
                  },
                  {
                    value: "filter",
                    label: "Filter specific AWS cost dimensions",
                    description: "Choose specific dimensions to budget against, like services or tags.",
                    disabled: true,
                  },
                ]}
              />
            </FormField>
          </Container>
        </SpaceBetween>
      ),
    },
    {
      title: "Configure alerts",
      description: "Configure the thresholds for when to receive alerts. You can add up to 5 alert thresholds.",
      content: (
        <SpaceBetween size="l">
          {alerts.length === 0 && (
            <Alert type="info">This budget has no alerts. Without an alert, nobody is told when spending passes the budget.</Alert>
          )}
          {alerts.map((alert, index) => (
            <AlertThresholdCard
              key={alert.id}
              alert={alert}
              number={index + 1}
              budgetAmount={parsedAmount}
              onChange={(patch) => updateAlert(alert.id, patch)}
              onRemove={() => setAlerts((current) => current.filter((item) => item.id !== alert.id))}
            />
          ))}
          <Button iconName="add-plus" onClick={() => setAlerts((current) => [...current, newAlert(nextId(current))])} disabled={alerts.length >= 5}>
            Add an alert threshold
          </Button>
        </SpaceBetween>
      ),
    },
    {
      title: "Attach actions - optional",
      content: (
        <Container
          header={
            <Header
              variant="h2"
              description="Configure actions that run for you when an alert threshold is exceeded, such as applying an IAM policy or stopping EC2 instances."
            >
              Actions - optional
            </Header>
          }
        >
          <SpaceBetween size="s">
            <Box color="text-body-secondary">Budget actions aren&apos;t part of this lab.</Box>
            <Button disabled disabledReason={NOT_IN_LAB}>
              Add action
            </Button>
          </SpaceBetween>
        </Container>
      ),
    },
    {
      title: "Review",
      content: (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Step 1: Budget type</Header>}>
            <Details columns={2} items={[{ label: "Budget type", value: "Cost budget" }]} />
          </Container>
          <Container header={<Header variant="h2">Step 2: Set your budget</Header>}>
            <Details
              items={[
                { label: "Budget name", value: name.trim() },
                { label: "Period", value: period },
                { label: "Renewal type", value: renewal === "Recurring" ? "Recurring budget" : "Expiring budget" },
                { label: "Start month", value: monthLabel(startMonth) },
                { label: "Budgeting method", value: "Fixed" },
                { label: "Budgeted amount", value: formatUsd(parsedAmount) },
                { label: "Budget scope", value: "All AWS services" },
              ]}
            />
          </Container>
          <Container header={<Header variant="h2" counter={`(${alerts.length})`}>Step 3: Configure alerts</Header>}>
            <SpaceBetween size="xs">
              {alerts.length === 0 && <Box color="text-body-secondary">No alerts</Box>}
              {toAlerts(alerts).alerts.map((alert, index) => (
                <Box key={index} variant="p">
                  <Box variant="strong">Alert #{index + 1}:</Box> {alert.trigger === "ACTUAL" ? "Actual" : "Forecasted"} cost &gt;{" "}
                  {alert.thresholdType === "PERCENTAGE" ? `${alert.threshold}% (${formatUsd((parsedAmount * alert.threshold) / 100)})` : formatUsd(alert.threshold)}
                  {" · "}
                  {alert.emails.join(", ")}
                </Box>
              ))}
            </SpaceBetween>
          </Container>
          <Container header={<Header variant="h2">Step 4: Attach actions</Header>}>
            <Details columns={2} items={[{ label: "Actions", value: "None" }]} />
          </Container>
        </SpaceBetween>
      ),
    },
  ];
  const steps = allSteps.slice(offset);
  const last = step === steps.length - 1;
  const shownError = stepError ?? (last ? error : null);

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            billingCrumb(go),
            { label: "Budgets", onClick: () => go({ name: "budgets" }) },
            ...(existing ? [{ label: existing.name, onClick: cancel }, { label: "Edit budget" }] : [{ label: "Create budget" }]),
          ]}
        />
      }
    >
      <Wizard
        activeStepIndex={step}
        onNavigate={({ detail }) => {
          const target = detail.requestedStepIndex;
          const problem = target > step ? validate(step) : null;
          setStepError(problem);
          if (!problem) {
            setStep(target);
            window.scrollTo?.({ top: 0 });
          }
        }}
        onCancel={cancel}
        onSubmit={() => {
          const problem = validate(step);
          setStepError(problem);
          if (!problem) {
            setError(onSubmit(input()));
          }
        }}
        submitButtonText={editing ? "Save" : "Create budget"}
        i18nStrings={{
          stepNumberLabel: (number) => `Step ${number}`,
          collapsedStepsLabel: (number, count) => `Step ${number} of ${count}`,
          navigationAriaLabel: "Steps",
          errorIconAriaLabel: "Error",
          cancelButton: "Cancel",
          previousButton: "Previous",
          nextButton: "Next",
          optional: "optional",
        }}
        steps={steps.map((item, index) => ({ ...item, errorText: index === step ? shownError : undefined }))}
      />
    </ContentLayout>
  );
}

function AlertThresholdCard({
  alert,
  number,
  budgetAmount,
  onChange,
  onRemove,
}: {
  alert: AlertDraft;
  number: number;
  budgetAmount: number;
  onChange: (patch: Partial<AlertDraft>) => void;
  onRemove: () => void;
}) {
  const value = Number(alert.threshold);
  const valid = alert.threshold.trim() !== "" && !Number.isNaN(value);
  const dollars = alert.thresholdType === "PERCENTAGE" ? (budgetAmount * value) / 100 : value;
  return (
    <Container
      header={
        <Header
          variant="h2"
          actions={
            <Button iconName="remove" onClick={onRemove} ariaLabel={`Remove alert #${number}`}>
              Remove
            </Button>
          }
        >
          Alert #{number}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Box variant="h3">Set alert threshold</Box>
        <ColumnLayout columns={3}>
          <FormField label="Threshold">
            <Input inputMode="decimal" value={alert.threshold} onChange={({ detail }) => onChange({ threshold: detail.value })} placeholder="80" />
          </FormField>
          <FormField label="Threshold type">
            <Select
              selectedOption={pick(THRESHOLD_TYPE_OPTIONS, alert.thresholdType)}
              onChange={({ detail }) => onChange({ thresholdType: detail.selectedOption.value as ThresholdType })}
              options={THRESHOLD_TYPE_OPTIONS}
            />
          </FormField>
          <FormField label="Trigger">
            <Select
              selectedOption={pick(TRIGGER_OPTIONS, alert.trigger)}
              onChange={({ detail }) => onChange({ trigger: detail.selectedOption.value as AlertTrigger })}
              options={TRIGGER_OPTIONS}
            />
          </FormField>
        </ColumnLayout>
        {valid && (
          <Alert type="info">
            Summary: When your {alert.trigger === "ACTUAL" ? "actual" : "forecasted"} cost is greater than{" "}
            {alert.thresholdType === "PERCENTAGE" ? `${value.toFixed(2)}% (${formatUsd(dollars)})` : formatUsd(dollars)} of your budgeted
            amount ({formatUsd(budgetAmount)}), the alert threshold will be triggered.
          </Alert>
        )}
        <Box variant="h3">Notification preferences - Optional</Box>
        <FormField
          label="Email recipients"
          description="Specify the email recipients you want to notify when the threshold has exceeded. Separate email addresses with commas."
        >
          <Input type="email" value={alert.emails} onChange={({ detail }) => onChange({ emails: detail.value })} placeholder="team@example.com" />
        </FormField>
        <ColumnLayout columns={2}>
          <Checkbox checked={false} disabled description={`${NOT_IN_LAB}.`}>
            Amazon SNS Alerts
          </Checkbox>
          <Checkbox checked={false} disabled description={`${NOT_IN_LAB}.`}>
            AWS Chatbot Alerts
          </Checkbox>
        </ColumnLayout>
      </SpaceBetween>
    </Container>
  );
}

/* ---------------------------------------------------------------------- */
/* Cost allocation tags                                                   */
/* ---------------------------------------------------------------------- */

function CostTagsView({
  sim,
  onActivate,
  onDeactivate,
}: {
  sim: BudgetsState;
  onActivate: (keys: string[]) => void;
  onDeactivate: (keys: string[]) => string | null;
}) {
  const [tab, setTab] = useState("user");
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const keys = userTagKeys(sim);
  const chosen = selected.filter((key) => keys.includes(key));
  const rows = keys.filter((key) => key.toLowerCase().includes(query.trim().toLowerCase())).map((key) => ({ key }));

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          info={info}
          description="Activate tags so you can track your costs by them in Cost Explorer and your cost and usage reports. A tag key appears here once a resource uses it."
        >
          Cost allocation tags
        </Header>
      }
    >
      <Tabs
        ariaLabel="Cost allocation tag types"
        activeTabId={tab}
        onChange={({ detail }) => setTab(detail.activeTabId)}
        tabs={[
          {
            id: "user",
            label: "User-defined cost allocation tags",
            content: (
              <Table
                variant="container"
                items={rows}
                trackBy="key"
                selectionType="multi"
                selectedItems={rows.filter((row) => chosen.includes(row.key))}
                onSelectionChange={({ detail }) => setSelected(detail.selectedItems.map((row) => row.key))}
                ariaLabels={{
                  selectionGroupLabel: "Tag selection",
                  allItemsSelectionLabel: () => "Select all tags",
                  itemSelectionLabel: (_, row) => `Select ${row.key}`,
                  tableLabel: "User-defined cost allocation tags",
                }}
                header={
                  <Header
                    variant="h2"
                    counter={`(${keys.length})`}
                    actions={
                      <SpaceBetween direction="horizontal" size="xs">
                        <Button iconName="refresh" ariaLabel="Refresh tags" onClick={() => setQuery((value) => value)} />
                        <Button
                          disabled={chosen.length === 0}
                          onClick={() => {
                            onDeactivate(chosen);
                            setSelected([]);
                          }}
                        >
                          Deactivate
                        </Button>
                        <Button
                          variant="primary"
                          disabled={chosen.length === 0}
                          onClick={() => {
                            onActivate(chosen);
                            setSelected([]);
                          }}
                        >
                          Activate
                        </Button>
                      </SpaceBetween>
                    }
                  >
                    User-defined cost allocation tags
                  </Header>
                }
                filter={
                  <TextFilter
                    filteringText={query}
                    onChange={({ detail }) => setQuery(detail.filteringText)}
                    filteringPlaceholder="Search tags"
                    filteringAriaLabel="Search tags"
                    countText={query ? `${rows.length} match${rows.length === 1 ? "" : "es"}` : undefined}
                  />
                }
                pagination={pagination}
                columnDefinitions={[
                  { id: "key", header: "Tag key", isRowHeader: true, cell: (row) => row.key },
                  {
                    id: "status",
                    header: "Status",
                    cell: (row) => (isTagActive(sim, row.key) ? <Status tone="ok">Active</Status> : <Status tone="stopped">Inactive</Status>),
                  },
                  {
                    id: "updated",
                    header: "Last updated date",
                    cell: (row) => (sim.costTags[row.key]?.updatedAt ? formatDate(sim.costTags[row.key].updatedAt!) : "-"),
                  },
                ]}
                empty={
                  keys.length === 0 ? (
                    <EmptyState title="No tags" body="No resources have user-defined tags yet. Tag resources in Tag Editor first." />
                  ) : (
                    <Box textAlign="center" color="inherit">
                      No tags match &quot;{query}&quot;.
                    </Box>
                  )
                }
              />
            ),
          },
          {
            id: "aws",
            label: "AWS-generated cost allocation tags",
            content: (
              <Table
                variant="container"
                items={["aws:createdBy", "aws:cloudformation:stack-name"].map((key) => ({ key }))}
                trackBy="key"
                ariaLabels={{ tableLabel: "AWS-generated cost allocation tags" }}
                header={
                  <Header variant="h2" description="AWS creates these tags for you. They aren't part of this lab.">
                    AWS-generated cost allocation tags
                  </Header>
                }
                columnDefinitions={[
                  { id: "key", header: "Tag key", isRowHeader: true, cell: (row) => row.key },
                  { id: "status", header: "Status", cell: () => <Status tone="stopped">Inactive</Status> },
                  { id: "updated", header: "Last updated date", cell: () => "-" },
                ]}
              />
            ),
          },
        ]}
      />
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Cost Explorer                                                          */
/* ---------------------------------------------------------------------- */

function CostChart({ report, title }: { report: CostReport; title: string }) {
  return (
    <BarChart
      series={report.groups.map((group) => ({
        title: group.name,
        type: "bar" as const,
        data: report.periods.map((period, index) => ({ x: period, y: group.values[index] })),
      }))}
      xDomain={report.periods}
      xScaleType="categorical"
      stackedBars
      hideFilter
      height={220}
      ariaLabel={title}
      xTitle="Period"
      yTitle="Costs ($)"
      yTickFormatter={(value) => `$${value}`}
      i18nStrings={{ legendAriaLabel: "Chart legend", chartAriaRoleDescription: "bar chart" }}
      empty={
        <Box textAlign="center" color="inherit">
          No costs for this period.
        </Box>
      }
    />
  );
}

const DATE_RANGE_OPTIONS = [
  { value: "last-3-months", label: "Past 3 months (Apr - Jun 2026)" },
  { value: "month-to-date", label: "Month to date (Jun 2026)" },
];
const GRANULARITY_OPTIONS = [
  { value: "Monthly", label: "Monthly" },
  { value: "Daily", label: "Daily" },
];
const DIMENSION_OPTIONS = ["Service", "Linked account", "Region", "Usage type", "Tag"].map((value) => ({ value, label: value }));

function CostExplorerView({
  sim,
  onChange,
  go,
}: {
  sim: BudgetsState;
  onChange: (params: ReportParameters) => string | null;
  go: (view: View) => void;
}) {
  const [draft, setDraft] = useState<ReportParameters>(sim.report);
  const [error, setError] = useState<string | null>(null);
  const report = costReport(sim);
  const activeKeys = userTagKeys(sim).filter((key) => isTagActive(sim, key));
  const tagOptions = activeKeys.map((key) => ({ value: key, label: key }));

  function update(patch: Partial<ReportParameters>) {
    const next = { ...draft, ...patch };
    if (patch.groupBy && patch.groupBy !== "Tag") {
      next.tagKey = null;
    }
    setDraft(next);
    if (next.groupBy === "Tag" && !next.tagKey) {
      setError(null);
      return;
    }
    setError(onChange(next));
  }

  const groupLabel = sim.report.groupBy === "Tag" ? `Tag: ${sim.report.tagKey}` : sim.report.groupBy;
  const rangeLabel = sim.report.dateRange === "month-to-date" ? `Jun 1 - ${TODAY_LABEL}` : `Apr 1, 2026 - ${TODAY_LABEL}`;
  const breakdownRows = [
    { name: "Total costs", total: report.total, values: report.totals, isTotal: true },
    ...report.groups.map((group) => ({ name: group.name, total: group.total, values: group.values, isTotal: false })),
  ];
  const amount = (row: { isTotal: boolean }, value: number) =>
    row.isTotal ? <Box fontWeight="bold">{value.toFixed(2)}</Box> : value.toFixed(2);

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[billingCrumb(go), { label: "Cost Explorer" }]} />}
      header={
        <Header variant="h1" info={info} description="Simulated costs for this account. * The current month is month to date.">
          Cost and usage
        </Header>
      }
    >
      <Grid gridDefinition={[{ colspan: { default: 12, l: 8, xl: 9 } }, { colspan: { default: 12, l: 4, xl: 3 } }]}>
        <SpaceBetween size="l">
          <Container
            header={
              <Header variant="h2" description={`${rangeLabel} · ${sim.report.granularity} · Group by: ${groupLabel} · Simulated`}>
                Costs ($)
              </Header>
            }
          >
            <CostChart report={report} title={`Simulated costs grouped by ${groupLabel}`} />
          </Container>
          <Table
            variant="container"
            items={breakdownRows}
            trackBy="name"
            ariaLabels={{ tableLabel: "Cost and usage breakdown" }}
            header={<Header variant="h2">Cost and usage breakdown</Header>}
            columnDefinitions={[
              {
                id: "group",
                header: groupLabel,
                isRowHeader: true,
                cell: (row) => (row.isTotal ? <Box fontWeight="bold">{row.name}</Box> : row.name),
              },
              { id: "total", header: "Total costs ($)", cell: (row) => amount(row, row.total) },
              ...report.periods.map((period, index) => ({
                id: `period-${index}`,
                header: period,
                cell: (row: (typeof breakdownRows)[number]) => amount(row, row.values[index]),
              })),
            ]}
          />
          {sim.report.groupBy === "Tag" && sim.report.dateRange === "last-3-months" && (
            <Alert type="info">
              Costs from before the tag was activated show as &quot;No tag key: {sim.report.tagKey}&quot;. Usage that can&apos;t be
              tagged, like CloudWatch metrics, also shows there.
            </Alert>
          )}
        </SpaceBetween>
        <Container header={<Header variant="h2">Report parameters</Header>}>
          <SpaceBetween size="l">
            <FormField label="Date range">
              <Select
                selectedOption={pick(DATE_RANGE_OPTIONS, draft.dateRange)}
                onChange={({ detail }) => update({ dateRange: detail.selectedOption.value as ReportParameters["dateRange"] })}
                options={DATE_RANGE_OPTIONS}
              />
            </FormField>
            <FormField label="Granularity">
              <Select
                selectedOption={pick(GRANULARITY_OPTIONS, draft.granularity)}
                onChange={({ detail }) => update({ granularity: detail.selectedOption.value as ReportParameters["granularity"] })}
                options={GRANULARITY_OPTIONS}
              />
            </FormField>
            <SpaceBetween size="s">
              <Box variant="h3">Group by</Box>
              <FormField label="Dimension">
                <Select
                  selectedOption={pick(DIMENSION_OPTIONS, draft.groupBy)}
                  onChange={({ detail }) => update({ groupBy: detail.selectedOption.value as GroupByDimension })}
                  options={DIMENSION_OPTIONS}
                />
              </FormField>
              {draft.groupBy === "Tag" &&
                (activeKeys.length === 0 ? (
                  <Alert type="warning">No active cost allocation tags. Activate a tag in Cost allocation tags to group by it.</Alert>
                ) : (
                  <FormField label="Tag">
                    <Select
                      selectedOption={pick(tagOptions, draft.tagKey)}
                      onChange={({ detail }) => update({ tagKey: detail.selectedOption.value || null })}
                      options={tagOptions}
                      placeholder="Choose a tag key"
                    />
                  </FormField>
                ))}
            </SpaceBetween>
            <SpaceBetween size="xxs">
              <Box variant="h3" color="text-status-inactive">
                Filters
              </Box>
              <Box variant="small" color="text-status-inactive">
                {NOT_IN_LAB}.
              </Box>
            </SpaceBetween>
            {error && <Alert type="error">{error}</Alert>}
          </SpaceBetween>
        </Container>
      </Grid>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Tag Editor                                                             */
/* ---------------------------------------------------------------------- */

const tagEditorCrumbs = (extra: Array<{ label: string; onClick?: () => void }>) => [{ label: "Resource Groups & Tag Editor" }, ...extra];

const REGION_OPTIONS = [
  { value: "us-east-1", label: "US East (N. Virginia) us-east-1" },
  { value: "us-east-2", label: "US East (Ohio) us-east-2" },
  { value: "us-west-2", label: "US West (Oregon) us-west-2" },
  { value: "eu-west-1", label: "Europe (Ireland) eu-west-1" },
];
const RESOURCE_TYPE_OPTIONS = [{ value: "all", label: "All supported resource types" }, ...RESOURCE_TYPES.map((type) => ({ value: type, label: type }))];

function TagEditorView({
  sim,
  search,
  onSearch,
  onManage,
}: {
  sim: BudgetsState;
  search: ResourceSearch | null;
  onSearch: (query: ResourceSearch) => void;
  onManage: (ids: string[]) => void;
}) {
  const [region, setRegion] = useState(search?.region ?? REGION);
  const [resourceType, setResourceType] = useState(search?.resourceType ?? "all");
  const [tagKey, setTagKey] = useState(search?.tagKey ?? "");
  const [tagValue, setTagValue] = useState(search?.tagValue ?? "");
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const results = search ? searchResources(sim, search) : null;
  const needle = query.trim().toLowerCase();
  const rows = (results ?? []).filter(
    (resource) => resource.id.toLowerCase().includes(needle) || (resource.tags.Name ?? "").toLowerCase().includes(needle),
  );

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={tagEditorCrumbs([{ label: "Tag Editor" }])} />}
      header={
        <Header variant="h1" info={info} description="Find resources and add, edit or remove tags on many resources at once.">
          Tag Editor
        </Header>
      }
    >
      <SpaceBetween size="l">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setSelected([]);
            onSearch({ region, resourceType, tagKey, tagValue });
          }}
        >
          <Container
            header={
              <Header variant="h2" description="You can search for resources that you want to tag by Region, resource type and existing tags.">
                Find resources to tag
              </Header>
            }
          >
            <SpaceBetween size="l">
              <ColumnLayout columns={2}>
                <FormField label="Regions">
                  <Select
                    selectedOption={pick(REGION_OPTIONS, region)}
                    onChange={({ detail }) => setRegion(detail.selectedOption.value ?? REGION)}
                    options={REGION_OPTIONS}
                  />
                </FormField>
                <FormField label="Resource types">
                  <Select
                    selectedOption={pick(RESOURCE_TYPE_OPTIONS, resourceType)}
                    onChange={({ detail }) => setResourceType(detail.selectedOption.value ?? "all")}
                    options={RESOURCE_TYPE_OPTIONS}
                  />
                </FormField>
                <FormField label="Tags - optional" description="Tag key">
                  <Input value={tagKey} onChange={({ detail }) => setTagKey(detail.value)} placeholder="Enter tag key" />
                </FormField>
                <FormField label="Tag value - optional" description="Leave empty to match any value">
                  <Input value={tagValue} onChange={({ detail }) => setTagValue(detail.value)} placeholder="Enter tag value" />
                </FormField>
              </ColumnLayout>
              <Button variant="primary">Search resources</Button>
            </SpaceBetween>
          </Container>
        </form>
        {results && (
          <SpaceBetween size="xs">
            <Table
              variant="container"
              items={rows}
              trackBy="id"
              selectionType="multi"
              selectedItems={rows.filter((resource) => selected.includes(resource.id))}
              onSelectionChange={({ detail }) => setSelected(detail.selectedItems.map((resource) => resource.id))}
              ariaLabels={{
                selectionGroupLabel: "Resource selection",
                allItemsSelectionLabel: () => "Select all resources",
                itemSelectionLabel: (_, resource) => `Select ${resource.id}`,
                tableLabel: "Resource search results",
              }}
              header={
                <Header
                  variant="h2"
                  counter={selected.length > 0 ? `(${selected.length}/${results.length})` : `(${results.length})`}
                  actions={
                    <SpaceBetween direction="horizontal" size="xs">
                      <Button disabled disabledReason={NOT_IN_LAB}>
                        Export resources to CSV
                      </Button>
                      <Button variant="primary" disabled={selected.length === 0} onClick={() => onManage(selected)}>
                        Manage tags of selected resources
                      </Button>
                    </SpaceBetween>
                  }
                >
                  Resource search results
                </Header>
              }
              filter={
                <TextFilter
                  filteringText={query}
                  onChange={({ detail }) => setQuery(detail.filteringText)}
                  filteringPlaceholder="Filter resources"
                  filteringAriaLabel="Filter resources"
                  countText={query ? `${rows.length} match${rows.length === 1 ? "" : "es"}` : undefined}
                />
              }
              pagination={pagination}
              columnDefinitions={[
                { id: "id", header: "Identifier", isRowHeader: true, cell: (resource) => <Box variant="code">{resource.id}</Box> },
                { id: "name", header: "Tag: Name", cell: (resource) => resource.tags.Name ?? "(not tagged)" },
                { id: "service", header: "Service", cell: (resource) => resource.service },
                { id: "type", header: "Type", cell: (resource) => resource.type },
                { id: "region", header: "Region", cell: (resource) => resource.region },
              ]}
              empty={
                results.length === 0 ? (
                  <EmptyState title="No resources found" body="No resources match your search. Check the Region and resource type." />
                ) : (
                  <Box textAlign="center" color="inherit">
                    No resources match &quot;{query}&quot;.
                  </Box>
                )
              }
            />
            <Box variant="small" color="text-body-secondary">
              {selected.length} of {results.length} resources selected.
            </Box>
          </SpaceBetween>
        )}
      </SpaceBetween>
    </ContentLayout>
  );
}

interface TagRow {
  id: number;
  key: string;
  value: string;
  existing: boolean;
  /** The selected resources have different values for this key. */
  mixed: boolean;
  removed: boolean;
}

function ManageTagsView({
  sim,
  ids,
  go,
  onApply,
}: {
  sim: BudgetsState;
  ids: string[];
  go: (view: View) => void;
  onApply: (changes: TagChanges) => string | null;
}) {
  const resources = sim.resources.filter((resource) => ids.includes(resource.id));
  const [rows, setRows] = useState<TagRow[]>(() => {
    const keys = [...new Set(resources.flatMap((resource) => Object.keys(resource.tags)))];
    return keys.map((key, index) => {
      const values = new Set(resources.map((resource) => resource.tags[key]));
      const shared = values.size === 1 && resources.every((resource) => key in resource.tags);
      return { id: index + 1, key, value: shared ? [...values][0] : "", existing: true, mixed: !shared, removed: false };
    });
  });
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const back = () => go({ name: "tag-editor" });

  const live = rows.filter((row) => !row.removed);
  const changes: TagChanges = {
    set: live
      .filter((row) => !row.existing || !row.mixed || row.value !== "")
      .map((row) => ({ key: row.key, value: row.existing && row.mixed && row.value === "" ? null : row.value })),
    remove: rows.filter((row) => row.removed && row.existing).map((row) => row.key),
  };
  const update = (id: number, patch: Partial<TagRow>) => setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={tagEditorCrumbs([{ label: "Tag Editor", onClick: back }, { label: "Manage tags" }])} />}
      header={<Header variant="h1">Manage tags of selected resources</Header>}
    >
      <Form
        errorText={error}
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={back}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const problem = validateTags(live.map((row) => ({ key: row.key, value: row.value })));
                setError(problem);
                if (!problem) {
                  setReviewing(true);
                }
              }}
            >
              Review and apply tag changes
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <Table
            variant="container"
            items={resources}
            trackBy="id"
            ariaLabels={{ tableLabel: "Selected resources" }}
            header={
              <Header variant="h2" counter={`(${resources.length})`}>
                Selected resources
              </Header>
            }
            columnDefinitions={[
              { id: "id", header: "Identifier", isRowHeader: true, cell: (resource) => <Box variant="code">{resource.id}</Box> },
              { id: "type", header: "Type", cell: (resource) => resource.resourceType },
              {
                id: "tags",
                header: "Tags",
                cell: (resource) =>
                  Object.entries(resource.tags)
                    .map(([key, value]) => `${key}: ${value}`)
                    .join(", ") || "-",
              },
            ]}
          />
          <Container
            header={
              <Header variant="h2" description="Changes apply to every selected resource. Tag keys and values are case-sensitive.">
                Edit tags of all selected resources
              </Header>
            }
          >
            <AttributeEditor
              items={live}
              addButtonText="Add tag"
              removeButtonText="Remove tag"
              removeButtonAriaLabel={(row) => `Remove tag ${row.key || live.indexOf(row) + 1}`}
              onAddButtonClick={() =>
                setRows((current) => [...current, { id: nextId(current), key: "", value: "", existing: false, mixed: false, removed: false }])
              }
              onRemoveButtonClick={({ detail }) => update(live[detail.itemIndex].id, { removed: true })}
              empty="No tags. Choose Add tag."
              definition={[
                {
                  label: "Tag key",
                  control: (row) => (
                    <Input value={row.key} readOnly={row.existing} onChange={({ detail }) => update(row.id, { key: detail.value })} placeholder="Enter key" />
                  ),
                },
                {
                  label: "Tag value",
                  control: (row) => (
                    <Input
                      value={row.value}
                      onChange={({ detail }) => update(row.id, { value: detail.value })}
                      placeholder={row.mixed ? "Multiple values (unchanged)" : "Enter value"}
                    />
                  ),
                },
              ]}
            />
          </Container>
        </SpaceBetween>
      </Form>
      {reviewing && (
        <Modal
          visible
          header="Apply tag changes to all selected resources?"
          onDismiss={() => setReviewing(false)}
          closeAriaLabel="Close dialog"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setReviewing(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    const problem = onApply(changes);
                    if (problem) {
                      setError(problem);
                      setReviewing(false);
                    }
                  }}
                >
                  Apply changes to all selected
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="s">
            <Box variant="p">
              These changes apply to {resources.length} resource{resources.length === 1 ? "" : "s"}.
            </Box>
            <ul>
              {changes.set
                .filter((tag) => tag.value !== null)
                .map((tag) => (
                  <li key={`set-${tag.key}`}>
                    Add or update tag <Box variant="code">{tag.key.trim()}</Box> = <Box variant="code">{tag.value?.trim() || "(empty)"}</Box>
                  </li>
                ))}
              {changes.remove.map((key) => (
                <li key={`remove-${key}`}>
                  Remove tag <Box variant="code">{key}</Box>
                </li>
              ))}
              {changes.set.every((tag) => tag.value === null) && changes.remove.length === 0 && <li>No changes</li>}
            </ul>
            <Badge>Simulated</Badge>
          </SpaceBetween>
        </Modal>
      )}
    </ContentLayout>
  );
}
