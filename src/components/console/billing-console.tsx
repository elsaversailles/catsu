"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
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
import type { NavGroup } from "./console-shell";
import { ConfirmDialog, Modal } from "./dialogs";
import { PlusIcon, TagIcon, TrashIcon, WalletGlyph } from "./icons";
import {
  AwsWizard,
  Checkbox,
  DataTable,
  DetailsCard,
  LabConsoleFrame,
  nowIso,
  PageHeading,
  RadioCards,
  RefreshButton,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  useConsole,
} from "./kit";
import { Breadcrumbs, FormSection } from "./page-parts";
import { Alert, Button, Card, Field, KeyValue, StatusPill, TextInput } from "./ui";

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

export function BillingConsole() {
  const [sim, setSim] = useState<BudgetsState>(createInitialBudgetsState);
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
        <BudgetDetailView
          budget={budget}
          go={go}
          onDelete={() => setDialog({ kind: "delete-budget", budget: budget.name })}
        />
      ) : (
        <Alert kind="error">The budget no longer exists.</Alert>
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
        <Alert kind="error">The budget no longer exists.</Alert>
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
      content = (
        <TagEditorView
          sim={sim}
          search={search}
          onSearch={setSearch}
          onManage={(ids) => go({ name: "manage-tags", ids })}
        />
      );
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
    <LabConsoleFrame
      labId="budget-alerts"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel="Billing and Cost Management"
      productIcon={<WalletGlyph width={14} height={14} />}
      navTitle="Billing and Cost Management"
      regionLabel="Global"
      navGroups={navGroups}
      resources={() => budgetsProjectResources(sim)}
    >
      {content}

      {dialog?.kind === "delete-budget" && (
        <ConfirmDialog
          title={`Delete ${dialog.budget}?`}
          description={<p>Deleting the budget also deletes its alerts. Spending isn&apos;t affected.</p>}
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
          title="Activate cost allocation tags"
          onClose={() => setDialog(null)}
          footer={
            <>
              <Button onClick={() => setDialog(null)}>Cancel</Button>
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
            </>
          }
        >
          <div className="space-y-2 text-[13.5px] leading-6 text-[#334a68]">
            <p>
              Activate {dialog.keys.length} tag key{dialog.keys.length === 1 ? "" : "s"}:{" "}
              <span className="font-semibold">{dialog.keys.join(", ")}</span>
            </p>
            <p>
              It can take up to 24 hours for tags to activate and appear in Cost Explorer and your cost and usage reports.
              Tags only label costs from the time they&apos;re activated.
            </p>
            <p className="text-[12.5px] text-[#536780]">In this simulation, activation happens immediately.</p>
          </div>
        </Modal>
      )}
    </LabConsoleFrame>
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
  return (
    <div>
      <PageHeading title="Home" description={`Simulated costs for account ${ACCOUNT_ID}. Data through ${TODAY_LABEL}.`} />
      <Card title="Cost summary" description="Simulated costs, in US dollars" className="mb-4">
        <dl className="grid grid-cols-2 gap-4 border-t border-[#eef2f7] px-5 py-4 lg:grid-cols-4">
          <KeyValue label="Month-to-date cost">
            <span className="text-[22px] font-bold">{formatUsd(monthToDate())}</span>
          </KeyValue>
          <KeyValue label="Last month's cost for same time period">
            <span className="text-[22px] font-bold">{formatUsd(lastMonthSamePeriod)}</span>
          </KeyValue>
          <KeyValue label="Total forecasted cost for current month">
            <span className="text-[22px] font-bold">{formatUsd(forecastMonth())}</span>
          </KeyValue>
          <KeyValue label="Last month's total cost">
            <span className="text-[22px] font-bold">{formatUsd(monthToDate(lastMonth))}</span>
          </KeyValue>
        </dl>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Cost breakdown"
          description={`Month to date by service (${CURRENT_MONTH.label}, simulated)`}
          actions={<Button onClick={() => go({ name: "cost-explorer" })}>Analyze your costs in Cost Explorer</Button>}
        >
          <ul className="divide-y divide-[#eef2f7] border-t border-[#eef2f7]">
            {services.map((item) => (
              <li key={item.service} className="flex justify-between px-5 py-2.5 text-[13px]">
                <span>{item.service}</span>
                <span className="font-mono">{formatUsd(item.cost)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card
          title="Budgets"
          description="Track spending against an amount and get alerts."
          actions={<Button onClick={() => go({ name: "budgets" })}>View all budgets</Button>}
        >
          <div className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#334a68]">
            {sim.budgets.length === 0 ? (
              <>
                <p>You don&apos;t have any budgets. Nothing warns the team if spending grows.</p>
                <Button variant="primary" className="mt-3" onClick={() => go({ name: "create-budget" })}>
                  Create a budget
                </Button>
              </>
            ) : (
              <ul className="space-y-1.5">
                {sim.budgets.map((budget) => (
                  <li key={budget.name} className="flex justify-between gap-3">
                    <RowLink onClick={() => go({ name: "budget", budget: budget.name })}>{budget.name}</RowLink>
                    <span>
                      {formatUsd(amountUsed(budget))} of {formatUsd(budget.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Budgets                                                                */
/* ---------------------------------------------------------------------- */

function thresholdStatus(budget: Budget): ReactNode {
  const exceeded = budget.alerts.filter((alert) => alertExceeded(budget, alert)).length;
  if (budget.alerts.length === 0) {
    return <span className="text-[#536780]">-</span>;
  }
  return exceeded ? (
    <StatusIndicator tone="error">Exceeded ({exceeded})</StatusIndicator>
  ) : (
    <StatusIndicator tone="ok">OK</StatusIndicator>
  );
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
  return (
    <div>
      <Breadcrumbs items={[billingCrumb(go), { label: "Budgets" }]} />
      <PageHeading title="Budgets" info description="Set custom budgets to track your costs and usage, and get alerts when you exceed or are forecasted to exceed your thresholds." />
      <DataTable
        label="Budgets"
        title="Budgets"
        rows={sim.budgets}
        rowKey={(budget) => budget.name}
        selectable
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Find budgets by name"
        minWidth={900}
        actions={
          <>
            <RefreshButton />
            <Button disabled={selected.length === 0} onClick={() => onDelete(selected[0])}>
              Delete
            </Button>
            <Button variant="primary" onClick={() => go({ name: "create-budget" })}>
              Create budget
            </Button>
          </>
        }
        emptyTitle="No budgets"
        emptyBody="You don't have any budgets yet. Create a budget to get alerts before costs grow."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "create-budget" })}>
            Create budget
          </Button>
        }
        columns={[
          { header: "Name", text: (budget) => budget.name, cell: (budget) => <RowLink onClick={() => go({ name: "budget", budget: budget.name })}>{budget.name}</RowLink> },
          { header: "Thresholds", cell: thresholdStatus },
          { header: "Budget", cell: (budget) => formatUsd(budget.amount) },
          { header: "Amount used", cell: (budget) => formatUsd(amountUsed(budget)) },
          { header: "Forecasted amount", cell: (budget) => formatUsd(forecastedAmount(budget)) },
          { header: "Current vs. budgeted", cell: (budget) => percent(amountUsed(budget), budget.amount) },
          { header: "Forecasted vs. budgeted", cell: (budget) => percent(forecastedAmount(budget), budget.amount) },
        ]}
      />
      <p className="mt-2 text-[12px] text-[#536780]">Amounts are simulated.</p>
    </div>
  );
}

function BudgetDetailView({ budget, go, onDelete }: { budget: Budget; go: (view: View) => void; onDelete: () => void }) {
  const [tab, setTab] = useState<"alerts" | "history" | "actions">("alerts");
  const used = amountUsed(budget);
  const forecast = forecastedAmount(budget);
  return (
    <div>
      <Breadcrumbs items={[billingCrumb(go), { label: "Budgets", onClick: () => go({ name: "budgets" }) }, { label: budget.name }]} />
      <PageHeading
        title={budget.name}
        actions={
          <>
            <Button onClick={onDelete}>Delete</Button>
            <Button variant="primary" onClick={() => go({ name: "edit-budget", budget: budget.name })}>
              Edit
            </Button>
          </>
        }
      />
      <DetailsCard
        title="Details"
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
      <Tabs
        label="Budget details"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "alerts", label: "Alerts" },
          { id: "history", label: "Budget history", disabled: true },
          { id: "actions", label: "Budget actions", disabled: true },
        ]}
      />
      <DataTable
        label="Alerts"
        title="Alerts"
        description="Alerts send an email when actual or forecasted spend passes a threshold. A budget doesn't stop spending."
        rows={budget.alerts.map((alert, index) => ({ ...alert, index }))}
        rowKey={(alert) => String(alert.index)}
        actions={<Button onClick={() => go({ name: "edit-budget", budget: budget.name })}>Edit</Button>}
        emptyTitle="No alerts"
        emptyBody="This budget doesn't send any alerts. Edit the budget to add an alert threshold."
        columns={[
          {
            header: "Threshold",
            cell: (alert) =>
              alert.thresholdType === "PERCENTAGE"
                ? `${alert.threshold}% of budgeted amount (${formatUsd(alertAmount(budget, alert))})`
                : `${formatUsd(alert.threshold)} absolute value`,
          },
          { header: "Trigger", cell: (alert) => (alert.trigger === "ACTUAL" ? "Actual" : "Forecasted") },
          {
            header: "Status",
            cell: (alert) =>
              alertExceeded(budget, alert) ? <StatusIndicator tone="error">Exceeded</StatusIndicator> : <StatusIndicator tone="ok">OK</StatusIndicator>,
          },
          { header: "Email recipients", cell: (alert) => alert.emails.join(", ") },
        ]}
      />
    </div>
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

const budgetTypeOptions = [
  {
    value: "cost",
    label: "Cost budget",
    badge: "Recommended",
    description: "Monitor your costs against a specified dollar amount and receive alerts when your user-defined thresholds are met.",
  },
  { value: "usage", label: "Usage budget", description: "Monitor your usage of one or more specified usage types or usage type groups.", disabled: true },
  { value: "savings", label: "Savings Plans budget", description: "Track the utilization or coverage of your Savings Plans.", disabled: true },
  { value: "reservation", label: "Reservation budget", description: "Track the utilization or coverage of your reservations.", disabled: true },
];

function BudgetSetupCard({ value, onChange }: { value: "template" | "customize"; onChange: (value: "template" | "customize") => void }) {
  return (
    <Card title="Budget setup">
      <div className="border-t border-[#eef2f7] px-5 py-4">
        <RadioCards
          legend="Choose an option"
          name="budget-setup"
          value={value}
          onChange={onChange}
          options={[
            {
              value: "template",
              label: "Use a template (simplified)",
              description: "Use the recommended configurations. You can change some configuration options after the budget is created.",
            },
            {
              value: "customize",
              label: "Customize (advanced)",
              description: "Customize a budget to set parameters specific to your use case. You can customize the time period, the start month, and specific accounts.",
            },
          ]}
        />
      </div>
    </Card>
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
  const [setup, setSetup] = useState<"template" | "customize">("template");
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
  onSetup: (value: "template" | "customize") => void;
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
      <Breadcrumbs items={[billingCrumb(go), { label: "Budgets", onClick: cancel }, { label: "Create budget" }]} />
      <PageHeading title="Choose budget type" info />
      <div className="space-y-4">
        <BudgetSetupCard value="template" onChange={onSetup} />
        <Card title="Templates - new" description="Choose a template that best matches your use case.">
          <div className="border-t border-[#eef2f7] px-5 py-4">
            <RadioCards
              legend="Templates"
              name="budget-template"
              value={template}
              onChange={(value) => setTemplate(value as "zero" | "monthly")}
              options={[
                { value: "zero", label: "Zero spend budget", description: "Create a budget that notifies you once your spending exceeds $0.01, which is above the AWS Free Tier limits." },
                { value: "monthly", label: "Monthly cost budget", description: "Create a monthly budget that notifies you if you exceed, or are forecasted to exceed, the budget amount." },
                { value: "sp" as "zero", label: "Daily Savings Plans coverage budget", description: "Create a coverage budget for your Savings Plans that notifies you when you fall below the defined target.", disabled: true },
                { value: "ri" as "zero", label: "Daily reservation utilization budget", description: "Create a utilization budget for your reservations that notifies you when you fall below the defined target.", disabled: true },
              ]}
            />
          </div>
        </Card>
        <FormSection title={template === "monthly" ? "Monthly cost budget - Template" : "Zero spend budget - Template"}>
          <Field
            id="template-name"
            label="Budget name"
            description="Provide a descriptive name for this budget. Names must be unique within an account."
            error={showErrors ? nameError : null}
          >
            <TextInput
              id="template-name"
              value={name}
              onChange={(event) => (template === "monthly" ? setMonthlyName : setZeroName)(event.target.value)}
              aria-invalid={Boolean(showErrors && nameError)}
            />
          </Field>
          {template === "monthly" && (
            <Field id="template-amount" label="Enter your budgeted amount ($)" error={showErrors ? amountError : null}>
              <TextInput
                id="template-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="50.00"
                aria-invalid={Boolean(showErrors && amountError)}
              />
            </Field>
          )}
          <Field
            id="template-emails"
            label="Email recipients"
            description="Specify the email recipients you want to notify when the threshold has exceeded. Separate email addresses with commas."
            error={showErrors ? emailError : null}
          >
            <TextInput
              id="template-emails"
              type="email"
              value={emails}
              onChange={(event) => setEmails(event.target.value)}
              placeholder="team@example.com"
              aria-invalid={Boolean(showErrors && emailError)}
            />
          </Field>
          <Alert kind="info">
            {template === "monthly" ? (
              <>
                You will be notified via email when:
                <ol className="mt-1 list-decimal pl-5">
                  <li>your actual spend reaches 85%</li>
                  <li>your actual spend reaches 100%</li>
                  <li>your forecasted spend is expected to reach 100%</li>
                </ol>
              </>
            ) : (
              "You will be notified via email when any spend above $0.01 is incurred."
            )}
          </Alert>
          <dl className="grid gap-3 sm:grid-cols-3">
            <KeyValue label="Budget scope">All AWS services</KeyValue>
            <KeyValue label="Period">Monthly</KeyValue>
            <KeyValue label="Start month">{monthLabel(CURRENT_MONTH.id)}</KeyValue>
          </dl>
        </FormSection>
      </div>
      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={cancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Create budget
        </Button>
      </div>
    </form>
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
  onSetup?: (value: "template" | "customize") => void;
}) {
  const editing = Boolean(existing);
  const steps = editing
    ? ["Set your budget", "Configure alerts", "Attach actions - optional", "Review"]
    : ["Choose budget type", "Set your budget", "Configure alerts", "Attach actions - optional", "Review"];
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
  const [error, setError] = useState<string | null>(null);
  const logical = step + offset;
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

  return (
    <AwsWizard
      title={editing ? "Edit budget" : "Create budget"}
      steps={steps}
      step={step}
      onStep={setStep}
      onCancel={cancel}
      submitLabel={editing ? "Save" : "Create budget"}
      validate={validate}
      error={error}
      onSubmit={() => setError(onSubmit(input()))}
      breadcrumbs={[
        billingCrumb(go),
        { label: "Budgets", onClick: () => go({ name: "budgets" }) },
        ...(existing ? [{ label: existing.name, onClick: cancel }, { label: "Edit budget" }] : [{ label: "Create budget" }]),
      ]}
    >
      {logical === 0 && (
        <>
          {onSetup && <BudgetSetupCard value="customize" onChange={onSetup} />}
          <Card title="Budget types">
            <div className="border-t border-[#eef2f7] px-5 py-4">
              <RadioCards legend="Budget type" name="budget-type" value="cost" onChange={() => undefined} columns={2} options={budgetTypeOptions} />
            </div>
          </Card>
        </>
      )}
      {logical === 1 && (
        <>
          <FormSection title="Details">
            <Field
              id="budget-name"
              label="Budget name"
              description="Provide a descriptive name for this budget. Names must be unique within an account. Up to 100 characters; : and \ aren't allowed."
            >
              <TextInput id="budget-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Monthly team budget" autoComplete="off" />
            </Field>
          </FormSection>
          <FormSection title="Set budget amount">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="budget-period" label="Period">
                <Select
                  id="budget-period"
                  value={period}
                  onChange={(value) => setPeriod(value as BudgetPeriod)}
                  options={["Daily", "Monthly", "Quarterly", "Annually"].map((value) => ({ value, label: value }))}
                />
              </Field>
              <Field id="budget-start" label="Start month">
                <Select id="budget-start" value={startMonth} onChange={setStartMonth} options={START_MONTHS} />
              </Field>
            </div>
            <RadioCards
              legend="Renewal type"
              name="renewal"
              value={renewal}
              onChange={setRenewal}
              options={[
                { value: "Recurring", label: "Recurring budget", description: "A recurring budget renews on the first day of every billing period." },
                { value: "Expiring", label: "Expiring budget", description: "An expiring budget stops on the last day of the selected period." },
              ]}
            />
            <RadioCards
              legend="Budgeting method"
              name="method"
              value="Fixed"
              onChange={() => undefined}
              columns={3}
              options={[
                { value: "Fixed", label: "Fixed", description: "Create a budget to monitor the same amount every budgeting period." },
                { value: "Planned", label: "Planned", description: "Set different amounts for each period.", disabled: true },
                { value: "Auto", label: "Auto-adjusting", description: "Base the amount on past spending.", disabled: true },
              ]}
            />
            <Field id="budget-amount" label="Enter your budgeted amount ($)" description={`Last month's cost (simulated): ${formatUsd(monthToDate(MONTHS[MONTHS.length - 2]))}`}>
              <TextInput id="budget-amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="50.00" />
            </Field>
          </FormSection>
          <FormSection title="Budget scope">
            <RadioCards
              legend="Scope options"
              name="scope"
              value="all"
              onChange={() => undefined}
              columns={1}
              options={[
                { value: "all", label: "All AWS services (Recommended)", description: "Track any cost incurred from any service for this account as part of the budget scope." },
                { value: "filter", label: "Filter specific AWS cost dimensions", description: "Choose specific dimensions to budget against, like services or tags.", disabled: true },
              ]}
            />
          </FormSection>
        </>
      )}
      {logical === 2 && (
        <>
          <p className="text-[13px] text-[#536780]">
            Configure the thresholds for when to receive alerts. You can add up to 5 alert thresholds.
          </p>
          {alerts.length === 0 && (
            <Alert kind="info">This budget has no alerts. Without an alert, nobody is told when spending passes the budget.</Alert>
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
          <Button onClick={() => setAlerts((current) => [...current, newAlert(nextId(current))])} disabled={alerts.length >= 5}>
            <PlusIcon width={14} height={14} />
            Add an alert threshold
          </Button>
        </>
      )}
      {logical === 3 && (
        <Card title="Actions - optional" description="Configure actions that run for you when an alert threshold is exceeded, such as applying an IAM policy or stopping EC2 instances.">
          <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#536780]">
            <p>Budget actions aren&apos;t part of this lab.</p>
            <Button disabled>Add action</Button>
          </div>
        </Card>
      )}
      {logical === 4 && (
        <>
          <DetailsCard
            title="Step 1: Budget type"
            columns={2}
            items={[{ label: "Budget type", value: "Cost budget" }]}
          />
          <DetailsCard
            title="Step 2: Set your budget"
            columns={3}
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
          <Card title="Step 3: Configure alerts" count={alerts.length} className="mb-4">
            <ul className="divide-y divide-[#eef2f7] border-t border-[#eef2f7] text-[13px]">
              {alerts.length === 0 && <li className="px-5 py-3 text-[#536780]">No alerts</li>}
              {toAlerts(alerts).alerts.map((alert, index) => (
                <li key={index} className="px-5 py-2.5">
                  <span className="font-semibold">Alert #{index + 1}:</span> {alert.trigger === "ACTUAL" ? "Actual" : "Forecasted"} cost &gt;{" "}
                  {alert.thresholdType === "PERCENTAGE" ? `${alert.threshold}% (${formatUsd((parsedAmount * alert.threshold) / 100)})` : formatUsd(alert.threshold)}
                  {" · "}
                  {alert.emails.join(", ")}
                </li>
              ))}
            </ul>
          </Card>
          <DetailsCard title="Step 4: Attach actions" columns={2} items={[{ label: "Actions", value: "None" }]} />
        </>
      )}
    </AwsWizard>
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
  const id = useId();
  const value = Number(alert.threshold);
  const valid = alert.threshold.trim() !== "" && !Number.isNaN(value);
  const dollars = alert.thresholdType === "PERCENTAGE" ? (budgetAmount * value) / 100 : value;
  return (
    <Card
      title={`Alert #${number}`}
      actions={
        <Button variant="ghost" onClick={onRemove} aria-label={`Remove alert #${number}`}>
          <TrashIcon width={14} height={14} />
          Remove
        </Button>
      }
    >
      <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
        <p className="text-[13px] font-semibold">Set alert threshold</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id={`${id}-threshold`} label="Threshold">
            <TextInput
              id={`${id}-threshold`}
              inputMode="decimal"
              value={alert.threshold}
              onChange={(event) => onChange({ threshold: event.target.value })}
              placeholder="80"
            />
          </Field>
          <Field id={`${id}-type`} label="Threshold type">
            <Select
              id={`${id}-type`}
              value={alert.thresholdType}
              onChange={(next) => onChange({ thresholdType: next as ThresholdType })}
              options={[
                { value: "PERCENTAGE", label: "% of budgeted amount" },
                { value: "ABSOLUTE_VALUE", label: "Absolute value" },
              ]}
            />
          </Field>
          <Field id={`${id}-trigger`} label="Trigger">
            <Select
              id={`${id}-trigger`}
              value={alert.trigger}
              onChange={(next) => onChange({ trigger: next as AlertTrigger })}
              options={[
                { value: "ACTUAL", label: "Actual" },
                { value: "FORECASTED", label: "Forecasted" },
              ]}
            />
          </Field>
        </div>
        {valid && (
          <p className="rounded-md bg-[#f8fafd] px-3 py-2 text-[12.5px] text-[#334a68]">
            Summary: When your {alert.trigger === "ACTUAL" ? "actual" : "forecasted"} cost is greater than{" "}
            {alert.thresholdType === "PERCENTAGE" ? `${value.toFixed(2)}% (${formatUsd(dollars)})` : formatUsd(dollars)} of your
            budgeted amount ({formatUsd(budgetAmount)}), the alert threshold will be triggered.
          </p>
        )}
        <p className="text-[13px] font-semibold">Notification preferences - Optional</p>
        <Field
          id={`${id}-emails`}
          label="Email recipients"
          description="Specify the email recipients you want to notify when the threshold has exceeded. Separate email addresses with commas."
        >
          <TextInput
            id={`${id}-emails`}
            type="email"
            value={alert.emails}
            onChange={(event) => onChange({ emails: event.target.value })}
            placeholder="team@example.com"
          />
        </Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Checkbox label="Amazon SNS Alerts" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
          <Checkbox label="AWS Chatbot Alerts" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
        </div>
      </div>
    </Card>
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
  const [tab, setTab] = useState<"user" | "aws">("user");
  const [selected, setSelected] = useState<string[]>([]);
  const keys = userTagKeys(sim);
  const chosen = selected.filter((key) => keys.includes(key));
  return (
    <div>
      <PageHeading
        title="Cost allocation tags"
        info
        description="Activate tags so you can track your costs by them in Cost Explorer and your cost and usage reports. A tag key appears here once a resource uses it."
      />
      <Tabs
        label="Cost allocation tag types"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "user", label: "User-defined cost allocation tags" },
          { id: "aws", label: "AWS-generated cost allocation tags" },
        ]}
      />
      {tab === "user" ? (
        <DataTable
          label="User-defined cost allocation tags"
          title="User-defined cost allocation tags"
          rows={keys}
          rowKey={(key) => key}
          selectable
          multiSelect
          selected={chosen}
          onSelect={setSelected}
          filterPlaceholder="Search tags"
          actions={
            <>
              <RefreshButton />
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
            </>
          }
          emptyTitle="No tags"
          emptyBody="No resources have user-defined tags yet. Tag resources in Tag Editor first."
          columns={[
            { header: "Tag key", text: (key) => key, cell: (key) => <span className="font-medium text-[#142d4e]">{key}</span> },
            {
              header: "Status",
              cell: (key) => (isTagActive(sim, key) ? <StatusIndicator tone="ok">Active</StatusIndicator> : <StatusIndicator tone="stopped">Inactive</StatusIndicator>),
            },
            { header: "Last updated date", cell: (key) => (sim.costTags[key]?.updatedAt ? formatDate(sim.costTags[key].updatedAt!) : "-") },
          ]}
        />
      ) : (
        <DataTable
          label="AWS-generated cost allocation tags"
          title="AWS-generated cost allocation tags"
          description="AWS creates these tags for you. They aren't part of this lab."
          rows={["aws:createdBy", "aws:cloudformation:stack-name"]}
          rowKey={(key) => key}
          columns={[
            { header: "Tag key", cell: (key) => key },
            { header: "Status", cell: () => <StatusIndicator tone="stopped">Inactive</StatusIndicator> },
            { header: "Last updated date", cell: () => "-" },
          ]}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Cost Explorer                                                          */
/* ---------------------------------------------------------------------- */

const PALETTE = ["#2453d4", "#142d4e", "#6f93e8", "#0f7b6c", "#b0661f", "#8b98aa", "#9db3d9"];

function StackedBars({ report, title }: { report: CostReport; title: string }) {
  const width = 640;
  const height = 220;
  const pad = { left: 44, right: 8, top: 10, bottom: 26 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(1, ...report.totals);
  const niceMax = Math.ceil(max / 10) * 10;
  const slot = innerW / Math.max(1, report.periods.length);
  const barW = Math.max(2, Math.min(64, slot * 0.6));
  const labelEvery = Math.ceil(report.periods.length / 10);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} className="h-auto w-full">
      {[0, niceMax / 2, niceMax].map((tick) => {
        const y = pad.top + innerH - (tick / niceMax) * innerH;
        return (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#eef2f7" />
            <text x={pad.left - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#8b98aa">
              ${tick}
            </text>
          </g>
        );
      })}
      {report.periods.map((period, index) => {
        let y = pad.top + innerH;
        const x = pad.left + slot * index + (slot - barW) / 2;
        return (
          <g key={period}>
            {report.groups.map((group, groupIndex) => {
              const h = (group.values[index] / niceMax) * innerH;
              y -= h;
              return <rect key={group.name} x={x} y={y} width={barW} height={h} fill={PALETTE[groupIndex % PALETTE.length]} />;
            })}
            {index % labelEvery === 0 && (
              <text x={x + barW / 2} y={height - 8} textAnchor="middle" fontSize="10" fill="#8b98aa">
                {period}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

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

  return (
    <div>
      <Breadcrumbs items={[billingCrumb(go), { label: "Cost Explorer" }]} />
      <PageHeading title="Cost and usage" info description="Simulated costs for this account. * The current month is month to date." />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0 space-y-4">
          <Card title="Costs ($)" description={`${rangeLabel} · ${sim.report.granularity} · Group by: ${groupLabel} · Simulated`}>
            <div className="border-t border-[#eef2f7] px-4 py-4">
              <StackedBars report={report} title={`Simulated costs grouped by ${groupLabel}`} />
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px]" aria-label="Chart legend">
                {report.groups.map((group, index) => (
                  <li key={group.name} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: PALETTE[index % PALETTE.length] }} />
                    {group.name}
                  </li>
                ))}
              </ul>
            </div>
          </Card>
          <Card title="Cost and usage breakdown">
            <div className="overflow-x-auto border-t border-[#eef2f7]">
              <table aria-label="Cost and usage breakdown" className="w-full text-left text-[13px]" style={{ minWidth: 360 + report.periods.length * 80 }}>
                <thead>
                  <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                    <th scope="col" className="whitespace-nowrap px-4 py-2">{groupLabel}</th>
                    <th scope="col" className="whitespace-nowrap px-3 py-2">Total costs ($)</th>
                    {report.periods.map((period) => (
                      <th key={period} scope="col" className="whitespace-nowrap px-3 py-2">{period}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-[#eef2f7] font-semibold">
                    <td className="px-4 py-2">Total costs</td>
                    <td className="px-3 py-2 font-mono">{report.total.toFixed(2)}</td>
                    {report.totals.map((value, index) => (
                      <td key={index} className="px-3 py-2 font-mono">{value.toFixed(2)}</td>
                    ))}
                  </tr>
                  {report.groups.map((group) => (
                    <tr key={group.name} className="border-b border-[#eef2f7] last:border-b-0">
                      <td className="whitespace-nowrap px-4 py-2">{group.name}</td>
                      <td className="px-3 py-2 font-mono">{group.total.toFixed(2)}</td>
                      {group.values.map((value, index) => (
                        <td key={index} className="px-3 py-2 font-mono">{value.toFixed(2)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {sim.report.groupBy === "Tag" && sim.report.dateRange === "last-3-months" && (
            <Alert kind="info">
              Costs from before the tag was activated show as &quot;No tag key: {sim.report.tagKey}&quot;. Usage that can&apos;t be
              tagged, like CloudWatch metrics, also shows there.
            </Alert>
          )}
        </div>
        <Card title="Report parameters">
          <div className="space-y-4 border-t border-[#eef2f7] px-4 py-4">
            <Field id="ce-range" label="Date range">
              <Select
                id="ce-range"
                value={draft.dateRange}
                onChange={(value) => update({ dateRange: value as ReportParameters["dateRange"] })}
                options={[
                  { value: "last-3-months", label: "Past 3 months (Apr - Jun 2026)" },
                  { value: "month-to-date", label: "Month to date (Jun 2026)" },
                ]}
              />
            </Field>
            <Field id="ce-granularity" label="Granularity">
              <Select
                id="ce-granularity"
                value={draft.granularity}
                onChange={(value) => update({ granularity: value as ReportParameters["granularity"] })}
                options={[
                  { value: "Monthly", label: "Monthly" },
                  { value: "Daily", label: "Daily" },
                ]}
              />
            </Field>
            <fieldset className="space-y-3">
              <legend className="text-[13px] font-semibold">Group by</legend>
              <Field id="ce-dimension" label="Dimension">
                <Select
                  id="ce-dimension"
                  value={draft.groupBy}
                  onChange={(value) => update({ groupBy: value as GroupByDimension })}
                  options={["Service", "Linked account", "Region", "Usage type", "Tag"].map((value) => ({ value, label: value }))}
                />
              </Field>
              {draft.groupBy === "Tag" &&
                (activeKeys.length === 0 ? (
                  <Alert kind="warning">
                    No active cost allocation tags. Activate a tag in Cost allocation tags to group by it.
                  </Alert>
                ) : (
                  <Field id="ce-tag" label="Tag">
                    <Select
                      id="ce-tag"
                      value={draft.tagKey ?? ""}
                      onChange={(value) => update({ tagKey: value || null })}
                      options={[{ value: "", label: "Choose a tag key" }, ...activeKeys.map((key) => ({ value: key, label: key }))]}
                    />
                  </Field>
                ))}
            </fieldset>
            <fieldset>
              <legend className="text-[13px] font-semibold text-[#a7b2c2]">Filters</legend>
              <p className="mt-1 text-[12.5px] text-[#a7b2c2]">Not part of this lab.</p>
            </fieldset>
            {error && <Alert kind="error">{error}</Alert>}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Tag Editor                                                             */
/* ---------------------------------------------------------------------- */

const tagEditorCrumbs = (extra: Array<{ label: string; onClick?: () => void }>) => [
  { label: "Resource Groups & Tag Editor" },
  ...extra,
];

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
  const results = search ? searchResources(sim, search) : null;

  return (
    <div>
      <Breadcrumbs items={tagEditorCrumbs([{ label: "Tag Editor" }])} />
      <PageHeading title="Tag Editor" info description="Find resources and add, edit or remove tags on many resources at once." />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setSelected([]);
          onSearch({ region, resourceType, tagKey, tagValue });
        }}
      >
        <Card title="Find resources to tag" description="You can search for resources that you want to tag by Region, resource type and existing tags.">
          <div className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 md:grid-cols-2">
            <Field id="te-region" label="Regions">
              <Select
                id="te-region"
                value={region}
                onChange={setRegion}
                options={[
                  { value: "us-east-1", label: "US East (N. Virginia) us-east-1" },
                  { value: "us-east-2", label: "US East (Ohio) us-east-2" },
                  { value: "us-west-2", label: "US West (Oregon) us-west-2" },
                  { value: "eu-west-1", label: "Europe (Ireland) eu-west-1" },
                ]}
              />
            </Field>
            <Field id="te-types" label="Resource types">
              <Select
                id="te-types"
                value={resourceType}
                onChange={setResourceType}
                options={[{ value: "all", label: "All supported resource types" }, ...RESOURCE_TYPES.map((type) => ({ value: type, label: type }))]}
              />
            </Field>
            <Field id="te-tag-key" label="Tags - optional" description="Tag key">
              <TextInput id="te-tag-key" value={tagKey} onChange={(event) => setTagKey(event.target.value)} placeholder="Enter tag key" />
            </Field>
            <Field id="te-tag-value" label="Tag value - optional" description="Leave empty to match any value">
              <TextInput id="te-tag-value" value={tagValue} onChange={(event) => setTagValue(event.target.value)} placeholder="Enter tag value" />
            </Field>
            <div className="md:col-span-2">
              <Button type="submit" variant="primary">
                Search resources
              </Button>
            </div>
          </div>
        </Card>
      </form>
      {results && (
        <div className="mt-4">
          <DataTable
            label="Resource search results"
            title="Resource search results"
            rows={results}
            rowKey={(resource) => resource.id}
            selectable
            multiSelect
            selected={selected}
            onSelect={setSelected}
            filterPlaceholder="Filter resources"
            minWidth={720}
            actions={
              <>
                <Button disabled>Export resources to CSV</Button>
                <Button variant="primary" disabled={selected.length === 0} onClick={() => onManage(selected)}>
                  <TagIcon width={14} height={14} />
                  Manage tags of selected resources
                </Button>
              </>
            }
            emptyTitle="No resources found"
            emptyBody="No resources match your search. Check the Region and resource type."
            columns={[
              { header: "Identifier", text: (resource) => resource.id, cell: (resource) => <span className="font-mono text-[12.5px]">{resource.id}</span> },
              { header: "Tag: Name", text: (resource) => resource.tags.Name ?? "", cell: (resource) => resource.tags.Name ?? "(not tagged)" },
              { header: "Service", cell: (resource) => resource.service },
              { header: "Type", cell: (resource) => resource.type },
              { header: "Region", cell: (resource) => resource.region },
            ]}
          />
          <p className="mt-2 text-[12.5px] text-[#536780]">
            {selected.length} of {results.length} resources selected.
          </p>
        </div>
      )}
    </div>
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
    <div>
      <Breadcrumbs items={tagEditorCrumbs([{ label: "Tag Editor", onClick: back }, { label: "Manage tags" }])} />
      <PageHeading title="Manage tags of selected resources" />
      <DataTable
        label="Selected resources"
        title="Selected resources"
        rows={resources}
        rowKey={(resource) => resource.id}
        columns={[
          { header: "Identifier", cell: (resource) => <span className="font-mono text-[12.5px]">{resource.id}</span> },
          { header: "Type", cell: (resource) => resource.resourceType },
          {
            header: "Tags",
            cell: (resource) =>
              Object.entries(resource.tags)
                .map(([key, value]) => `${key}: ${value}`)
                .join(", ") || "-",
          },
        ]}
      />
      <Card
        title="Edit tags of all selected resources"
        description="Changes apply to every selected resource. Tag keys and values are case-sensitive."
        className="mt-4"
      >
        <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
          {live.length === 0 && <p className="text-[13px] text-[#536780]">No tags. Choose Add tag.</p>}
          {live.map((row, index) => (
            <div key={row.id} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <Field id={`tag-key-${row.id}`} label={index === 0 ? "Tag key" : <span className="sr-only">Tag key</span>}>
                <TextInput
                  id={`tag-key-${row.id}`}
                  value={row.key}
                  readOnly={row.existing}
                  onChange={(event) => update(row.id, { key: event.target.value })}
                  placeholder="Enter key"
                />
              </Field>
              <Field id={`tag-value-${row.id}`} label={index === 0 ? "Tag value" : <span className="sr-only">Tag value</span>}>
                <TextInput
                  id={`tag-value-${row.id}`}
                  value={row.value}
                  onChange={(event) => update(row.id, { value: event.target.value })}
                  placeholder={row.mixed ? "Multiple values (unchanged)" : "Enter value"}
                />
              </Field>
              <Button onClick={() => update(row.id, { removed: true })} aria-label={`Remove tag ${row.key || index + 1}`}>
                Remove tag
              </Button>
            </div>
          ))}
          <Button
            onClick={() =>
              setRows((current) => [...current, { id: nextId(current), key: "", value: "", existing: false, mixed: false, removed: false }])
            }
          >
            <PlusIcon width={14} height={14} />
            Add tag
          </Button>
        </div>
      </Card>
      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={back}>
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
      </div>
      {reviewing && (
        <Modal
          title="Apply tag changes to all selected resources?"
          onClose={() => setReviewing(false)}
          footer={
            <>
              <Button onClick={() => setReviewing(false)}>Cancel</Button>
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
            </>
          }
        >
          <div className="space-y-3 text-[13px] text-[#334a68]">
            <p>
              These changes apply to {resources.length} resource{resources.length === 1 ? "" : "s"}.
            </p>
            <ul className="list-disc space-y-1 pl-5">
              {changes.set.filter((tag) => tag.value !== null).map((tag) => (
                <li key={`set-${tag.key}`}>
                  Add or update tag <span className="font-mono">{tag.key.trim()}</span> = <span className="font-mono">{tag.value?.trim() || "(empty)"}</span>
                </li>
              ))}
              {changes.remove.map((key) => (
                <li key={`remove-${key}`}>
                  Remove tag <span className="font-mono">{key}</span>
                </li>
              ))}
              {changes.set.every((tag) => tag.value === null) && changes.remove.length === 0 && <li>No changes</li>}
            </ul>
            <StatusPill tone="neutral">Simulated</StatusPill>
          </div>
        </Modal>
      )}
    </div>
  );
}

