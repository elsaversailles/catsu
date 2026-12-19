"use client";

import { useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  addLock,
  alertStatuses,
  assignTags,
  costBreakdown,
  costLabTasks,
  costProjectResources,
  costTagKeys,
  createBudget,
  createInitialCostState,
  CURRENT_MONTH,
  deleteBudget,
  deleteLock,
  deleteResource,
  effectiveLocks,
  evaluatedSpend,
  findBudget,
  findResource,
  forecastMonth,
  formatUsd,
  groupByLabel,
  labBudget,
  listKeys,
  LOCATION,
  monthCost,
  MONTHS,
  parseAmount,
  RESOURCE_GROUP,
  setAnalysis,
  setTags,
  SUBSCRIPTION_ID,
  SUBSCRIPTION_NAME,
  updateBudget,
  validateAmount,
  validateBudgetName,
  validateDates,
  type AnalysisSettings,
  type AzureBudget,
  type AzureResource,
  type BudgetInput,
  type ConditionType,
  type CostResult,
  type CostState,
  type GroupBy,
  type LockLevel,
  type ResetPeriod,
} from "@/lib/console/cost-sim";
import type { NavGroup } from "./console-shell";
import { ConfirmDialog, Modal } from "./dialogs";
import { GridIcon, NetworkGlyph, ServerGlyph, StorageGlyph, TableGlyph, TrashIcon, WalletGlyph } from "./icons";
import {
  Command,
  CommandBar,
  DataTable,
  DetailsCard,
  LabConsoleFrame,
  nowIso,
  ResourceHeader,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  textareaClass,
  useConsole,
  useLabState,
} from "./kit";
import { Breadcrumbs } from "./page-parts";
import { Alert, Button, Card, Field, IconButton, KeyValue, TextInput } from "./ui";

type GroupPage = "overview" | "tags" | "locks";
type ResourcePage = "overview" | "tags" | "locks" | "keys";

type View =
  | { name: "budgets" }
  | { name: "create-budget" }
  | { name: "edit-budget"; budget: string }
  | { name: "cost-analysis" }
  | { name: "cost-alerts" }
  | { name: "resource-groups" }
  | { name: "group"; page: GroupPage }
  | { name: "resource"; resource: string; page: ResourcePage };

type Dialog =
  | { kind: "assign-tags"; names: string[] }
  | { kind: "add-lock"; scope: string }
  | { kind: "delete-resource"; resource: string }
  | { kind: "delete-budget"; budget: string }
  | null;

type Go = (view: View) => void;

const formatDay = (iso: string) => {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return `${month}/${day}/${year}`;
};
const lockTypeLabel = (level: LockLevel) => (level === "CanNotDelete" ? "Delete" : "Read-only");
const percentOf = (value: number, of: number) => (of > 0 ? (value / of) * 100 : 0);

const homeCrumb = (go: Go) => ({ label: "Home", onClick: () => go({ name: "budgets" }) });
const cmCrumb = (go: Go) => ({ label: "Cost Management", onClick: () => go({ name: "budgets" }) });
const groupCrumbs = (go: Go) => [
  homeCrumb(go),
  { label: "Resource groups", onClick: () => go({ name: "resource-groups" }) },
  { label: RESOURCE_GROUP, onClick: () => go({ name: "group", page: "overview" }) },
];

function resourceIcon(resource: AzureResource) {
  const props = { width: 20, height: 20 };
  if (resource.type === "Storage account") return <StorageGlyph {...props} />;
  if (resource.type === "Virtual machine") return <ServerGlyph {...props} />;
  if (resource.type === "Public IP address") return <NetworkGlyph {...props} />;
  return <TableGlyph {...props} />;
}

const tagText = (tags: Record<string, string>) => {
  const entries = Object.entries(tags);
  return entries.length === 0 ? "" : entries.map(([name, value]) => `${name} : ${value}`).join(", ");
};

function BladeTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-3">
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">{title}</h1>
      {subtitle && <p className="text-[12.5px] text-[#536780]">{subtitle}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Console                                                                */
/* ---------------------------------------------------------------------- */

export function CostConsole() {
  const [sim, setSim] = useLabState<CostState>(createInitialCostState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "budgets" }, { entries: { cost: { name: "budgets" }, "resource-groups": { name: "resource-groups" } } });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => costLabTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  function run(result: CostResult, success?: string, next?: View): string | null {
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

  const resource = view.name === "resource" ? findResource(sim, view.resource) : undefined;
  const openResource = (name: string, page: ResourcePage = "overview") => go({ name: "resource", resource: name, page });
  const openGroup = (page: GroupPage) => go({ name: "group", page });

  let navTitle = "Cost Management";
  let navGroups: NavGroup[];
  if (view.name === "group") {
    navTitle = RESOURCE_GROUP;
    const page = view.page;
    navGroups = [
      {
        label: "Resource group",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => openGroup("overview") },
          { label: "Activity log" },
          { label: "Access control (IAM)" },
          { label: "Tags", active: page === "tags", onSelect: () => openGroup("tags") },
          { label: "Resource visualizer" },
          { label: "Events" },
        ],
      },
      {
        label: "Settings",
        items: [
          { label: "Deployments" },
          { label: "Security" },
          { label: "Policies" },
          { label: "Properties" },
          { label: "Locks", active: page === "locks", onSelect: () => openGroup("locks") },
        ],
      },
      {
        label: "Cost Management",
        items: [
          { label: "Cost analysis", onSelect: () => go({ name: "cost-analysis" }) },
          { label: "Cost alerts", onSelect: () => go({ name: "cost-alerts" }) },
          { label: "Budgets", onSelect: () => go({ name: "budgets" }) },
          { label: "Advisor recommendations" },
        ],
      },
      { label: "Navigate", items: [{ label: "All resource groups", onSelect: () => go({ name: "resource-groups" }) }] },
    ];
  } else if (view.name === "resource" && resource) {
    navTitle = resource.name;
    const page = view.page;
    const open = (next: ResourcePage) => openResource(resource.name, next);
    navGroups = [
      {
        label: resource.type,
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
          { label: "Activity log" },
          { label: "Access control (IAM)" },
          { label: "Tags", active: page === "tags", onSelect: () => open("tags") },
          { label: "Diagnose and solve problems" },
        ],
      },
      ...(resource.type === "Storage account"
        ? [
            { label: "Data storage", items: [{ label: "Containers" }, { label: "File shares" }, { label: "Queues" }, { label: "Tables" }] },
            {
              label: "Security + networking",
              items: [
                { label: "Networking" },
                { label: "Access keys", active: page === "keys", onSelect: () => open("keys") },
                { label: "Shared access signature" },
              ],
            },
          ]
        : []),
      {
        label: "Settings",
        items: [
          { label: "Configuration" },
          { label: "Properties" },
          { label: "Locks", active: page === "locks", onSelect: () => open("locks") },
        ],
      },
      {
        label: "Navigate",
        items: [
          { label: RESOURCE_GROUP, onSelect: () => openGroup("overview") },
          { label: "Cost Management", onSelect: () => go({ name: "budgets" }) },
        ],
      },
    ];
  } else {
    const name = view.name;
    navGroups = [
      {
        label: "Cost Management",
        items: [
          { label: "Overview" },
          { label: "Cost analysis", active: name === "cost-analysis", onSelect: () => go({ name: "cost-analysis" }) },
          { label: "Cost alerts", active: name === "cost-alerts", onSelect: () => go({ name: "cost-alerts" }) },
          {
            label: "Budgets",
            active: ["budgets", "create-budget", "edit-budget"].includes(name),
            onSelect: () => go({ name: "budgets" }),
          },
          { label: "Advisor recommendations" },
        ],
      },
      { label: "Reporting + analytics", items: [{ label: "Scheduled actions" }, { label: "Exports" }] },
      { label: "Settings", items: [{ label: "Configuration" }] },
      {
        label: "Resources",
        items: [
          { label: "Resource groups", active: name === "resource-groups", onSelect: () => go({ name: "resource-groups" }) },
          { label: "All resources" },
        ],
      },
    ];
  }

  const saveTags = (target: string, tags: Array<{ name: string; value: string }>) =>
    run(setTags(sim, target, tags), `Successfully saved tags for ${target}.`);

  let content: ReactNode;
  switch (view.name) {
    case "budgets":
      content = <BudgetsView sim={sim} go={go} />;
      break;
    case "create-budget":
      content = (
        <BudgetWizard
          sim={sim}
          go={go}
          onSubmit={(input) => run(createBudget(sim, input, nowIso()), `Budget ${input.name.trim()} was created.`, { name: "budgets" })}
        />
      );
      break;
    case "edit-budget": {
      const budget = findBudget(sim, view.budget);
      content = budget ? (
        <BudgetWizard
          key={budget.name}
          sim={sim}
          go={go}
          existing={budget}
          onDelete={() => setDialog({ kind: "delete-budget", budget: budget.name })}
          onSubmit={(input) => run(updateBudget(sim, budget.name, input), `Budget ${input.name.trim()} was updated.`, { name: "budgets" })}
        />
      ) : (
        <Alert kind="error">The budget no longer exists.</Alert>
      );
      break;
    }
    case "cost-analysis":
      content = <CostAnalysisView sim={sim} go={go} onChange={(settings) => run(setAnalysis(sim, settings))} />;
      break;
    case "cost-alerts":
      content = <CostAlertsView sim={sim} go={go} />;
      break;
    case "resource-groups":
      content = <ResourceGroupsView go={go} />;
      break;
    case "group":
      if (view.page === "overview") {
        content = (
          <GroupOverview
            sim={sim}
            go={go}
            onOpen={(name) => openResource(name)}
            onAssign={(names) => setDialog({ kind: "assign-tags", names })}
          />
        );
      } else if (view.page === "tags") {
        content = (
          <>
            <ResourceHeader
              title={`${RESOURCE_GROUP} | Tags`}
              subtitle="Resource group"
              icon={<GridIcon width={20} height={20} />}
              crumbs={[...groupCrumbs(go), { label: "Tags" }]}
            />
            <TagsPage
              key={JSON.stringify(sim.groupTags)}
              tags={sim.groupTags}
              note="Tags applied to a resource group aren't inherited by the resources in it. To see a tag in Cost analysis, apply it to each resource."
              onApply={(tags) => saveTags(RESOURCE_GROUP, tags)}
            />
          </>
        );
      } else {
        content = (
          <LocksPage
            sim={sim}
            scope={RESOURCE_GROUP}
            header={
              <ResourceHeader
                title={`${RESOURCE_GROUP} | Locks`}
                subtitle="Resource group"
                icon={<GridIcon width={20} height={20} />}
                crumbs={[...groupCrumbs(go), { label: "Locks" }]}
              />
            }
            onAdd={() => setDialog({ kind: "add-lock", scope: RESOURCE_GROUP })}
            onDelete={(scope, name) => run(deleteLock(sim, scope, name), `Deleted lock ${name}.`)}
          />
        );
      }
      break;
    case "resource": {
      if (!resource) {
        content = <Alert kind="error">The resource no longer exists.</Alert>;
        break;
      }
      const pageTitle = { overview: "", tags: "Tags", locks: "Locks", keys: "Access keys" }[view.page];
      const header = (
        <ResourceHeader
          title={pageTitle ? `${resource.name} | ${pageTitle}` : resource.name}
          subtitle={resource.type}
          icon={resourceIcon(resource)}
          crumbs={[...groupCrumbs(go), pageTitle ? { label: resource.name, onClick: () => openResource(resource.name) } : { label: resource.name }]}
        />
      );
      if (view.page === "overview") {
        content = (
          <>
            {header}
            <ResourceOverview
              resource={resource}
              onDelete={() => setDialog({ kind: "delete-resource", resource: resource.name })}
              onTags={() => openResource(resource.name, "tags")}
            />
          </>
        );
      } else if (view.page === "tags") {
        content = (
          <>
            {header}
            <TagsPage key={`${resource.name}-${JSON.stringify(resource.tags)}`} tags={resource.tags} onApply={(tags) => saveTags(resource.name, tags)} />
          </>
        );
      } else if (view.page === "locks") {
        content = (
          <LocksPage
            sim={sim}
            scope={resource.name}
            header={header}
            onAdd={() => setDialog({ kind: "add-lock", scope: resource.name })}
            onDelete={(scope, name) => run(deleteLock(sim, scope, name), `Deleted lock ${name}.`)}
          />
        );
      } else {
        content = (
          <>
            {header}
            <AccessKeysPage key={resource.name} onShow={() => run(listKeys(sim, resource.name))} />
          </>
        );
      }
      break;
    }
  }

  const closeDialog = () => setDialog(null);

  return (
    <LabConsoleFrame
      labId="budget-alerts"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel="Cost Management"
      productIcon={<WalletGlyph width={14} height={14} />}
      navTitle={navTitle}
      regionLabel={view.name === "resource" || view.name === "group" ? LOCATION : "Global"}
      navGroups={navGroups}
      resources={() => costProjectResources(sim)}
    >
      {content}

      {dialog?.kind === "assign-tags" && (
        <AssignTagsPanel
          names={dialog.names}
          onClose={closeDialog}
          onSave={(tags) => {
            const error = run(
              assignTags(sim, dialog.names, tags),
              `Successfully assigned tags to ${dialog.names.length} resource${dialog.names.length === 1 ? "" : "s"}.`,
            );
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "add-lock" && (
        <AddLockPanel
          onClose={closeDialog}
          onAdd={(input) => {
            const error = run(addLock(sim, dialog.scope, input), `Added lock ${input.name.trim()}.`);
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "delete-resource" && (
        <DeleteResourceDialog
          resource={findResource(sim, dialog.resource)!}
          onClose={closeDialog}
          onConfirm={() => {
            const target = dialog.resource;
            setDialog(null);
            const result = deleteResource(sim, target);
            if (result.ok) {
              run(result, `Deleted ${target}.`);
            } else {
              setFlash({ kind: effectiveLocks(sim, target).length > 0 ? "error" : "warning", message: result.error });
            }
          }}
        />
      )}
      {dialog?.kind === "delete-budget" && (
        <ConfirmDialog
          title={`Delete budget ${dialog.budget}`}
          description={<p>Deleting the budget also deletes its alert conditions. It doesn&apos;t change any resources or spending.</p>}
          phrase={dialog.budget}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            run(deleteBudget(sim, dialog.budget), `Budget ${dialog.budget} was deleted.`, { name: "budgets" });
            setDialog(null);
          }}
        />
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Budgets                                                                */
/* ---------------------------------------------------------------------- */

function ProgressBar({ value }: { value: number }) {
  const tone = value >= 100 ? "bg-[#b52b3a]" : value >= 80 ? "bg-[#b0661f]" : "bg-[#2453d4]";
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="h-1.5 w-20 overflow-hidden rounded-full bg-[#eef2f7]">
        <span className={`block h-full ${tone}`} style={{ width: `${Math.min(value, 100)}%` }} />
      </span>
      <span>{value.toFixed(0)}%</span>
    </span>
  );
}

function BudgetsView({ sim, go }: { sim: CostState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Cost Management" }]} />
      <BladeTitle title="Cost Management | Budgets" subtitle={`Scope: ${SUBSCRIPTION_NAME}`} />
      <CommandBar>
        <Command label="+ Add" onClick={() => go({ name: "create-budget" })} />
        <Command label="Refresh" />
        <Command label="Change scope" />
      </CommandBar>
      <p className="mb-3 max-w-3xl text-[13px] text-[#4b607a]">
        Budgets track spending against an amount for a scope and send alerts when conditions are met. A budget doesn&apos;t stop
        resources or spending.
      </p>
      <DataTable
        variant="azure"
        label="Budgets"
        rows={sim.budgets}
        rowKey={(budget) => budget.name}
        filterPlaceholder="Search to filter items..."
        minWidth={760}
        emptyTitle="No budgets"
        emptyBody="There are no budgets for this scope. Select + Add to create one."
        columns={[
          {
            header: "Name",
            text: (budget) => budget.name,
            cell: (budget) => <RowLink onClick={() => go({ name: "edit-budget", budget: budget.name })}>{budget.name}</RowLink>,
          },
          { header: "Scope", cell: () => SUBSCRIPTION_NAME },
          { header: "Reset period", text: (budget) => budget.resetPeriod, cell: (budget) => budget.resetPeriod },
          { header: "Amount", cell: (budget) => formatUsd(budget.amount) },
          { header: "Evaluated spend", cell: (budget) => formatUsd(evaluatedSpend(sim, budget)) },
          { header: "Progress", cell: (budget) => <ProgressBar value={percentOf(evaluatedSpend(sim, budget), budget.amount)} /> },
        ]}
      />
      <p className="mt-2 text-[12px] text-[#536780]">Spend is simulated. Data through {formatDay(`2026-06-${CURRENT_MONTH.elapsed}`)}.</p>
    </div>
  );
}

interface ConditionRow {
  id: number;
  type: ConditionType;
  percent: string;
}

interface EmailRow {
  id: number;
  email: string;
}

const nextId = (items: Array<{ id: number }>) => items.reduce((max, item) => Math.max(max, item.id), 0) + 1;

/** Updates a row in a grid that always shows one empty row at the end. */
function upsert<Row extends { id: number }>(rows: Row[], row: Row): Row[] {
  return rows.some((item) => item.id === row.id) ? rows.map((item) => (item.id === row.id ? row : item)) : [...rows, row];
}

const START_DATES = ["2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"];
const startLabel = (iso: string) => {
  const month = Number(iso.slice(5, 7));
  return `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][month - 1]} 1, ${iso.slice(0, 4)}`;
};

function BudgetWizard({
  sim,
  go,
  existing,
  onSubmit,
  onDelete,
}: {
  sim: CostState;
  go: Go;
  existing?: AzureBudget;
  onSubmit: (input: BudgetInput) => string | null;
  onDelete?: () => void;
}) {
  const [step, setStep] = useState<"details" | "alerts">("details");
  const [name, setName] = useState(existing?.name ?? "");
  const [resetPeriod, setResetPeriod] = useState<ResetPeriod>(existing?.resetPeriod ?? "Monthly");
  const [startDate, setStartDate] = useState(existing?.startDate ?? START_DATES[0]);
  const [endDate, setEndDate] = useState(existing?.endDate ?? "2028-05-31");
  const [amount, setAmount] = useState(existing ? String(existing.amount) : "");
  const [conditions, setConditions] = useState<ConditionRow[]>(
    () => existing?.conditions.map((condition, index) => ({ id: index + 1, type: condition.type, percent: String(condition.percent) })) ?? [],
  );
  const [emails, setEmails] = useState<EmailRow[]>(() => existing?.emails.map((email, index) => ({ id: index + 1, email })) ?? []);
  const [language, setLanguage] = useState(existing?.language ?? "Default");
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameError = validateBudgetName(sim, name, existing?.name);
  const datesError = validateDates(startDate, endDate);
  const amountError = validateAmount(amount);
  const detailsValid = !nameError && !datesError && !amountError;
  const parsedAmount = parseAmount(amount) ?? 0;
  const suggested = Math.ceil(forecastMonth(sim) / 5) * 5;
  const cancel = () => go({ name: "budgets" });
  const title = existing ? "Edit budget" : "Create budget";

  function goTo(next: "details" | "alerts") {
    if (next === "alerts" && !detailsValid) {
      setShowErrors(true);
      setStep("details");
      return;
    }
    setStep(next);
    window.scrollTo?.({ top: 0 });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (step === "details") {
      goTo("alerts");
      return;
    }
    if (!detailsValid) {
      goTo("alerts");
      return;
    }
    setError(
      onSubmit({
        name,
        scope: "subscription",
        resetPeriod,
        startDate,
        endDate,
        amount,
        conditions: conditions
          .filter((row) => row.percent.trim() !== "")
          .map((row) => ({ type: row.type, percent: Number(row.percent.trim()) })),
        emails: emails.map((row) => row.email.trim()).filter(Boolean),
        language,
      }),
    );
  }

  const conditionRows: ConditionRow[] = [...conditions, { id: nextId(conditions), type: "Actual", percent: "" }];
  const emailRows: EmailRow[] = [...emails, { id: nextId(emails), email: "" }];

  return (
    <form onSubmit={submit} noValidate>
      <Breadcrumbs
        items={[homeCrumb(go), cmCrumb(go), { label: "Budgets", onClick: cancel }, ...(existing ? [{ label: existing.name }] : []), { label: title }]}
      />
      <BladeTitle title={title} subtitle={SUBSCRIPTION_NAME} />
      {existing && onDelete && (
        <CommandBar>
          <Command label="Delete budget" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
        </CommandBar>
      )}
      <Tabs
        label={title}
        active={step}
        onChange={goTo}
        tabs={[
          { id: "details", label: "Create a budget" },
          { id: "alerts", label: "Set alerts" },
        ]}
      />

      {step === "details" ? (
        <div className="space-y-4">
          <Card title="Budget scoping" description="The budget you create is assigned to the selected scope. Use filters to budget for a subset of resources.">
            <div className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
              <div>
                <p className="text-[12.5px] font-semibold text-[#536780]">Scope</p>
                <p className="mt-0.5 text-[13.5px]">{SUBSCRIPTION_NAME}</p>
                <Button variant="link" disabled title="Not part of this lab">
                  Change scope
                </Button>
              </div>
              <div>
                <p className="text-[12.5px] font-semibold text-[#536780]">Filters</p>
                <p className="mt-0.5 text-[13.5px] text-[#536780]">None</p>
                <Button variant="link" disabled title="Not part of this lab">
                  Add filter
                </Button>
              </div>
            </div>
          </Card>

          <Card
            title="Budget details"
            description="Give your budget a unique name. Select the time window it analyzes during each evaluation period, its expiration date and the amount."
          >
            <div className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field
                  id="budget-name"
                  label="Name"
                  description="Letters, numbers, underscores and hyphens. Up to 63 characters."
                  error={showErrors ? nameError : null}
                >
                  <TextInput
                    id="budget-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={Boolean(showErrors && nameError)}
                  />
                </Field>
              </div>
              <Field id="budget-reset" label="Reset period" description="When the evaluated spend goes back to $0.">
                <Select
                  id="budget-reset"
                  value={resetPeriod}
                  onChange={(value) => setResetPeriod(value as ResetPeriod)}
                  options={[
                    { value: "Monthly", label: "Monthly" },
                    { value: "Quarterly", label: "Quarterly" },
                    { value: "Annually", label: "Annually" },
                    { value: "BillingMonth", label: "Billing month", disabled: true },
                    { value: "BillingQuarter", label: "Billing quarter", disabled: true },
                    { value: "BillingAnnual", label: "Billing year", disabled: true },
                  ]}
                />
              </Field>
              <Field id="budget-start" label="Creation date">
                <Select id="budget-start" value={startDate} onChange={setStartDate} options={START_DATES.map((value) => ({ value, label: startLabel(value) }))} />
              </Field>
              <Field id="budget-end" label="Expiration date" error={showErrors ? datesError : null}>
                <TextInput
                  id="budget-end"
                  type="date"
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                  aria-invalid={Boolean(showErrors && datesError)}
                />
              </Field>
            </div>
          </Card>

          <Card title="Budget amount" description="Give your budget amount threshold.">
            <div className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <Field
                id="budget-amount"
                label="Amount ($)"
                description={`Suggested budget: ${formatUsd(suggested)} based on forecast (simulated).`}
                error={showErrors ? amountError : null}
              >
                <TextInput
                  id="budget-amount"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="50"
                  aria-invalid={Boolean(showErrors && amountError)}
                />
              </Field>
              <SpendHistoryChart sim={sim} budget={parsedAmount} />
            </div>
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-[13px] text-[#4b607a]">
            Configure alert conditions and send email notifications based on your spend. Alerts don&apos;t stop resources or spending.
          </p>
          <Card
            title="Alert conditions"
            description="Actual alerts fire when spend passes the amount. Forecasted alerts fire when spend is expected to pass it by the end of the period."
          >
            <div className="overflow-x-auto border-t border-[#eef2f7]">
              <table aria-label="Alert conditions" className="w-full min-w-[600px] text-left text-[13.5px]">
                <thead>
                  <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                    <th scope="col" className="px-5 py-2">Type</th>
                    <th scope="col" className="px-3 py-2">% of budget</th>
                    <th scope="col" className="px-3 py-2">Amount</th>
                    <th scope="col" className="px-3 py-2">Action group</th>
                    <th scope="col" className="w-12 px-3 py-2"><span className="sr-only">Delete</span></th>
                  </tr>
                </thead>
                <tbody>
                  {conditionRows.map((row, index) => {
                    const saved = index < conditions.length;
                    const percent = Number(row.percent);
                    return (
                      <tr key={row.id} className="border-b border-[#eef2f7] last:border-b-0">
                        <td className="px-5 py-2">
                          <select
                            aria-label="Type"
                            className="h-8 w-full rounded-md border border-[#8e8e97] bg-white px-2 text-[13.5px]"
                            value={row.type}
                            onChange={(event) => setConditions(upsert(conditions, { ...row, type: event.target.value as ConditionType }))}
                          >
                            <option value="Actual">Actual</option>
                            <option value="Forecasted">Forecasted</option>
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <TextInput
                            aria-label="% of budget"
                            inputMode="decimal"
                            value={row.percent}
                            placeholder="Enter %"
                            onChange={(event) => setConditions(upsert(conditions, { ...row, percent: event.target.value }))}
                          />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#334a68]">
                          {row.percent.trim() && Number.isFinite(percent) ? formatUsd((parsedAmount * percent) / 100) : "-"}
                        </td>
                        <td className="px-3 py-2">
                          <select aria-label="Action group" disabled title="Not part of this lab" className="h-8 w-full rounded-md border border-[#d7e2f2] bg-[#f8fafd] px-2 text-[13.5px] text-[#8b98aa]">
                            <option>None</option>
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          {saved && (
                            <IconButton label={`Delete condition ${index + 1}`} onClick={() => setConditions(conditions.filter((item) => item.id !== row.id))}>
                              <TrashIcon width={14} height={14} />
                            </IconButton>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="Alert recipients (email)" description="Everyone listed gets an email when an alert condition is met.">
            <ul className="space-y-2 border-t border-[#eef2f7] px-5 py-4">
              {emailRows.map((row, index) => (
                <li key={row.id} className="flex items-center gap-2">
                  <TextInput
                    aria-label="Alert recipient email"
                    type="email"
                    value={row.email}
                    placeholder="example@email.com"
                    onChange={(event) => setEmails(upsert(emails, { ...row, email: event.target.value }))}
                  />
                  {index < emails.length && (
                    <IconButton label={`Delete recipient ${index + 1}`} onClick={() => setEmails(emails.filter((item) => item.id !== row.id))}>
                      <TrashIcon width={14} height={14} />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Language preference">
            <div className="max-w-sm border-t border-[#eef2f7] px-5 py-4">
              <Field id="budget-language" label="Language">
                <Select
                  id="budget-language"
                  value={language}
                  onChange={setLanguage}
                  options={["Default", "English (United States)", "English (United Kingdom)", "Español", "Français"].map((value) => ({ value, label: value }))}
                />
              </Field>
            </div>
          </Card>
        </div>
      )}

      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="sticky bottom-0 mt-5 flex flex-wrap gap-2 border-t border-[#d7e2f2] bg-[#f5f5f5] py-3">
        <Button disabled={step === "details"} onClick={() => goTo("details")}>
          &lt; Previous
        </Button>
        {step === "details" ? (
          <Button key="next" type="button" variant="primary" onClick={() => goTo("alerts")}>
            Next &gt;
          </Button>
        ) : (
          <Button key="submit" type="submit" variant="primary">
            {existing ? "Save" : "Create"}
          </Button>
        )}
        <Button variant="ghost" onClick={cancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Past months and this month's forecast, with the budget amount as a dashed line. */
function SpendHistoryChart({ sim, budget }: { sim: CostState; budget: number }) {
  const bars = MONTHS.map((month) =>
    month === CURRENT_MONTH
      ? { label: `${month.short} (forecast)`, value: forecastMonth(sim), forecast: true }
      : { label: month.short, value: monthCost(month, sim.resources), forecast: false },
  );
  const width = 300;
  const height = 150;
  const pad = { left: 40, right: 8, top: 10, bottom: 22 };
  const max = Math.max(...bars.map((bar) => bar.value), budget, 1) * 1.15;
  const innerH = height - pad.top - pad.bottom;
  const slot = (width - pad.left - pad.right) / bars.length;
  const y = (value: number) => pad.top + innerH - (value / max) * innerH;
  return (
    <figure className="rounded-lg border border-[#d7e2f2] p-3">
      <figcaption className="text-[12.5px] font-semibold">Spend history (simulated)</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Spend history chart" className="mt-1 h-auto w-full">
        {[0, max / 2, max].map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke="#eef2f7" />
            <text x={pad.left - 4} y={y(tick) + 3} textAnchor="end" fontSize="9" fill="#8b98aa">
              ${tick.toFixed(0)}
            </text>
          </g>
        ))}
        {bars.map((bar, index) => {
          const x = pad.left + index * slot + slot * 0.2;
          return (
            <g key={bar.label}>
              <rect
                x={x}
                y={y(bar.value)}
                width={slot * 0.6}
                height={pad.top + innerH - y(bar.value)}
                rx="2"
                fill={bar.forecast ? "#9db3d9" : "#2453d4"}
              />
              <text x={x + slot * 0.3} y={height - 6} textAnchor="middle" fontSize="9" fill="#536780">
                {bar.label}
              </text>
            </g>
          );
        })}
        {budget > 0 && (
          <line x1={pad.left} x2={width - pad.right} y1={y(budget)} y2={y(budget)} stroke="#b52b3a" strokeDasharray="5 4" />
        )}
      </svg>
      <p className="text-[11.5px] text-[#536780]">{budget > 0 ? `Dashed line: budget ${formatUsd(budget)}` : "Enter an amount to compare."}</p>
    </figure>
  );
}

/* ---------------------------------------------------------------------- */
/* Cost alerts                                                            */
/* ---------------------------------------------------------------------- */

function CostAlertsView({ sim, go }: { sim: CostState; go: Go }) {
  const rows = alertStatuses(sim)
    .filter((status) => status.triggered)
    .map((status, index) => ({ ...status, key: `${status.budget}-${status.condition.type}-${status.condition.percent}-${index}` }));
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), cmCrumb(go), { label: "Cost alerts" }]} />
      <BladeTitle title="Cost Management | Cost alerts" subtitle={`Scope: ${SUBSCRIPTION_NAME}`} />
      <CommandBar>
        <Command label="+ Add" onClick={() => go({ name: "create-budget" })} />
        <Command label="Manage" />
        <Command label="Dismiss" />
        <Command label="Refresh" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Cost alerts"
        rows={rows}
        rowKey={(row) => row.key}
        minWidth={760}
        emptyTitle="No alerts"
        emptyBody="Alerts show here when a budget alert condition is met."
        columns={[
          { header: "Type", cell: () => "Budget" },
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "edit-budget", budget: row.budget })}>{row.budget}</RowLink> },
          {
            header: "Condition",
            cell: (row) => `${row.condition.type} cost ≥ ${row.condition.percent}% (${formatUsd(row.amount)})`,
          },
          { header: "Alert date", cell: (row) => (row.date ? formatDay(row.date) : "-") },
          { header: "Status", cell: () => <StatusIndicator tone="error">Active</StatusIndicator> },
          { header: "Scope", cell: () => SUBSCRIPTION_NAME },
        ]}
      />
      <p className="mt-2 text-[12px] text-[#536780]">Alerts are evaluated against simulated spend. No emails are sent.</p>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Cost analysis                                                          */
/* ---------------------------------------------------------------------- */

const CHART_COLORS = ["#2453d4", "#142d4e", "#5b8def", "#9db3d9", "#6b7f99", "#c6d6f2"];

function CostChart({
  periods,
  groups,
  budget,
  title,
}: {
  periods: string[];
  groups: Array<{ name: string; values: number[] }>;
  budget?: number;
  title: string;
}) {
  const width = 640;
  const height = 220;
  const pad = { left: 48, right: 12, top: 12, bottom: 26 };
  const totals = periods.map((_, index) => groups.reduce((sum, group) => sum + group.values[index], 0));
  const max = Math.max(...totals, budget ?? 0, 1) * 1.1;
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / Math.max(periods.length, 1);
  const barWidth = Math.max(slot * 0.65, 2);
  const y = (value: number) => pad.top + innerH - (value / max) * innerH;
  const labelIndexes = new Set([0, Math.floor((periods.length - 1) / 2), periods.length - 1]);

  return (
    <figure className="rounded-xl border border-[#d7e2f2] bg-white p-4">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title} chart`} className="h-auto w-full">
        {[0, max / 2, max].map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke="#eef2f7" />
            <text x={pad.left - 6} y={y(tick) + 4} textAnchor="end" fontSize="10" fill="#8b98aa">
              ${tick.toFixed(0)}
            </text>
          </g>
        ))}
        {periods.map((period, index) => {
          let base = 0;
          const x = pad.left + index * slot + (slot - barWidth) / 2;
          return (
            <g key={period}>
              {groups.map((group, groupIndex) => {
                const value = group.values[index];
                const top = y(base + value);
                const bottom = y(base);
                base += value;
                return value > 0 ? (
                  <rect key={group.name} x={x} y={top} width={barWidth} height={bottom - top} fill={CHART_COLORS[groupIndex % CHART_COLORS.length]} />
                ) : null;
              })}
              {labelIndexes.has(index) && (
                <text
                  x={x + barWidth / 2}
                  y={height - 8}
                  textAnchor={index === 0 && periods.length > 1 ? "start" : index === periods.length - 1 && periods.length > 1 ? "end" : "middle"}
                  fontSize="10"
                  fill="#536780"
                >
                  {period}
                </text>
              )}
            </g>
          );
        })}
        {budget !== undefined && budget > 0 && (
          <line x1={pad.left} x2={width - pad.right} y1={y(budget)} y2={y(budget)} stroke="#b52b3a" strokeDasharray="5 4" />
        )}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[#334a68]">
        {groups.map((group, index) => (
          <li key={group.name} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />
            {group.name}
          </li>
        ))}
        {budget !== undefined && budget > 0 && (
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0 w-4 border-t-2 border-dashed border-[#b52b3a]" />
            Budget {formatUsd(budget)}
          </li>
        )}
      </ul>
    </figure>
  );
}

const VIEW_LABELS: Record<AnalysisSettings["view"], string> = {
  accumulated: "Accumulated costs",
  daily: "Daily costs",
  service: "Cost by service",
};

function CostAnalysisView({
  sim,
  go,
  onChange,
}: {
  sim: CostState;
  go: Go;
  onChange: (settings: AnalysisSettings) => string | null;
}) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const settings = sim.analysis;
  const breakdown = costBreakdown(sim);
  const tagKeys = costTagKeys(sim);
  const budget = labBudget(sim) ?? sim.budgets[0];
  const accumulated = settings.view === "accumulated";
  const groups = breakdown.groups.map((group) => {
    if (!accumulated) return group;
    let running = 0;
    return { ...group, values: group.values.map((value) => (running += value)) };
  });
  const effectiveGroupBy: GroupBy = settings.view === "service" ? "Service name" : settings.groupBy;
  const tagGrouping = effectiveGroupBy.startsWith("tag:");

  const change = (patch: Partial<AnalysisSettings>) => setError(onChange({ ...settings, ...patch }));

  const groupOptions = [
    { value: "none", label: "None" },
    { value: "Resource group name", label: "Resource group name" },
    { value: "Service name", label: "Service name" },
    { value: "Resource type", label: "Resource type" },
    { value: "Resource", label: "Resource" },
    ...(tagKeys.length > 0
      ? tagKeys.map((key) => ({ value: `tag:${key}`, label: `Tag: ${key}` }))
      : [{ value: "tag:", label: "Tag: no tags found on resources", disabled: true }]),
  ];

  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), cmCrumb(go), { label: "Cost analysis" }]} />
      <BladeTitle title="Cost Management | Cost analysis" subtitle={`Scope: ${SUBSCRIPTION_NAME}`} />
      <CommandBar>
        <Command label="Save" />
        <Command label="Download" />
        <Command label="Add filter" />
        <Command label="Refresh" />
      </CommandBar>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Field id={`${id}-view`} label="View">
          <Select
            id={`${id}-view`}
            value={settings.view}
            onChange={(value) => change({ view: value as AnalysisSettings["view"] })}
            options={(Object.keys(VIEW_LABELS) as Array<AnalysisSettings["view"]>).map((value) => ({ value, label: VIEW_LABELS[value] }))}
          />
        </Field>
        <Field id={`${id}-range`} label="Date range">
          <Select
            id={`${id}-range`}
            value={settings.range}
            onChange={(value) => change({ range: value as AnalysisSettings["range"] })}
            options={[
              { value: "this-month", label: `This month (${CURRENT_MONTH.label})` },
              { value: "last-3-months", label: "Last 3 months" },
            ]}
          />
        </Field>
        <Field id={`${id}-group`} label="Group by">
          <Select
            id={`${id}-group`}
            value={effectiveGroupBy}
            disabled={settings.view === "service"}
            onChange={(value) => change({ groupBy: value as GroupBy })}
            options={groupOptions}
          />
        </Field>
      </div>
      {settings.view === "service" && (
        <p className="-mt-2 mb-4 text-[12.5px] text-[#536780]">Cost by service always groups by Service name. Pick another view to change Group by.</p>
      )}
      {error && (
        <div className="mb-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}

      <dl className="mb-4 grid gap-4 rounded-xl border border-[#d7e2f2] bg-white px-5 py-4 sm:grid-cols-3">
        <KeyValue label="Actual cost (USD)">
          <span className="text-[22px] font-bold">{formatUsd(breakdown.total)}</span>
        </KeyValue>
        <KeyValue label="Forecast (USD), this month">
          <span className="text-[22px] font-bold">{formatUsd(forecastMonth(sim))}</span>
        </KeyValue>
        <KeyValue label={budget ? `Budget: ${budget.name}` : "Budget"}>
          <span className="text-[22px] font-bold">{budget ? formatUsd(budget.amount) : "None"}</span>
        </KeyValue>
      </dl>

      <CostChart
        title={VIEW_LABELS[settings.view]}
        periods={breakdown.periods}
        groups={groups}
        budget={accumulated && settings.range === "this-month" ? budget?.amount : undefined}
      />
      {tagGrouping && (
        <p className="mt-2 text-[12.5px] text-[#536780]">
          Tags only label costs from when they were applied. Earlier usage, and resources without the tag, show as Untagged.
        </p>
      )}

      <div className="mt-4">
        <DataTable
          variant="azure"
          label="Cost breakdown"
          rows={breakdown.groups}
          rowKey={(group) => group.name}
          minWidth={420}
          columns={[
            { header: groupByLabel(effectiveGroupBy) === "None" ? "Name" : groupByLabel(effectiveGroupBy), cell: (group) => group.name },
            { header: "Cost (USD)", cell: (group) => formatUsd(group.total), className: "font-mono" },
            { header: "Share", cell: (group) => `${percentOf(group.total, breakdown.total).toFixed(1)}%` },
          ]}
        />
      </div>
      <p className="mt-2 text-[12px] text-[#536780]">Costs are simulated.</p>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Resource groups and resources                                          */
/* ---------------------------------------------------------------------- */

function ResourceGroupsView({ go }: { go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Resource groups" }]} />
      <BladeTitle title="Resource groups" subtitle="Default Directory" />
      <CommandBar>
        <Command label="+ Create" />
        <Command label="Manage view" />
        <Command label="Refresh" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Resource groups"
        rows={[{ name: RESOURCE_GROUP }]}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={520}
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "group", page: "overview" })}>{row.name}</RowLink> },
          { header: "Subscription", cell: () => SUBSCRIPTION_NAME },
          { header: "Location", cell: () => LOCATION },
        ]}
      />
    </div>
  );
}

function GroupOverview({
  sim,
  go,
  onOpen,
  onAssign,
}: {
  sim: CostState;
  go: Go;
  onOpen: (name: string) => void;
  onAssign: (names: string[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <div>
      <ResourceHeader
        title={RESOURCE_GROUP}
        subtitle="Resource group"
        icon={<GridIcon width={20} height={20} />}
        crumbs={[homeCrumb(go), { label: "Resource groups", onClick: () => go({ name: "resource-groups" }) }, { label: RESOURCE_GROUP }]}
      />
      <CommandBar>
        <Command label="+ Create" />
        <Command label="Manage view" />
        <Command label="Delete resource group" />
        <Command label="Refresh" />
        <Command
          label="Assign tags"
          disabled={selected.length === 0}
          title={selected.length === 0 ? "Select resources first" : undefined}
          onClick={() => onAssign(selected)}
        />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        columns={2}
        items={[
          { label: "Subscription", value: SUBSCRIPTION_NAME },
          { label: "Subscription ID", value: <span className="font-mono text-[12.5px]">{SUBSCRIPTION_ID}</span> },
          { label: "Location", value: LOCATION },
          {
            label: "Tags",
            value: (
              <>
                {tagText(sim.groupTags) || "None"}{" "}
                <Button variant="link" onClick={() => go({ name: "group", page: "tags" })}>
                  (edit)
                </Button>
              </>
            ),
          },
        ]}
      />
      <h2 className="mb-2 font-[family-name:var(--font-inter)] text-[16px] font-bold">Resources</h2>
      <DataTable
        variant="azure"
        label="Resources"
        rows={sim.resources}
        rowKey={(row) => row.name}
        selectable
        multiSelect
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Filter for any field..."
        minWidth={720}
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => onOpen(row.name)}>{row.name}</RowLink> },
          { header: "Type", text: (row) => row.type, cell: (row) => row.type },
          { header: "Location", cell: () => LOCATION },
          { header: "Tags", text: (row) => tagText(row.tags), cell: (row) => tagText(row.tags) || <span className="text-[#8b98aa]">-</span> },
        ]}
      />
    </div>
  );
}

function ResourceOverview({ resource, onDelete, onTags }: { resource: AzureResource; onDelete: () => void; onTags: () => void }) {
  return (
    <div>
      <CommandBar>
        {resource.type === "Virtual machine" && (
          <>
            <Command label="Connect" />
            <Command label="Start" />
            <Command label="Restart" />
            <Command label="Stop" />
          </>
        )}
        {resource.type === "Storage account" && <Command label="Open in Explorer" />}
        <Command label="Move" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
        <Command label="Refresh" />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        columns={2}
        items={[
          { label: "Resource group", value: RESOURCE_GROUP },
          { label: "Location", value: LOCATION },
          { label: "Subscription", value: SUBSCRIPTION_NAME },
          { label: "Subscription ID", value: <span className="font-mono text-[12.5px]">{SUBSCRIPTION_ID}</span> },
          { label: "Configuration", value: resource.detail },
          { label: "Cost this month (simulated)", value: formatUsd(monthCost(CURRENT_MONTH, [resource])) },
          {
            label: "Tags",
            value: (
              <>
                {tagText(resource.tags) || "None"}{" "}
                <Button variant="link" onClick={onTags}>
                  (edit)
                </Button>
              </>
            ),
          },
        ]}
      />
    </div>
  );
}

interface TagRow {
  id: number;
  name: string;
  value: string;
}

const toTagRows = (tags: Record<string, string>): TagRow[] => Object.entries(tags).map(([name, value], index) => ({ id: index + 1, name, value }));
const fromTagRows = (rows: TagRow[]) => rows.filter((row) => row.name.trim() || row.value.trim()).map((row) => ({ name: row.name, value: row.value }));

/** The portal's Name : Value grid, with an empty row at the end for the next tag. */
function TagGrid({ rows, onChange }: { rows: TagRow[]; onChange: (rows: TagRow[]) => void }) {
  const display = [...rows, { id: nextId(rows), name: "", value: "" }];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_2rem] gap-2 text-[12.5px] font-semibold text-[#334a68]">
        <span>Name</span>
        <span aria-hidden="true" />
        <span>Value</span>
        <span aria-hidden="true" />
      </div>
      {display.map((row, index) => (
        <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_2rem] items-center gap-2">
          <TextInput
            aria-label="Tag name"
            value={row.name}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => onChange(upsert(rows, { ...row, name: event.target.value }))}
          />
          <span aria-hidden="true" className="text-[#536780]">:</span>
          <TextInput
            aria-label="Tag value"
            value={row.value}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => onChange(upsert(rows, { ...row, value: event.target.value }))}
          />
          {index < rows.length ? (
            <IconButton label={`Delete tag ${row.name || index + 1}`} onClick={() => onChange(rows.filter((item) => item.id !== row.id))}>
              <TrashIcon width={14} height={14} />
            </IconButton>
          ) : (
            <span />
          )}
        </div>
      ))}
    </div>
  );
}

function TagsPage({
  tags,
  note,
  onApply,
}: {
  tags: Record<string, string>;
  note?: ReactNode;
  onApply: (tags: Array<{ name: string; value: string }>) => string | null;
}) {
  const [rows, setRows] = useState<TagRow[]>(() => toTagRows(tags));
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-[13px] text-[#4b607a]">
        Tags are name/value pairs that let you categorize resources and view consolidated billing by applying the same tag to
        multiple resources and resource groups. Tag names are case-insensitive and tag values are case-sensitive.
      </p>
      {note && <Alert kind="info">{note}</Alert>}
      <Card>
        <div className="px-5 py-4">
          <TagGrid
            rows={rows}
            onChange={(next) => {
              setRows(next);
              setError(null);
            }}
          />
        </div>
      </Card>
      {error && <Alert kind="error">{error}</Alert>}
      <div className="flex gap-2">
        <Button variant="primary" onClick={() => setError(onApply(fromTagRows(rows)))}>
          Apply
        </Button>
        <Button
          onClick={() => {
            setRows(toTagRows(tags));
            setError(null);
          }}
        >
          Discard changes
        </Button>
      </div>
    </div>
  );
}

function AssignTagsPanel({
  names,
  onClose,
  onSave,
}: {
  names: string[];
  onClose: () => void;
  onSave: (tags: Array<{ name: string; value: string }>) => string | null;
}) {
  const [rows, setRows] = useState<TagRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Assign tags"
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(onSave(fromTagRows(rows)))}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4 text-[13px]">
        <p className="text-[#4b607a]">
          Tags are added to each selected resource. Existing tags with the same name are replaced; other tags stay.
        </p>
        <div>
          <p className="font-semibold">Selected resources ({names.length})</p>
          <ul className="mt-1 list-disc pl-5 text-[#334a68]">
            {names.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
        <TagGrid
          rows={rows}
          onChange={(next) => {
            setRows(next);
            setError(null);
          }}
        />
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function LocksPage({
  sim,
  scope,
  header,
  onAdd,
  onDelete,
}: {
  sim: CostState;
  scope: string;
  header: ReactNode;
  onAdd: () => void;
  onDelete: (scope: string, name: string) => void;
}) {
  const locks = effectiveLocks(sim, scope);
  return (
    <div>
      {header}
      <CommandBar>
        <Command label="+ Add" onClick={onAdd} />
        <Command label="Subscription" />
        <Command label="Resource group" />
        <Command label="Refresh" />
      </CommandBar>
      <p className="mb-3 max-w-3xl text-[13px] text-[#4b607a]">
        Locks stop people in your organization from accidentally deleting or changing important resources. A lock applies to
        everyone, including owners, and resources inherit locks from their resource group.
      </p>
      <DataTable
        variant="azure"
        label="Locks"
        rows={locks}
        rowKey={(lock) => `${lock.scope}/${lock.name}`}
        minWidth={640}
        emptyTitle="This resource has no locks"
        emptyBody="Select + Add to add a lock."
        columns={[
          { header: "Lock name", cell: (lock) => lock.name },
          { header: "Lock type", cell: (lock) => lockTypeLabel(lock.level) },
          { header: "Scope", cell: (lock) => lock.scope },
          { header: "Notes", cell: (lock) => lock.notes || <span className="text-[#8b98aa]">-</span> },
          {
            header: "Actions",
            cell: (lock) => (
              <button
                type="button"
                aria-label={`Delete lock ${lock.name}`}
                onClick={() => onDelete(lock.scope, lock.name)}
                className="font-medium text-[#2453d4] hover:underline"
              >
                Delete
              </button>
            ),
          },
        ]}
      />
    </div>
  );
}

function AddLockPanel({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (input: { name: string; level: LockLevel; notes: string }) => string | null;
}) {
  const [name, setName] = useState("");
  const [level, setLevel] = useState<LockLevel | "">("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit() {
    if (!name.trim()) {
      setError("Lock name is required.");
      return;
    }
    if (!level) {
      setError("Lock type is required.");
      return;
    }
    setError(onAdd({ name, level, notes }));
  }

  return (
    <Modal
      title="Add lock"
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={submit}>
            OK
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="lock-name" label="Lock name">
          <TextInput id="lock-name" value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field
          id="lock-type"
          label="Lock type"
          description="Delete: users can read and modify the resource, but can't delete it. Read-only: users can read the resource, but can't delete or update it."
        >
          <Select
            id="lock-type"
            value={level}
            onChange={(value) => setLevel(value as LockLevel)}
            options={[
              { value: "", label: "Select a lock type", disabled: true },
              { value: "ReadOnly", label: "Read-only" },
              { value: "CanNotDelete", label: "Delete" },
            ]}
          />
        </Field>
        <Field id="lock-notes" label="Notes">
          <textarea id="lock-notes" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} className={textareaClass} />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function DeleteResourceDialog({ resource, onClose, onConfirm }: { resource: AzureResource; onClose: () => void; onConfirm: () => void }) {
  return (
    <ConfirmDialog
      title={`Delete ${resource.type.toLowerCase()}`}
      description={
        <p>
          Deleting <span className="font-semibold">{resource.name}</span> permanently deletes it and all of its data. This can&apos;t be
          undone.
        </p>
      }
      phrase={resource.name}
      confirmLabel="Delete"
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}

function AccessKeysPage({ onShow }: { onShow: () => string | null }) {
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <CommandBar>
        <Command
          label={shown ? "Hide keys" : "Show keys"}
          onClick={() => {
            if (shown) {
              setShown(false);
              return;
            }
            const problem = onShow();
            setError(problem);
            setShown(!problem);
          }}
        />
        <Command label="Set rotation reminder" />
        <Command label="Refresh" />
      </CommandBar>
      <p className="mb-3 max-w-3xl text-[13px] text-[#4b607a]">
        Access keys authenticate your applications&apos; requests to this storage account. Store them securely, for example in
        a key vault.
      </p>
      {error && (
        <div className="mb-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {["key1", "key2"].map((key, index) => (
          <Card key={key} title={key}>
            <dl className="border-t border-[#eef2f7] px-5 py-4">
              <KeyValue label="Key">
                <span className="break-all font-mono text-[12.5px]">
                  {shown ? `SIMULATED${index + 1}+k7Qp2vXc9LmN4rT8wYb1Zs6Fh3Jd0Ga5Ue==` : "••••••••••••••••••••••••••••••"}
                </span>
              </KeyValue>
            </dl>
          </Card>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-[#536780]">These keys are simulated.</p>
    </div>
  );
}
