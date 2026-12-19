"use client";

import { useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  accountUri,
  backupLabel,
  cosmosLabTasks,
  cosmosProjectResources,
  createAccount,
  createContainer,
  createInitialCosmosState,
  DEFAULT_QUERY,
  deleteAccount,
  deleteContainer,
  deleteItem,
  findAccount,
  findContainer,
  findDatabase,
  itemPartitionValue,
  LOCATIONS,
  locationName,
  migrateToContinuous,
  NEW_ITEM_TEMPLATE,
  parseItem,
  runQuery,
  saveItem,
  SUBSCRIPTION,
  TIER_LABELS,
  validateCreateAccount,
  validateNewContainer,
  valueAtPath,
  viewQueryStats,
  withSystemProperties,
  type BackupChoice,
  type CapacityMode,
  type Container,
  type ContinuousTier,
  type CosmosAccount,
  type CosmosResult,
  type CosmosState,
  type CreateAccountInput,
  type Database,
  type JsonObject,
  type Location,
  type NewContainerInput,
  type QueryRun,
  type SaveTarget,
} from "@/lib/console/cosmos-sim";
import type { NavGroup } from "./console-shell";
import { ConfirmDialog, Modal } from "./dialogs";
import { ChevronDownIcon, ChevronRightIcon, CloseIcon, PlayIcon, PlusIcon, RefreshIcon, TableGlyph, TrashIcon } from "./icons";
import {
  AzureCreateWizard,
  Command,
  CommandBar,
  DataTable,
  DeploymentComplete,
  DetailsCard,
  LabConsoleFrame,
  nowIso,
  RadioCards,
  ResourceHeader,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  textareaClass,
  useConsole,
  useLabState,
} from "./kit";
import { Breadcrumbs, FormSection } from "./page-parts";
import { Alert, Button, Card, Field, KeyValue, TextInput } from "./ui";

type AccountPage = "overview" | "activity" | "data-explorer" | "backup";

type View =
  | { name: "list" }
  | { name: "select-api" }
  | { name: "create" }
  | { name: "deployment"; account: string; deploymentName: string; resourceGroup: string }
  | { name: "account"; account: string; page: AccountPage; newContainer?: boolean };

type Dialog =
  | { kind: "delete-account"; account: string }
  | { kind: "delete-container"; account: string; database: string; container: string }
  | { kind: "change-backup"; account: string }
  | null;

const API_NAME = "Azure Cosmos DB for NoSQL";
const ACCOUNT_TYPE = "Azure Cosmos DB account";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "numeric",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "UTC",
});
const formatDate = (iso: string) => `${dateFormat.format(new Date(iso))} UTC`;
const capacityLabel = (mode: CapacityMode) => (mode === "serverless" ? "Serverless" : "Provisioned throughput");
const pretty = (value: unknown) => JSON.stringify(value, null, 4);
const PAGE_TITLES: Record<AccountPage, string> = {
  overview: "Overview",
  activity: "Activity log",
  "data-explorer": "Data Explorer",
  backup: "Backup & Restore",
};

/** "Microsoft.Azure.CosmosDB-20261214100000", made in the click handler. */
function deploymentNameFor(iso: string) {
  return `Microsoft.Azure.CosmosDB-${iso.slice(0, 19).replace(/\D/g, "")}`;
}

export function CosmosConsole() {
  const [sim, setSim] = useLabState<CosmosState>(createInitialCosmosState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "list" }, { entries: { cosmos: { name: "list" } } });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => cosmosLabTasks(sim), [sim]);

  function run(result: CosmosResult, success?: string, next?: View): string | null {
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

  const account = "account" in view ? findAccount(sim, view.account) : undefined;
  const inAccount = view.name === "account" && account;
  const page = view.name === "account" ? view.page : null;
  const openPage = (name: string, next: AccountPage) => go({ name: "account", account: name, page: next });

  const navGroups: NavGroup[] = inAccount
    ? [
        {
          label: "",
          items: [
            { label: "Overview", active: page === "overview", onSelect: () => openPage(account.name, "overview") },
            { label: "Activity log", active: page === "activity", onSelect: () => openPage(account.name, "activity") },
            { label: "Access control (IAM)" },
            { label: "Tags" },
            { label: "Quick start" },
            { label: "Notifications" },
            { label: "Data Explorer", active: page === "data-explorer", onSelect: () => openPage(account.name, "data-explorer") },
          ],
        },
        {
          label: "Settings",
          items: [
            { label: "Features" },
            { label: "Replicate data globally" },
            { label: "Default consistency" },
            { label: "Backup & Restore", active: page === "backup", onSelect: () => openPage(account.name, "backup") },
            { label: "Networking" },
            { label: "Keys" },
          ],
        },
        {
          label: "Navigate",
          items: [{ label: "All Azure Cosmos DB accounts", onSelect: () => go({ name: "list" }) }],
        },
      ]
    : [
        {
          label: "Services",
          items: [
            { label: "Azure Cosmos DB", active: true, onSelect: () => go({ name: "list" }) },
            { label: "Resource groups" },
            { label: "All resources" },
          ],
        },
        { label: "Monitoring", items: [{ label: "Activity log" }, { label: "Cost Management" }] },
      ];

  let content: ReactNode;
  if (view.name === "list") {
    content = (
      <AccountListView
        sim={sim}
        onCreate={() => go({ name: "select-api" })}
        onOpen={(name) => openPage(name, "overview")}
        onDelete={(name) => setDialog({ kind: "delete-account", account: name })}
      />
    );
  } else if (view.name === "select-api") {
    content = <SelectApiView go={go} />;
  } else if (view.name === "create") {
    content = (
      <CreateAccountView
        sim={sim}
        go={go}
        onCreate={(input) => {
          const now = nowIso();
          return run(createAccount(sim, input, now), undefined, {
            name: "deployment",
            account: input.name.trim(),
            deploymentName: deploymentNameFor(now),
            resourceGroup: input.resourceGroup.trim(),
          });
        }}
      />
    );
  } else if (view.name === "deployment") {
    content = (
      <DeploymentComplete
        deploymentName={view.deploymentName}
        resourceGroup={view.resourceGroup}
        subscription={SUBSCRIPTION}
        resources={[{ name: view.account, type: "Microsoft.DocumentDB/databaseAccounts" }]}
        onOpen={() => openPage(view.account, "overview")}
      />
    );
  } else if (!account) {
    content = (
      <Alert kind="error" title="Resource not found">
        The Azure Cosmos DB account no longer exists.{" "}
        <button type="button" className="font-semibold underline" onClick={() => go({ name: "list" })}>
          Go to Azure Cosmos DB
        </button>
      </Alert>
    );
  } else {
    const header = (
      <ResourceHeader
        title={view.page === "overview" ? account.name : `${account.name} | ${PAGE_TITLES[view.page]}`}
        subtitle={ACCOUNT_TYPE}
        icon={<TableGlyph width={20} height={20} />}
        crumbs={[
          { label: "Home", onClick: () => go({ name: "list" }) },
          { label: "Azure Cosmos DB", onClick: () => go({ name: "list" }) },
          { label: account.name },
        ]}
      />
    );
    let body: ReactNode;
    switch (view.page) {
      case "overview":
        body = (
          <OverviewPage
            account={account}
            onAddContainer={() => go({ name: "account", account: account.name, page: "data-explorer", newContainer: true })}
            onDataExplorer={() => openPage(account.name, "data-explorer")}
            onDelete={() => setDialog({ kind: "delete-account", account: account.name })}
          />
        );
        break;
      case "activity":
        body = <ActivityPage account={account} />;
        break;
      case "backup":
        body = <BackupPage account={account} onChange={() => setDialog({ kind: "change-backup", account: account.name })} />;
        break;
      case "data-explorer":
        body = (
          <DataExplorer
            key={`${account.name}-${view.newContainer ? "new" : "open"}`}
            account={account}
            queries={sim.queries}
            startWithNewContainer={Boolean(view.newContainer)}
            onCreateContainer={(input) =>
              run(createContainer(sim, account.name, input, nowIso()), `Successfully created container ${input.containerId.trim()}`)
            }
            onDeleteContainer={(database, container) => setDialog({ kind: "delete-container", account: account.name, database, container })}
            onSaveItem={(database, container, text, target) => {
              const result = saveItem(sim, account.name, database, container, text, target, nowIso());
              if (!result.ok) {
                return { error: result.error };
              }
              setSim(result.state);
              setFlash(null);
              const parsed = parseItem(text);
              const saved = findAccount(result.state, account.name);
              const savedDb = saved && findDatabase(saved, database);
              const savedContainer = saved && findContainer(saved, database, container);
              const item =
                parsed.ok && savedContainer
                  ? savedContainer.items.find(
                      (entry) => entry.body.id === parsed.body.id && itemPartitionValue(savedContainer, entry) === itemPartitionValue(savedContainer, { ...entry, body: parsed.body }),
                    )
                  : undefined;
              if (!item || !savedContainer || !savedDb) {
                return { error: "The item was saved but can't be shown." };
              }
              return {
                key: rowKeyOf(savedContainer, item.body),
                shown: withSystemProperties(savedContainer, savedDb.rid, item),
              };
            }}
            onDeleteItem={(database, container, id, partitionValue) =>
              run(deleteItem(sim, account.name, database, container, id, partitionValue), "Successfully deleted the item.")
            }
            onRunQuery={(database, container, text) => {
              const result = runQuery(sim, account.name, database, container, text);
              if (!result.ok) {
                return { error: result.error };
              }
              setSim(result.state);
              return { index: result.state.queries.length - 1 };
            }}
            onViewStats={(index) => setSim((current) => viewQueryStats(current, index))}
          />
        );
        break;
    }
    content = (
      <>
        {header}
        {body}
      </>
    );
  }

  const dialogAccount = dialog ? findAccount(sim, dialog.account) : undefined;

  return (
    <LabConsoleFrame
      labId="nosql-database"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel="Azure Cosmos DB"
      productIcon={<TableGlyph width={14} height={14} />}
      navTitle={inAccount ? account.name : "Cloud Sim portal"}
      regionLabel={account ? locationName(account.location) : "Global"}
      navGroups={navGroups}
      resources={() => cosmosProjectResources(sim)}
    >
      {content}

      {dialog?.kind === "delete-account" && dialogAccount && (
        <ConfirmDialog
          title={`Delete Azure Cosmos DB account "${dialogAccount.name}"`}
          description={
            <p>
              Deleting the account permanently deletes every database, container and item in it. You can&apos;t undo this.
            </p>
          }
          phrase={dialogAccount.name}
          confirmLabel="Delete"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            run(deleteAccount(sim, dialogAccount.name), `Deleted Azure Cosmos DB account '${dialogAccount.name}'.`, { name: "list" });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "delete-container" && dialogAccount && (
        <ConfirmDialog
          title="Delete Container"
          description={
            <p>
              Deleting {dialog.container} permanently removes the container and all of its items from {dialog.database}. A container&apos;s
              partition key can&apos;t be changed, so deleting and recreating it is how you pick a new one.
            </p>
          }
          phrase={dialog.container}
          confirmLabel="OK"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            run(
              deleteContainer(sim, dialogAccount.name, dialog.database, dialog.container, nowIso()),
              `Successfully deleted container ${dialog.container}`,
            );
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "change-backup" && dialogAccount && (
        <ChangeBackupPanel
          account={dialogAccount}
          onClose={() => setDialog(null)}
          onSave={(tier) => {
            const error = run(
              migrateToContinuous(sim, dialogAccount.name, tier, nowIso()),
              `Successfully updated the backup policy of ${dialogAccount.name} to ${TIER_LABELS[tier]}.`,
            );
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
    </LabConsoleFrame>
  );
}

const rowKeyOf = (container: Container, body: JsonObject) =>
  `${String(body.id)}|${JSON.stringify(valueAtPath(body, container.partitionKey) ?? null)}`;

/* ---------------------------------------------------------------------- */
/* Account list, API choice and create blade                              */
/* ---------------------------------------------------------------------- */

function AccountListView({
  sim,
  onCreate,
  onOpen,
  onDelete,
}: {
  sim: CosmosState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onDelete: (name: string) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const chosen = selected.filter((name) => findAccount(sim, name));
  return (
    <div>
      <Breadcrumbs items={[{ label: "Home" }, { label: "Azure Cosmos DB" }]} />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">Azure Cosmos DB</h1>
      <p className="mb-3 text-[12.5px] text-[#536780]">{SUBSCRIPTION}</p>
      <CommandBar>
        <Command label="Create" icon={<PlusIcon width={14} height={14} />} onClick={onCreate} />
        <Command label="Restore" />
        <Command label="Manage view" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => setSelected((value) => [...value])} />
        <Command label="Export to CSV" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} disabled={chosen.length === 0} onClick={() => chosen[0] && onDelete(chosen[0])} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Azure Cosmos DB accounts"
        rows={sim.accounts}
        rowKey={(account) => account.name}
        selectable
        selected={chosen}
        onSelect={setSelected}
        filterPlaceholder="Filter for any field..."
        minWidth={720}
        emptyTitle="No Azure Cosmos DB accounts to display"
        emptyBody="An Azure Cosmos DB account holds your databases and containers and gives them a unique endpoint."
        emptyAction={
          <Button variant="primary" onClick={onCreate}>
            Create Azure Cosmos DB account
          </Button>
        }
        columns={[
          { header: "Name", text: (account) => account.name, cell: (account) => <RowLink onClick={() => onOpen(account.name)}>{account.name}</RowLink> },
          { header: "Type", cell: () => ACCOUNT_TYPE },
          { header: "Resource group", text: (account) => account.resourceGroup, cell: (account) => account.resourceGroup },
          { header: "Location", text: (account) => locationName(account.location), cell: (account) => locationName(account.location) },
          { header: "Subscription", cell: () => SUBSCRIPTION },
        ]}
      />
    </div>
  );
}

const API_OPTIONS = [
  {
    name: "Azure Cosmos DB for NoSQL",
    description:
      "Azure Cosmos DB's core, native API for working with JSON documents. Query with a familiar SQL syntax and use client libraries for .NET, JavaScript, Python and Java.",
    recommended: true,
  },
  {
    name: "Azure Cosmos DB for PostgreSQL",
    description: "A fully managed relational database service for PostgreSQL with distributed query execution.",
  },
  {
    name: "Azure Cosmos DB for MongoDB",
    description: "A fully managed database service for apps written for MongoDB. Recommended if you're moving existing MongoDB workloads.",
  },
  {
    name: "Azure Cosmos DB for Apache Cassandra",
    description: "A fully managed Cassandra database service for apps written for Apache Cassandra.",
  },
  {
    name: "Azure Cosmos DB for Table",
    description: "A fully managed database service for apps written for Azure Table storage.",
  },
  {
    name: "Azure Cosmos DB for Apache Gremlin",
    description: "A fully managed graph database service that uses the Gremlin query language, for data with many relationships.",
  },
];

function SelectApiView({ go }: { go: (view: View) => void }) {
  return (
    <div>
      <Breadcrumbs
        items={[
          { label: "Home", onClick: () => go({ name: "list" }) },
          { label: "Azure Cosmos DB", onClick: () => go({ name: "list" }) },
          { label: "Create an Azure Cosmos DB account" },
        ]}
      />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">Create an Azure Cosmos DB account</h1>
      <h2 className="mt-4 font-[family-name:var(--font-inter)] text-[17px] font-bold">Which API best suits your workload?</h2>
      <p className="mt-1 max-w-3xl text-[13px] leading-5 text-[#4b607a]">
        Azure Cosmos DB is a fully managed NoSQL and relational database service. Each account uses one API, and you can&apos;t change
        it after the account is created.
      </p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {API_OPTIONS.map((option) => {
          const enabled = option.name === API_NAME;
          return (
            <li key={option.name}>
              <Card className="h-full">
                <div className="flex h-full flex-col px-5 py-4">
                  <p className={`flex flex-wrap items-center gap-2 text-[14px] font-bold ${enabled ? "" : "text-[#8b98aa]"}`}>
                    <TableGlyph width={16} height={16} />
                    {option.name}
                    {option.recommended && (
                      <span className="rounded-full bg-[#e8f5ed] px-1.5 py-0.5 text-[11px] font-semibold text-[#007048]">Recommended</span>
                    )}
                  </p>
                  <p className={`mt-1.5 flex-1 text-[12.5px] leading-5 ${enabled ? "text-[#536780]" : "text-[#a7b2c2]"}`}>{option.description}</p>
                  <div className="mt-3 flex gap-2">
                    <Button
                      variant={enabled ? "primary" : "secondary"}
                      disabled={!enabled}
                      title={enabled ? undefined : "Not part of this lab"}
                      aria-label={`Create ${option.name} account`}
                      onClick={() => go({ name: "create" })}
                    >
                      Create
                    </Button>
                    <Button variant="link" disabled title="Not part of this lab">
                      Learn more
                    </Button>
                  </div>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type CreateTab = "basics" | "global" | "networking" | "backup" | "encryption" | "tags" | "review";

const BACKUP_OPTIONS: Array<{ value: BackupChoice; label: string; description: string }> = [
  {
    value: "periodic",
    label: "Periodic",
    description: "Takes full backups at a set interval and keeps the latest copies. To restore, you open a support request.",
  },
  {
    value: "Continuous7Days",
    label: "Continuous (7 days)",
    description: "Provides a backup window of 7 days (168 hours). You can restore to any point in time within the window. This tier is free.",
  },
  {
    value: "Continuous30Days",
    label: "Continuous (30 days)",
    description: "Provides a backup window of 30 days (720 hours). You can restore to any point in time within the window. This tier has a cost.",
  },
];

function CreateAccountView({
  sim,
  go,
  onCreate,
}: {
  sim: CosmosState;
  go: (view: View) => void;
  onCreate: (input: CreateAccountInput) => string | null;
}) {
  const [tab, setTab] = useState<CreateTab>("basics");
  const [rgMode, setRgMode] = useState<"existing" | "new">(sim.resourceGroups.length > 0 ? "existing" : "new");
  const [existingRg, setExistingRg] = useState(sim.resourceGroups[0] ?? "");
  const [newRg, setNewRg] = useState("");
  const [name, setName] = useState("");
  const [location, setLocation] = useState<Location>("eastus");
  const [capacityMode, setCapacityMode] = useState<CapacityMode>("provisioned");
  const [freeTier, setFreeTier] = useState(false);
  const [backup, setBackup] = useState<BackupChoice>("periodic");
  const [showErrors, setShowErrors] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const input: CreateAccountInput = {
    resourceGroup: rgMode === "existing" ? existingRg : newRg,
    newResourceGroup: rgMode === "new",
    name,
    location,
    capacityMode,
    freeTier,
    backup,
  };
  const errors = validateCreateAccount(sim, input);
  const valid = !errors.name && !errors.resourceGroup;
  const nameError = name.trim() || showErrors ? errors.name : null;
  const cancel = () => go({ name: "list" });

  return (
    <AzureCreateWizard<CreateTab>
      title={`Create Azure Cosmos DB Account - ${API_NAME}`}
      breadcrumbs={[
        { label: "Home", onClick: cancel },
        { label: "Azure Cosmos DB", onClick: cancel },
        { label: "Select API option", onClick: () => go({ name: "select-api" }) },
        { label: `Create Azure Cosmos DB Account - ${API_NAME}` },
      ]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "global", label: "Global Distribution", enabled: false },
        { id: "networking", label: "Networking", enabled: false },
        { id: "backup", label: "Backup Policy", enabled: true },
        { id: "encryption", label: "Encryption", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={(next) => {
        if (next === "review") {
          setShowErrors(true);
        }
        setTab(next);
      }}
      valid={valid}
      onCancel={cancel}
      onCreate={() => setSubmitError(onCreate(input))}
    >
      {submitError && <Alert kind="error">{submitError}</Alert>}
      {tab === "basics" && (
        <>
          <p className="max-w-3xl text-[13px] leading-5 text-[#4b607a]">
            Azure Cosmos DB is a fully managed NoSQL database service for building scalable, high performance applications.
          </p>
          <FormSection title="Project Details" description="Select the subscription to manage deployed resources and costs. Use resource groups like folders to organize your resources.">
            <Field id="cosmos-subscription" label="Subscription">
              <Select id="cosmos-subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
            </Field>
            <div>
              {rgMode === "existing" ? (
                <Field id="cosmos-rg" label="Resource Group" error={showErrors ? errors.resourceGroup : null}>
                  <Select id="cosmos-rg" value={existingRg} onChange={setExistingRg} options={sim.resourceGroups.map((group) => ({ value: group, label: group }))} />
                </Field>
              ) : (
                <Field id="cosmos-rg" label="Resource Group" description="Create new. For example, rg-bakery." error={showErrors ? errors.resourceGroup : null}>
                  <TextInput
                    id="cosmos-rg"
                    value={newRg}
                    onChange={(event) => setNewRg(event.target.value)}
                    placeholder="rg-bakery"
                    autoComplete="off"
                    aria-invalid={Boolean(showErrors && errors.resourceGroup)}
                  />
                </Field>
              )}
              {sim.resourceGroups.length > 0 && (
                <Button variant="link" className="mt-1" onClick={() => setRgMode(rgMode === "existing" ? "new" : "existing")}>
                  {rgMode === "existing" ? "Create new" : "Use existing"}
                </Button>
              )}
            </div>
          </FormSection>
          <FormSection title="Instance Details">
            <Field
              id="cosmos-name"
              label="Account Name"
              description="3 to 44 characters: lowercase letters, numbers and hyphens. The name becomes part of the account URI, so it must be unique across Azure."
              error={nameError}
            >
              <TextInput
                id="cosmos-name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setSubmitError(null);
                }}
                placeholder="Enter account name"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(nameError)}
              />
            </Field>
            <fieldset>
              <legend className="text-[13px] font-semibold">Availability Zones</legend>
              <div className="mt-1.5 flex gap-4 text-[13px] text-[#a7b2c2]" title="Not part of this lab">
                <label className="flex items-center gap-2">
                  <input type="radio" name="cosmos-zones" disabled className="size-4" />
                  Enable
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="cosmos-zones" checked disabled readOnly className="size-4" />
                  Disable
                </label>
              </div>
            </fieldset>
            <Field id="cosmos-location" label="Location">
              <Select
                id="cosmos-location"
                value={location}
                onChange={(value) => setLocation(value as Location)}
                options={LOCATIONS.map((option) => ({ value: option.code, label: option.name }))}
              />
            </Field>
            <RadioCards<CapacityMode>
              legend="Capacity mode"
              name="cosmos-capacity"
              value={capacityMode}
              onChange={setCapacityMode}
              options={[
                {
                  value: "provisioned",
                  label: "Provisioned throughput",
                  description: "You set the request units per second (RU/s) and pay for them every hour, whether you use them or not. Best for steady traffic.",
                },
                {
                  value: "serverless",
                  label: "Serverless",
                  description: "You pay only for the request units each operation uses. Best for small apps with light or occasional traffic. Single region only.",
                },
              ]}
            />
            {capacityMode === "provisioned" && (
              <RadioCards<"apply" | "skip">
                legend="Apply Free Tier Discount"
                name="cosmos-free-tier"
                value={freeTier ? "apply" : "skip"}
                onChange={(value) => setFreeTier(value === "apply")}
                options={[
                  { value: "apply", label: "Apply", description: "The first 1000 RU/s and 25 GB of storage are free. One account per subscription." },
                  { value: "skip", label: "Do Not Apply" },
                ]}
              />
            )}
          </FormSection>
        </>
      )}
      {tab === "backup" && (
        <FormSection
          title="Backup Policy"
          description="Azure Cosmos DB backs up your data automatically, at no cost to throughput or performance. Choose how backups are taken and how you restore them."
        >
          <RadioCards<BackupChoice> legend="Backup policy" name="cosmos-backup" columns={1} value={backup} onChange={setBackup} options={BACKUP_OPTIONS} />
          {backup === "periodic" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="cosmos-interval" label="Backup interval">
                <TextInput id="cosmos-interval" value="240 Minute(s)" disabled readOnly />
              </Field>
              <Field id="cosmos-retention" label="Backup retention">
                <TextInput id="cosmos-retention" value="8 Hour(s)" disabled readOnly />
              </Field>
              <Field id="cosmos-copies" label="Copies of data retained">
                <TextInput id="cosmos-copies" value="2" disabled readOnly />
              </Field>
              <Field id="cosmos-redundancy" label="Backup storage redundancy">
                <Select
                  id="cosmos-redundancy"
                  value="geo"
                  onChange={() => undefined}
                  disabled
                  options={[{ value: "geo", label: "Geo-redundant backup storage" }]}
                />
              </Field>
            </div>
          ) : (
            <Alert kind="info">
              Once an account uses continuous backup, it can&apos;t go back to periodic backup. You can restore it yourself to any second
              in the backup window.
            </Alert>
          )}
        </FormSection>
      )}
      {tab === "review" && (
        <div className="space-y-4">
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource Group", input.resourceGroup.trim() || "(none)"],
              ["Location", locationName(location)],
              ["Account Name", name.trim() || "(none)"],
              ["API", API_NAME],
              ["Capacity mode", capacityLabel(capacityMode)],
              ...(capacityMode === "provisioned" ? ([["Apply Free Tier Discount", freeTier ? "Apply" : "Do Not Apply"]] as Array<[string, string]>) : []),
              ["Availability Zones", "Disable"],
            ]}
          />
          <ReviewSection
            title="Global Distribution"
            items={[
              ["Geo-Redundancy", "Disable"],
              ["Multi-region Writes", "Disable"],
            ]}
          />
          <ReviewSection title="Networking" items={[["Connectivity method", "Public endpoint (all networks)"]]} />
          <ReviewSection
            title="Backup Policy"
            items={
              backup === "periodic"
                ? [
                    ["Backup policy", "Periodic"],
                    ["Backup interval", "240 Minute(s)"],
                    ["Backup retention", "8 Hour(s)"],
                    ["Backup storage redundancy", "Geo-redundant backup storage"],
                  ]
                : [["Backup policy", TIER_LABELS[backup]]]
            }
          />
          <ReviewSection title="Encryption" items={[["Data Encryption", "Service-managed key"]]} />
        </div>
      )}
    </AzureCreateWizard>
  );
}

function ReviewSection({ title, items }: { title: string; items: Array<[string, string]> }) {
  return (
    <section>
      <h2 className="mb-2 text-[14px] font-bold">{title}</h2>
      <dl className="grid gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-[220px_minmax(0,1fr)]">
        {items.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-[#536780]">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/* ---------------------------------------------------------------------- */
/* Account pages                                                          */
/* ---------------------------------------------------------------------- */

function OverviewPage({
  account,
  onAddContainer,
  onDataExplorer,
  onDelete,
}: {
  account: CosmosAccount;
  onAddContainer: () => void;
  onDataExplorer: () => void;
  onDelete: () => void;
}) {
  const containers = account.databases.flatMap((database) => database.containers.map((container) => ({ database, container })));
  return (
    <div>
      <CommandBar>
        <Command label="Add Container" icon={<PlusIcon width={14} height={14} />} onClick={onAddContainer} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} />
        <Command label="Move" />
        <Command label="Delete Account" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
        <Command label="Data Explorer" onClick={onDataExplorer} />
        <Command label="Restore" />
        <Command label="Feedback" />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Status", value: <StatusIndicator tone="ok">Online</StatusIndicator> },
          { label: "Resource group", value: account.resourceGroup },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Location", value: locationName(account.location) },
          { label: "Read Locations", value: locationName(account.location) },
          { label: "Write Locations", value: locationName(account.location) },
          { label: "URI", value: <span className="font-mono text-[12.5px]">{accountUri(account.name)}</span> },
          { label: "API", value: "NoSQL" },
          { label: "Capacity mode", value: capacityLabel(account.capacityMode) },
          ...(account.capacityMode === "provisioned" ? [{ label: "Free Tier Discount", value: account.freeTier ? "Opted In" : "Opted Out" }] : []),
          { label: "Backup policy", value: backupLabel(account.backup) },
          { label: "Public network access", value: "All networks" },
        ]}
      />
      <Card title="Containers" count={containers.length}>
        {containers.length === 0 ? (
          <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#536780]">
            No containers yet. Use Add Container or Data Explorer to create a database and a container.
          </p>
        ) : (
          <ul className="divide-y divide-[#eef2f7] border-t border-[#eef2f7]">
            {containers.map(({ database, container }) => (
              <li key={`${database.id}/${container.id}`} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-[13px]">
                <span className="font-medium">
                  {database.id} / {container.id}
                </span>
                <span className="text-[#536780]">Partition key {container.partitionKey}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function ActivityPage({ account }: { account: CosmosAccount }) {
  return (
    <div>
      <CommandBar>
        <Command label="Activity" />
        <Command label="Edit columns" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} />
        <Command label="Export Activity Logs" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Activity log"
        rows={account.activity.map((entry, index) => ({ ...entry, key: `${index}` }))}
        rowKey={(entry) => entry.key}
        filterPlaceholder="Search"
        minWidth={640}
        columns={[
          { header: "Operation name", text: (entry) => entry.operation, cell: (entry) => entry.operation },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Succeeded</StatusIndicator> },
          { header: "Time stamp", cell: (entry) => formatDate(entry.time) },
          { header: "Subscription", cell: () => SUBSCRIPTION },
          { header: "Event initiated by", cell: () => "learner@sandbox" },
        ]}
      />
    </div>
  );
}

function BackupPage({ account, onChange }: { account: CosmosAccount; onChange: () => void }) {
  const [tab, setTab] = useState<"policies" | "restore">("policies");
  const policy = account.backup;
  return (
    <div>
      <Tabs
        label="Backup & Restore"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "policies", label: "Backup Policies" },
          { id: "restore", label: "Restore", disabled: true },
        ]}
      />
      <Card title="Backup policy">
        <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
          <KeyValue label="Backup policy mode">
            <span className="inline-flex flex-wrap items-center gap-2">
              {backupLabel(policy)}
              {policy.mode === "periodic" && (
                <Button variant="link" onClick={onChange} aria-label="Change backup policy mode">
                  Change
                </Button>
              )}
            </span>
          </KeyValue>
          {policy.mode === "periodic" ? (
            <>
              <KeyValue label="Backup interval">{policy.intervalMinutes} Minute(s)</KeyValue>
              <KeyValue label="Backup retention">{policy.retentionHours} Hour(s)</KeyValue>
              <KeyValue label="Copies of data retained">2</KeyValue>
              <KeyValue label="Backup storage redundancy">{policy.redundancy}</KeyValue>
              <KeyValue label="Restore">Open a support request to restore from one of the two latest backups.</KeyValue>
            </>
          ) : (
            <>
              <KeyValue label="Point in time restore">
                Restore to any second in the last {policy.tier === "Continuous7Days" ? "7 days" : "30 days"}.
              </KeyValue>
              <KeyValue label="Continuous backup since">{formatDate(policy.since)}</KeyValue>
              <KeyValue label="Restore">Self-service, from the Point In Time Restore pane.</KeyValue>
            </>
          )}
        </dl>
      </Card>
    </div>
  );
}

function ChangeBackupPanel({
  account,
  onClose,
  onSave,
}: {
  account: CosmosAccount;
  onClose: () => void;
  onSave: (tier: ContinuousTier) => string | null;
}) {
  const [choice, setChoice] = useState<BackupChoice>("periodic");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      side
      title="Change backup policy"
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" disabled={choice === "periodic"} onClick={() => choice !== "periodic" && setError(onSave(choice))}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] text-[#334a68]">
          {account.name} uses periodic backup. Choose a continuous backup tier to restore the account yourself to any point in time.
        </p>
        <RadioCards<BackupChoice> legend="Backup policy mode" name="cosmos-change-backup" columns={1} value={choice} onChange={setChoice} options={BACKUP_OPTIONS} />
        <Alert kind="warning" title="This migration is one-way">
          After you migrate from periodic to continuous mode, you can&apos;t switch the account back to periodic backup.
        </Alert>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Data Explorer                                                          */
/* ---------------------------------------------------------------------- */

type DeTab = { key: string; kind: "items" | "settings" | "query"; database: string; container: string; title: string };

type SaveResult = { error: string } | { key: string; shown: JsonObject };
type RunResult = { error: string } | { index: number };

function DataExplorer({
  account,
  queries,
  startWithNewContainer,
  onCreateContainer,
  onDeleteContainer,
  onSaveItem,
  onDeleteItem,
  onRunQuery,
  onViewStats,
}: {
  account: CosmosAccount;
  queries: QueryRun[];
  startWithNewContainer: boolean;
  onCreateContainer: (input: NewContainerInput) => string | null;
  onDeleteContainer: (database: string, container: string) => void;
  onSaveItem: (database: string, container: string, text: string, target: SaveTarget) => SaveResult;
  onDeleteItem: (database: string, container: string, id: string, partitionValue: string) => string | null;
  onRunQuery: (database: string, container: string, text: string) => RunResult;
  onViewStats: (index: number) => void;
}) {
  const [panelOpen, setPanelOpen] = useState(startWithNewContainer);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [tabs, setTabs] = useState<DeTab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [queryCount, setQueryCount] = useState(0);

  // Tabs for containers that were deleted disappear.
  const openTabs = tabs.filter((tab) => findContainer(account, tab.database, tab.container));
  const activeTab = openTabs.find((tab) => tab.key === active) ?? openTabs[openTabs.length - 1];
  const firstContainer = account.databases.flatMap((database) => database.containers.map((container) => ({ database: database.id, container: container.id })))[0];
  const target = activeTab ? { database: activeTab.database, container: activeTab.container } : firstContainer;

  function openTab(tab: DeTab) {
    setTabs((current) => (current.some((item) => item.key === tab.key) ? current : [...current, tab]));
    setActive(tab.key);
  }

  function newQuery() {
    if (!target) {
      return;
    }
    const number = queryCount + 1;
    setQueryCount(number);
    openTab({ key: `query-${number}`, kind: "query", database: target.database, container: target.container, title: `Query ${number}` });
  }

  function closeTab(key: string) {
    setTabs((current) => current.filter((tab) => tab.key !== key));
    if (active === key) {
      setActive(null);
    }
  }

  const toggle = (key: string) => setCollapsed((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));

  return (
    <div>
      <CommandBar>
        <Command label="New Container" icon={<PlusIcon width={14} height={14} />} onClick={() => setPanelOpen(true)} />
        <Command label="New Database" />
        <Command label="New SQL Query" onClick={target ? newQuery : undefined} title={target ? undefined : "Create a container first"} />
        <Command label="Open Query" />
        <Command label="Upload Item" />
        <Command label="Settings" />
      </CommandBar>
      <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        <nav aria-label="Data Explorer resources" className="rounded-xl border border-[#d7e2f2] bg-white p-3 text-[13px]">
          <p className="text-[11.5px] font-bold tracking-[0.06em] text-[#536780]">DATA</p>
          <p className="mt-0.5 text-[11.5px] text-[#8b98aa]">NOSQL API</p>
          {account.databases.length === 0 && <p className="mt-3 text-[12.5px] text-[#536780]">No databases yet. Select New Container to create one.</p>}
          <ul className="mt-2 space-y-0.5">
            {account.databases.map((database) => {
              const dbOpen = !collapsed.includes(database.id);
              return (
                <li key={database.id}>
                  <TreeButton level={0} expanded={dbOpen} onClick={() => toggle(database.id)}>
                    {database.id}
                  </TreeButton>
                  {dbOpen && (
                    <ul>
                      {database.containers.map((container) => {
                        const key = `${database.id}/${container.id}`;
                        const open = !collapsed.includes(key);
                        const base = { database: database.id, container: container.id };
                        return (
                          <li key={container.id}>
                            <TreeButton level={1} expanded={open} onClick={() => toggle(key)}>
                              {container.id}
                            </TreeButton>
                            {open && (
                              <ul>
                                <li>
                                  <TreeButton
                                    level={2}
                                    active={activeTab?.key === `items-${key}`}
                                    onClick={() => openTab({ ...base, key: `items-${key}`, kind: "items", title: "Items" })}
                                  >
                                    Items
                                  </TreeButton>
                                </li>
                                <li>
                                  <TreeButton
                                    level={2}
                                    active={activeTab?.key === `settings-${key}`}
                                    onClick={() => openTab({ ...base, key: `settings-${key}`, kind: "settings", title: "Settings" })}
                                  >
                                    Settings
                                  </TreeButton>
                                </li>
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0 rounded-xl border border-[#d7e2f2] bg-white">
          {openTabs.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="font-semibold">Welcome to Data Explorer</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] text-[#536780]">
                {firstContainer
                  ? "Open a container's Items to add JSON items, or start a New SQL Query."
                  : "Create a database and a container to start storing JSON items."}
              </p>
              {!firstContainer && (
                <Button variant="primary" className="mt-4" onClick={() => setPanelOpen(true)}>
                  New Container
                </Button>
              )}
            </div>
          ) : (
            <>
              <div role="tablist" aria-label="Open tabs" className="no-scrollbar flex overflow-x-auto border-b border-[#d7e2f2]">
                {openTabs.map((tab) => {
                  const selected = tab.key === activeTab?.key;
                  return (
                    <div
                      key={tab.key}
                      className={`flex shrink-0 items-center border-b-2 ${selected ? "border-[#2453d4]" : "border-transparent"}`}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setActive(tab.key)}
                        className={`whitespace-nowrap py-2 pl-3 pr-1 text-[13px] ${selected ? "font-semibold text-[#1d42b0]" : "font-medium text-[#4b607a]"}`}
                      >
                        {tab.kind === "query" ? tab.title : `${tab.title} (${tab.container})`}
                      </button>
                      <button
                        type="button"
                        aria-label={`Close ${tab.title}`}
                        onClick={() => closeTab(tab.key)}
                        className="mr-1 grid size-6 place-items-center rounded-full text-[#8b98aa] hover:bg-[#eef2f7]"
                      >
                        <CloseIcon width={12} height={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
              {openTabs.map((tab) => {
                const database = findDatabase(account, tab.database)!;
                const container = findContainer(account, tab.database, tab.container)!;
                return (
                  <div key={tab.key} hidden={tab.key !== activeTab?.key} className="p-4">
                    {tab.kind === "items" && (
                      <ItemsTab
                        database={database}
                        container={container}
                        onSave={(text, saveTarget) => onSaveItem(tab.database, tab.container, text, saveTarget)}
                        onDelete={(id, partitionValue) => onDeleteItem(tab.database, tab.container, id, partitionValue)}
                      />
                    )}
                    {tab.kind === "settings" && (
                      <SettingsTab account={account} container={container} onDelete={() => onDeleteContainer(tab.database, tab.container)} />
                    )}
                    {tab.kind === "query" && (
                      <QueryTab
                        title={tab.title}
                        container={container}
                        queries={queries}
                        onRun={(text) => onRunQuery(tab.database, tab.container, text)}
                        onViewStats={onViewStats}
                      />
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>

      {panelOpen && (
        <NewContainerPanel
          account={account}
          onClose={() => setPanelOpen(false)}
          onCreate={(input) => {
            const error = onCreateContainer(input);
            if (!error) {
              setPanelOpen(false);
              const databaseId = input.databaseId.trim();
              setCollapsed((current) => current.filter((key) => key !== databaseId && key !== `${databaseId}/${input.containerId.trim()}`));
            }
            return error;
          }}
        />
      )}
    </div>
  );
}

function TreeButton({
  level,
  expanded,
  active,
  onClick,
  children,
}: {
  level: 0 | 1 | 2;
  expanded?: boolean;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const indent = ["pl-1", "pl-5", "pl-10"][level];
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left ${indent} ${
        active ? "bg-[#edf3ff] font-semibold text-[#1d42b0]" : "hover:bg-[#f5f8fc]"
      }`}
    >
      {expanded !== undefined &&
        (expanded ? <ChevronDownIcon width={12} height={12} className="shrink-0" /> : <ChevronRightIcon width={12} height={12} className="shrink-0" />)}
      {level < 2 && <TableGlyph width={13} height={13} className="shrink-0 text-[#536780]" />}
      <span className="truncate">{children}</span>
    </button>
  );
}

function NewContainerPanel({
  account,
  onClose,
  onCreate,
}: {
  account: CosmosAccount;
  onClose: () => void;
  onCreate: (input: NewContainerInput) => string | null;
}) {
  const formId = useId();
  const [databaseMode, setDatabaseMode] = useState<"new" | "existing">("new");
  const [newDatabase, setNewDatabase] = useState("");
  const [existingDatabase, setExistingDatabase] = useState(account.databases[0]?.id ?? "");
  const [containerId, setContainerId] = useState("");
  const [partitionKey, setPartitionKey] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const input: NewContainerInput = {
    databaseMode,
    databaseId: databaseMode === "new" ? newDatabase : existingDatabase,
    containerId,
    partitionKey,
  };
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
              <input type="radio" name="cosmos-db-mode" checked={databaseMode === "new"} onChange={() => setDatabaseMode("new")} className="size-4 accent-[#2453d4]" />
              Create new
            </label>
            <label className={`flex items-center gap-2 ${account.databases.length === 0 ? "text-[#a7b2c2]" : ""}`}>
              <input
                type="radio"
                name="cosmos-db-mode"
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
              <Field id="cosmos-new-db" label={<span className="sr-only">New database id</span>} error={showErrors ? errors.database : null}>
                <TextInput
                  id="cosmos-new-db"
                  value={newDatabase}
                  onChange={(event) => setNewDatabase(event.target.value)}
                  placeholder="Type a new database id"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={Boolean(showErrors && errors.database)}
                />
              </Field>
            ) : (
              <Field id="cosmos-existing-db" label={<span className="sr-only">Existing database id</span>} error={showErrors ? errors.database : null}>
                <Select
                  id="cosmos-existing-db"
                  value={existingDatabase}
                  onChange={setExistingDatabase}
                  options={account.databases.map((database) => ({ value: database.id, label: database.id }))}
                />
              </Field>
            )}
          </div>
        </fieldset>
        {account.capacityMode === "serverless" ? (
          <Alert kind="info">
            This is a serverless account, so you don&apos;t set throughput. You&apos;re billed for the request units (RUs) each operation
            uses.
          </Alert>
        ) : (
          <Alert kind="info">This account uses provisioned throughput. New containers get 400 RU/s (manual), billed every hour.</Alert>
        )}
        <Field
          id="cosmos-container-id"
          label="Container id"
          description="Unique within the database."
          error={showErrors ? errors.container : null}
        >
          <TextInput
            id="cosmos-container-id"
            value={containerId}
            onChange={(event) => setContainerId(event.target.value)}
            placeholder="e.g., Container1"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(showErrors && errors.container)}
          />
        </Field>
        <Field
          id="cosmos-partition-key"
          label="Partition key"
          description="The partition key spreads your data across partitions. Choose a property with many different values that most queries filter on. It can't be changed later."
          error={showErrors ? errors.partitionKey : null}
        >
          <TextInput
            id="cosmos-partition-key"
            value={partitionKey}
            onChange={(event) => setPartitionKey(event.target.value)}
            placeholder="/pk"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(showErrors && errors.partitionKey)}
          />
        </Field>
        <Button variant="link" disabled title="Not part of this lab">
          + Add hierarchical partition key
        </Button>
        <FormSection title="Unique keys">
          <Button variant="link" disabled title="Not part of this lab">
            + Add unique key
          </Button>
        </FormSection>
        {error && <Alert kind="error">{error}</Alert>}
      </form>
    </Modal>
  );
}

function ItemsTab({
  database,
  container,
  onSave,
  onDelete,
}: {
  database: Database;
  container: Container;
  onSave: (text: string, target: SaveTarget) => SaveResult;
  onDelete: (id: string, partitionValue: string) => string | null;
}) {
  const editorId = useId();
  const [selected, setSelected] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [baseline, setBaseline] = useState("");
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const pkName = container.partitionKey;
  const rows = container.items.map((item) => ({ item, key: rowKeyOf(container, item.body) }));
  const current = rows.find((row) => row.key === selected);
  const isNew = selected === "new";
  const dirty = text !== baseline;

  function select(key: string) {
    const row = rows.find((entry) => entry.key === key);
    if (!row) {
      return;
    }
    const shown = pretty(withSystemProperties(container, database.rid, row.item));
    setSelected(key);
    setText(shown);
    setBaseline(shown);
    setError(null);
  }

  function newItem() {
    setSelected("new");
    setText(NEW_ITEM_TEMPLATE);
    setBaseline("");
    setError(null);
  }

  function save() {
    const target: SaveTarget = current ? { kind: "update", id: String(current.item.body.id), partitionValue: itemPartitionValue(container, current.item) } : { kind: "new" };
    const result = onSave(text, target);
    if ("error" in result) {
      setError({ title: current ? "Update item failed" : "Create item failed", message: result.error });
      return;
    }
    const shown = pretty(result.shown);
    setSelected(result.key);
    setText(shown);
    setBaseline(shown);
    setError(null);
  }

  function discard() {
    if (current) {
      select(current.key);
    } else {
      setSelected(null);
      setText("");
      setBaseline("");
      setError(null);
    }
  }

  const pkCell = (body: JsonObject) => {
    const value = valueAtPath(body, pkName);
    return value === undefined ? "" : typeof value === "string" ? value : JSON.stringify(value);
  };

  return (
    <div>
      <div role="toolbar" aria-label="Item commands" className="mb-3 flex flex-wrap items-center gap-1 border-b border-[#eef2f7] pb-2">
        <Command label="New Item" icon={<PlusIcon width={14} height={14} />} onClick={newItem} />
        <Command label={current ? "Update" : "Save"} onClick={isNew || (current && dirty) ? save : undefined} title={isNew || current ? undefined : "Select or create an item first"} />
        <Command label="Discard" onClick={(isNew || current) && dirty ? discard : undefined} title="Discard changes" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={current ? () => setConfirmDelete(true) : undefined} title={current ? undefined : "Select an item first"} />
        <Command label="Upload Item" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} />
      </div>
      <p className="mb-3 rounded-md bg-[#f5f8fc] px-3 py-1.5 font-mono text-[12.5px] text-[#334a68]">SELECT * FROM c</p>
      <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
        <div className="overflow-x-auto rounded-lg border border-[#d7e2f2]">
          <table aria-label={`Items in ${container.id}`} className="w-full min-w-[220px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                <th scope="col" className="px-3 py-2">id</th>
                <th scope="col" className="px-3 py-2">{pkName}</th>
              </tr>
            </thead>
            <tbody>
              {isNew && (
                <tr className="bg-[#edf3ff]">
                  <td className="px-3 py-1.5 italic text-[#536780]" colSpan={2}>
                    New item
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <tr key={row.key} className={`border-b border-[#eef2f7] last:border-b-0 ${row.key === selected ? "bg-[#edf3ff]" : "hover:bg-[#f8fafd]"}`}>
                  <td className="whitespace-nowrap px-3 py-1.5">
                    <RowLink onClick={() => select(row.key)}>{String(row.item.body.id)}</RowLink>
                  </td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-[#334a68]">{pkCell(row.item.body)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && !isNew && <p className="px-3 py-4 text-[12.5px] text-[#536780]">No items yet. Select New Item to add one.</p>}
        </div>
        <div className="min-w-0">
          {selected ? (
            <>
              <label htmlFor={editorId} className="sr-only">
                Item editor
              </label>
              <textarea
                id={editorId}
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  setError(null);
                }}
                spellCheck={false}
                rows={16}
                className={textareaClass}
                aria-invalid={Boolean(error)}
              />
            </>
          ) : (
            <p className="rounded-lg border border-dashed border-[#d7e2f2] px-4 py-8 text-center text-[13px] text-[#536780]">
              Select an item to see it, or select New Item.
            </p>
          )}
          {error && (
            <div className="mt-3">
              <Alert kind="error" title={error.title}>
                {error.message}
              </Alert>
            </div>
          )}
        </div>
      </div>
      {confirmDelete && current && (
        <Modal
          title="Delete item"
          onClose={() => setConfirmDelete(false)}
          footer={
            <>
              <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  onDelete(String(current.item.body.id), itemPartitionValue(container, current.item));
                  setConfirmDelete(false);
                  setSelected(null);
                  setText("");
                  setBaseline("");
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          <p className="text-[13.5px] leading-6 text-[#334a68]">Are you sure you want to delete the selected item?</p>
        </Modal>
      )}
    </div>
  );
}

function SettingsTab({ account, container, onDelete }: { account: CosmosAccount; container: Container; onDelete: () => void }) {
  const [tab, setTab] = useState<"settings" | "indexing" | "partition">("settings");
  return (
    <div>
      <div role="toolbar" aria-label="Container commands" className="mb-3 flex flex-wrap items-center gap-1 border-b border-[#eef2f7] pb-2">
        <Command label="Save" />
        <Command label="Discard" />
        <Command label="Delete Container" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
      </div>
      <Tabs
        label="Container settings"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "settings", label: "Settings" },
          { id: "indexing", label: "Indexing Policy", disabled: true },
          { id: "partition", label: "Partition Keys" },
        ]}
      />
      {tab === "settings" ? (
        <dl className="grid gap-4 sm:grid-cols-2">
          <KeyValue label="Time to Live">Off</KeyValue>
          <KeyValue label="Geospatial Configuration">Geography</KeyValue>
          <KeyValue label="Throughput">{account.capacityMode === "serverless" ? "Serverless: billed per request unit" : "400 RU/s (manual)"}</KeyValue>
          <KeyValue label="Created">{formatDate(container.createdAt)}</KeyValue>
        </dl>
      ) : (
        <dl className="grid gap-4 sm:grid-cols-2">
          <KeyValue label="Partition key">{container.partitionKey}</KeyValue>
          <KeyValue label="Kind">Hash</KeyValue>
          <KeyValue label="Version">2</KeyValue>
          <KeyValue label="Change partition key">A container&apos;s partition key can&apos;t be changed. Create a new container instead.</KeyValue>
        </dl>
      )}
    </div>
  );
}

function QueryTab({
  title,
  container,
  queries,
  onRun,
  onViewStats,
}: {
  title: string;
  container: Container;
  queries: QueryRun[];
  onRun: (text: string) => RunResult;
  onViewStats: (index: number) => void;
}) {
  const editorId = useId();
  const [text, setText] = useState(DEFAULT_QUERY);
  const [runIndex, setRunIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resultTab, setResultTab] = useState<"results" | "stats">("results");
  const run = runIndex === null ? undefined : queries[runIndex];

  function execute() {
    const result = onRun(text);
    if ("error" in result) {
      setError(result.error);
      setRunIndex(null);
      return;
    }
    setError(null);
    setRunIndex(result.index);
    if (resultTab === "stats") {
      onViewStats(result.index);
    }
  }

  function showTab(next: "results" | "stats") {
    setResultTab(next);
    if (next === "stats" && runIndex !== null) {
      onViewStats(runIndex);
    }
  }

  const stats = run?.stats;
  return (
    <div>
      <div role="toolbar" aria-label="Query commands" className="mb-3 flex flex-wrap items-center gap-1 border-b border-[#eef2f7] pb-2">
        <Command label="Execute Query" icon={<PlayIcon width={14} height={14} />} onClick={execute} />
        <Command label="Save Query" />
        <Command label="Download Query" />
        <Command label="Copy Query" />
      </div>
      <label htmlFor={editorId} className="sr-only">
        {title} text
      </label>
      <textarea
        id={editorId}
        value={text}
        onChange={(event) => setText(event.target.value)}
        spellCheck={false}
        rows={4}
        className={textareaClass}
      />
      <p className="mt-1 text-[12px] text-[#536780]">
        Querying {container.id}. Filter on {container.partitionKey.replace("/", "c.")} to read a single partition.
      </p>
      <div className="mt-4">
        {error ? (
          <Alert kind="error" title="Query failed">
            {error}
          </Alert>
        ) : !run ? (
          <p className="rounded-lg border border-dashed border-[#d7e2f2] px-4 py-6 text-center text-[13px] text-[#536780]">
            Select Execute Query to see the results.
          </p>
        ) : (
          <>
            <Tabs
              label="Query results"
              active={resultTab}
              onChange={showTab}
              tabs={[
                { id: "results", label: "Results" },
                { id: "stats", label: "Query Stats" },
              ]}
            />
            {resultTab === "results" ? (
              <div>
                <p className="mb-2 text-[12.5px] text-[#334a68]">
                  {run.results.length === 0 ? "No results" : `Results 1 - ${run.results.length}`}
                </p>
                <pre aria-label="Query results JSON" className="max-h-96 overflow-auto rounded-lg bg-[#f5f8fc] p-3 font-mono text-[12px] leading-5 text-[#142d4e]">
                  {pretty(run.results)}
                </pre>
              </div>
            ) : (
              stats && (
                <div>
                  <div className="overflow-x-auto rounded-lg border border-[#d7e2f2]">
                    <table aria-label="Query Stats" className="w-full min-w-[420px] text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                          <th scope="col" className="px-3 py-2">Metric</th>
                          <th scope="col" className="px-3 py-2">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(
                          [
                            ["Request Charge", `${stats.requestCharge} RUs`],
                            ["Showing Results", stats.outputCount === 0 ? "0 - 0" : `1 - ${stats.outputCount}`],
                            ["Retrieved document count", String(stats.retrievedCount)],
                            ["Retrieved document size", `${stats.retrievedSize} bytes`],
                            ["Output document count", String(stats.outputCount)],
                            ["Output document size", `${stats.outputSize} bytes`],
                            ["Index hit document count", String(stats.indexHitCount)],
                            ["Query engine execution time", `${stats.executionTimeMs} ms`],
                            ["Round Trips", "1"],
                          ] as Array<[string, string]>
                        ).map(([label, value]) => (
                          <tr key={label} className="border-b border-[#eef2f7] last:border-b-0">
                            <th scope="row" className="whitespace-nowrap px-3 py-1.5 font-medium text-[#334a68]">{label}</th>
                            <td className="whitespace-nowrap px-3 py-1.5">{value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-2 text-[12.5px] text-[#536780]">
                    {stats.crossPartition
                      ? "This query had no partition key filter, so it fanned out to every partition."
                      : `This query was scoped to one partition (${container.partitionKey} = ${run.partitionValue}).`}{" "}
                    Request charges are simulated.
                  </p>
                </div>
              )
            )}
          </>
        )}
      </div>
    </div>
  );
}
