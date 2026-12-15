"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  activateTables,
  AT_SCALE_ITEMS,
  createInitialDynamoState,
  createTable,
  DEFAULT_CREATE_TABLE,
  deleteItems,
  deleteTable,
  displayValue,
  dynamoLabTasks,
  dynamoProjectResources,
  efficiency,
  FILTER_CONDITIONS,
  findTable,
  fromPlain,
  itemKey,
  itemSize,
  itemToJson,
  KEY_TYPE_LABELS,
  parseItemJson,
  putItem,
  rcuAtScale,
  readItems,
  REGION_LABEL,
  SORT_OPERATORS,
  sortedItems,
  TABLE_NAME_RULE,
  tableArn,
  toPlain,
  updatePitr,
  validateCreateTable,
  type AttributeValue,
  type CreateTableInput,
  type DynamoResult,
  type DynamoState,
  type FilterCondition,
  type Item,
  type KeyType,
  type ReadFilter,
  type ReadRun,
  type SortOperator,
  type Table,
} from "@/lib/console/dynamodb-sim";
import type { NavGroup } from "./console-shell";
import { ConfirmDialog, Modal } from "./dialogs";
import { PlusIcon, TableGlyph, TrashIcon } from "./icons";
import {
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
  textareaClass,
  Toggle,
  useConsole,
  type Column,
} from "./kit";
import { Breadcrumbs, FormSection } from "./page-parts";
import { Alert, Button, Card, Field, inputClass, KeyValue, TextInput } from "./ui";

type TableTab = "overview" | "indexes" | "monitor" | "global-tables" | "backups" | "exports" | "additional-settings";

type View =
  | { name: "dashboard" }
  | { name: "tables" }
  | { name: "create-table" }
  | { name: "table"; table: string; tab: TableTab }
  | { name: "edit-pitr"; table: string }
  | { name: "explore"; table: string | null }
  | { name: "create-item"; table: string }
  | { name: "backups" };

type Dialog = { kind: "delete-table"; table: string } | { kind: "delete-items"; table: string; keys: string[] } | null;

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "UTC",
});
const formatDate = (iso: string) => `${dateFormat.format(new Date(iso))} (UTC)`;
const formatBytes = (bytes: number) => (bytes < 1024 ? `${bytes} bytes` : `${(bytes / 1024).toFixed(1)} kilobytes`);
const tableClassLabel = (table: Table) => (table.tableClass === "STANDARD" ? "DynamoDB Standard" : "DynamoDB Standard-IA");
const keyLabel = (key: { name: string; type: KeyType } | null) => (key ? `${key.name} (${KEY_TYPE_LABELS[key.type]})` : "-");

const ddbCrumb = (go: (view: View) => void) => ({ label: "DynamoDB", onClick: () => go({ name: "dashboard" }) });

export function DynamoDbConsole() {
  const [sim, setSim] = useState<DynamoState>(createInitialDynamoState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "dashboard" }, { entries: { dynamodb: { name: "dashboard" } } });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => dynamoLabTasks(sim), [sim]);

  function run(result: DynamoResult, success?: string, next?: View): string | null {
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

  /** Opening a table or refreshing finishes table creation. */
  function open(next: View) {
    setSim((current) => activateTables(current));
    go(next);
  }

  const section = view.name;
  const navGroups: NavGroup[] = [
    {
      label: "",
      items: [
        { label: "Dashboard", active: section === "dashboard", onSelect: () => go({ name: "dashboard" }) },
        {
          label: "Tables",
          active: ["tables", "create-table", "table", "edit-pitr"].includes(section),
          onSelect: () => go({ name: "tables" }),
        },
        {
          label: "Explore items",
          active: ["explore", "create-item"].includes(section),
          onSelect: () => open({ name: "explore", table: sim.tables[0]?.name ?? null }),
        },
        { label: "PartiQL editor" },
        { label: "Backups", active: section === "backups", onSelect: () => go({ name: "backups" }) },
        { label: "Exports to S3" },
        { label: "Imports from S3" },
        { label: "Integrations" },
        { label: "Reserved capacity" },
        { label: "Settings" },
      ],
    },
    {
      label: "DAX",
      items: [{ label: "Clusters" }, { label: "Subnet groups" }, { label: "Parameter groups" }, { label: "Events" }],
    },
  ];

  let content: ReactNode;
  switch (view.name) {
    case "dashboard":
      content = <DashboardView sim={sim} go={go} open={open} />;
      break;
    case "tables":
      content = (
        <TablesView
          sim={sim}
          go={go}
          open={open}
          onRefresh={() => setSim((current) => activateTables(current))}
          onDelete={(table) => setDialog({ kind: "delete-table", table })}
        />
      );
      break;
    case "create-table":
      content = (
        <CreateTableView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const error = run(createTable(sim, input, nowIso()), undefined, { name: "tables" });
            if (!error) {
              setFlash({ kind: "info", message: `Creating the ${input.name.trim()} table. It will be available for use shortly.` });
            }
            return error;
          }}
        />
      );
      break;
    case "table": {
      const table = findTable(sim, view.table);
      content = table ? (
        <TableDetailView
          table={table}
          tab={view.tab}
          go={go}
          open={open}
          onTab={(tab) => state.setView({ ...view, tab })}
          onDelete={() => setDialog({ kind: "delete-table", table: table.name })}
        />
      ) : (
        <Alert kind="error">Requested resource not found: Table: {view.table} not found</Alert>
      );
      break;
    }
    case "edit-pitr": {
      const table = findTable(sim, view.table);
      content = table ? (
        <EditPitrView
          table={table}
          go={go}
          onSave={(input) =>
            run(updatePitr(sim, table.name, input, nowIso()), `Point-in-time recovery settings for ${table.name} were saved.`, {
              name: "table",
              table: table.name,
              tab: "backups",
            })
          }
        />
      ) : (
        <Alert kind="error">Requested resource not found: Table: {view.table} not found</Alert>
      );
      break;
    }
    case "explore": {
      const table = view.table ? findTable(sim, view.table) : sim.tables[0];
      content = (
        <ExploreView
          key={table?.name ?? "none"}
          sim={sim}
          table={table ?? null}
          go={go}
          open={open}
          onRun={(name, request) => {
            const result = readItems(sim, name, request);
            if (!result.ok) {
              return { error: result.error, run: null };
            }
            setSim(result.state);
            return { error: null, run: result.state.runs[result.state.runs.length - 1] };
          }}
          onDelete={(keys) => table && setDialog({ kind: "delete-items", table: table.name, keys })}
        />
      );
      break;
    }
    case "create-item": {
      const table = findTable(sim, view.table);
      content = table ? (
        <CreateItemView
          table={table}
          go={go}
          onCreate={(item) => run(putItem(sim, table.name, item, "create"), "The item has been saved successfully.", { name: "explore", table: table.name })}
        />
      ) : (
        <Alert kind="error">Requested resource not found</Alert>
      );
      break;
    }
    case "backups":
      content = <BackupsView sim={sim} go={go} open={open} />;
      break;
  }

  return (
    <LabConsoleFrame
      labId="nosql-database"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel="DynamoDB"
      productIcon={<TableGlyph width={14} height={14} />}
      navTitle="DynamoDB"
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => dynamoProjectResources(sim)}
    >
      {content}

      {dialog?.kind === "delete-table" && (
        <ConfirmDialog
          title={`Delete table: ${dialog.table}?`}
          description={
            <p>
              Deleting the table permanently removes all of its items. You can&apos;t undo this. Point-in-time recovery backups are
              deleted with it.
            </p>
          }
          phrase="confirm"
          confirmLabel="Delete"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            run(deleteTable(sim, dialog.table), `The ${dialog.table} table was deleted.`, { name: "tables" });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "delete-items" && (
        <Modal
          title={`Delete ${dialog.keys.length} item(s)?`}
          onClose={() => setDialog(null)}
          footer={
            <>
              <Button onClick={() => setDialog(null)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  run(deleteItems(sim, dialog.table, dialog.keys), `${dialog.keys.length} item(s) deleted.`, { name: "explore", table: dialog.table });
                  setDialog(null);
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          <p className="text-[13.5px] leading-6 text-[#334a68]">The selected items are permanently deleted from {dialog.table}.</p>
        </Modal>
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Dashboard, tables and backups                                          */
/* ---------------------------------------------------------------------- */

function DashboardView({ sim, go, open }: { sim: DynamoState; go: (view: View) => void; open: (view: View) => void }) {
  return (
    <div>
      <PageHeading title="Dashboard" info />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Create resources" description="Create a table to store and access your data.">
          <div className="border-t border-[#eef2f7] px-5 py-4">
            <Button variant="primary" onClick={() => go({ name: "create-table" })}>
              Create table
            </Button>
          </div>
        </Card>
        <Card title="Tables" count={sim.tables.length} description={`Tables in ${REGION_LABEL}`}>
          <ul className="divide-y divide-[#eef2f7] border-t border-[#eef2f7]">
            {sim.tables.length === 0 && <li className="px-5 py-4 text-[13px] text-[#536780]">No tables yet.</li>}
            {sim.tables.map((table) => (
              <li key={table.name} className="flex items-center justify-between gap-3 px-5 py-3">
                <RowLink onClick={() => open({ name: "table", table: table.name, tab: "overview" })}>{table.name}</RowLink>
                <TableStatus table={table} />
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Alarms (0)" description="CloudWatch alarms for your tables aren't part of this lab." />
        <Card title="DAX clusters (0)" description="In-memory caching isn't part of this lab." />
      </div>
    </div>
  );
}

function TableStatus({ table }: { table: Table }) {
  return table.status === "ACTIVE" ? <StatusIndicator tone="ok">Active</StatusIndicator> : <StatusIndicator tone="pending">Creating</StatusIndicator>;
}

function TablesView({
  sim,
  go,
  open,
  onRefresh,
  onDelete,
}: {
  sim: DynamoState;
  go: (view: View) => void;
  open: (view: View) => void;
  onRefresh: () => void;
  onDelete: (table: string) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const chosen = selected.filter((name) => findTable(sim, name));
  return (
    <div>
      <Breadcrumbs items={[ddbCrumb(go), { label: "Tables" }]} />
      <DataTable
        label="Tables"
        title="Tables"
        rows={sim.tables}
        rowKey={(table) => table.name}
        selectable
        selected={chosen}
        onSelect={setSelected}
        filterPlaceholder="Find tables"
        minWidth={980}
        actions={
          <>
            <RefreshButton onClick={onRefresh} />
            <Button disabled={chosen.length === 0} onClick={() => onDelete(chosen[0])}>
              Delete
            </Button>
            <Button variant="primary" onClick={() => go({ name: "create-table" })}>
              Create table
            </Button>
          </>
        }
        emptyTitle="No tables"
        emptyBody="You don't have any tables in this account in this AWS Region."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "create-table" })}>
            Create table
          </Button>
        }
        columns={[
          {
            header: "Name",
            text: (table) => table.name,
            cell: (table) => <RowLink onClick={() => open({ name: "table", table: table.name, tab: "overview" })}>{table.name}</RowLink>,
          },
          { header: "Status", cell: (table) => <TableStatus table={table} /> },
          { header: "Partition key", text: (table) => table.partitionKey.name, cell: (table) => `${table.partitionKey.name} (${table.partitionKey.type})` },
          { header: "Sort key", cell: (table) => (table.sortKey ? `${table.sortKey.name} (${table.sortKey.type})` : "-") },
          { header: "Indexes", cell: () => 0 },
          { header: "Read capacity mode", cell: (table) => (table.capacityMode === "on-demand" ? "On-demand" : `Provisioned (${table.readCapacity})`) },
          { header: "Write capacity mode", cell: (table) => (table.capacityMode === "on-demand" ? "On-demand" : `Provisioned (${table.writeCapacity})`) },
          { header: "Size", cell: (table) => formatBytes(table.items.reduce((sum, item) => sum + itemSize(item), 0)) },
          { header: "Table class", cell: tableClassLabel },
        ]}
      />
    </div>
  );
}

function BackupsView({ sim, go, open }: { sim: DynamoState; go: (view: View) => void; open: (view: View) => void }) {
  return (
    <div>
      <Breadcrumbs items={[ddbCrumb(go), { label: "Backups" }]} />
      <PageHeading title="Backups" info description="Restore a table from an on-demand backup, or turn on point-in-time recovery for a table on its Backups tab." />
      <DataTable
        label="Point-in-time recovery by table"
        title="Point-in-time recovery"
        rows={sim.tables}
        rowKey={(table) => table.name}
        emptyTitle="No tables"
        columns={[
          {
            header: "Table name",
            cell: (table) => <RowLink onClick={() => open({ name: "table", table: table.name, tab: "backups" })}>{table.name}</RowLink>,
          },
          { header: "Point-in-time recovery", cell: (table) => (table.pitr ? <StatusIndicator tone="ok">On</StatusIndicator> : <StatusIndicator tone="stopped">Off</StatusIndicator>) },
          { header: "Backup recovery period", cell: (table) => (table.pitr ? `${table.pitr.recoveryPeriodDays} days` : "-") },
        ]}
      />
      <div className="mt-4">
        <DataTable
          label="On-demand backups"
          title="Backups"
          rows={[] as Array<{ name: string }>}
          rowKey={(row) => row.name}
          actions={<Button disabled title="Not part of this lab">Create backup</Button>}
          emptyTitle="No backups"
          emptyBody="On-demand backups aren't part of this lab."
          columns={[
            { header: "Backup name", cell: (row) => row.name },
            { header: "Status", cell: () => "-" },
            { header: "Table name", cell: () => "-" },
          ]}
        />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Create table                                                           */
/* ---------------------------------------------------------------------- */

const KEY_TYPE_OPTIONS = [
  { value: "S", label: "String" },
  { value: "B", label: "Binary" },
  { value: "N", label: "Number" },
];

function KeyField({
  id,
  label,
  description,
  value,
  onChange,
  error,
  placeholder,
}: {
  id: string;
  label: string;
  description: string;
  value: { name: string; type: KeyType };
  onChange: (value: { name: string; type: KeyType }) => void;
  error: string | null;
  placeholder: string;
}) {
  return (
    <Field id={id} label={label} description={description} error={error}>
      <div className="flex flex-wrap gap-2 sm:flex-nowrap">
        <TextInput
          id={id}
          value={value.name}
          onChange={(event) => onChange({ ...value, name: event.target.value })}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(error)}
        />
        <select
          aria-label={`${label} type`}
          className={`${inputClass} sm:max-w-[140px]`}
          value={value.type}
          onChange={(event) => onChange({ ...value, type: event.target.value as KeyType })}
        >
          {KEY_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <p className="mt-1 text-[12px] text-[#536780]">1 to 255 characters and case sensitive.</p>
    </Field>
  );
}

function CreateTableView({
  sim,
  go,
  onCreate,
}: {
  sim: DynamoState;
  go: (view: View) => void;
  onCreate: (input: CreateTableInput) => string | null;
}) {
  const [input, setInput] = useState<CreateTableInput>(DEFAULT_CREATE_TABLE);
  const [read, setRead] = useState("5");
  const [write, setWrite] = useState("5");
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<CreateTableInput>) => setInput((current) => ({ ...current, ...patch }));
  const full: CreateTableInput = { ...input, readCapacity: Number(read), writeCapacity: Number(write) };
  const errors = validateCreateTable(sim, full);
  const shown = (key: string) => (showErrors ? errors[key] : null);
  const cancel = () => go({ name: "tables" });

  function submit(event: FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    setError(onCreate(full));
  }

  return (
    <form onSubmit={submit} noValidate>
      <Breadcrumbs items={[ddbCrumb(go), { label: "Tables", onClick: cancel }, { label: "Create table" }]} />
      <PageHeading title="Create table" />
      <FormSection title="Table details" description="DynamoDB is a schemaless database that requires only a table name and a primary key when you create the table.">
        <Field
          id="table-name"
          label="Table name"
          description={`This will be used to identify your table. ${TABLE_NAME_RULE.replace("Table name must be b", "B")}`}
          error={shown("name")}
        >
          <TextInput
            id="table-name"
            value={input.name}
            onChange={(event) => update({ name: event.target.value })}
            placeholder="Enter the table name"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(shown("name"))}
          />
        </Field>
        <KeyField
          id="partition-key"
          label="Partition key"
          description="The partition key is part of the table's primary key. It is a hash value that is used to retrieve items from your table and allocate data across hosts for scalability and availability."
          value={input.partitionKey}
          onChange={(partitionKey) => update({ partitionKey })}
          error={shown("partitionKey")}
          placeholder="Enter the partition key name"
        />
        <KeyField
          id="sort-key"
          label="Sort key - optional"
          description="You can use a sort key as the second part of a table's primary key. The sort key allows you to sort or search among all items sharing the same partition key."
          value={input.sortKey}
          onChange={(sortKey) => update({ sortKey })}
          error={shown("sortKey")}
          placeholder="Enter the sort key name"
        />
      </FormSection>

      <FormSection title="Table settings">
        <RadioCards
          legend="Table settings"
          name="table-settings"
          value={input.settings}
          onChange={(settings) => update({ settings })}
          options={[
            {
              value: "default",
              label: "Default settings",
              description: "The fastest way to create your table. You can modify most of these settings after your table has been created. To modify these settings now, choose 'Customize settings'.",
            },
            {
              value: "customize",
              label: "Customize settings",
              description: "Use these advanced features to make DynamoDB work better for your needs.",
            },
          ]}
        />
        {input.settings === "default" && <DefaultSettingsTable />}
      </FormSection>

      {input.settings === "customize" && (
        <>
          <FormSection title="Table class" description="Choose a table class that optimizes for your table's storage and access needs.">
            <RadioCards
              legend="Table class"
              name="table-class"
              value={input.tableClass}
              onChange={(tableClass) => update({ tableClass })}
              options={[
                {
                  value: "STANDARD",
                  label: "DynamoDB Standard",
                  description: "The default general-purpose table class. Recommended for the vast majority of tables that store frequently accessed data, with throughput (reads and writes) as the dominant table cost.",
                },
                {
                  value: "STANDARD_INFREQUENT_ACCESS",
                  label: "DynamoDB Standard-IA",
                  description: "Recommended for tables that store data that is infrequently accessed, with storage as the dominant table cost.",
                },
              ]}
            />
          </FormSection>
          <FormSection title="Read/write capacity settings">
            <RadioCards
              legend="Capacity mode"
              name="capacity-mode"
              value={input.capacityMode}
              onChange={(capacityMode) => update({ capacityMode })}
              options={[
                {
                  value: "on-demand",
                  label: "On-demand",
                  description: "Simplify billing by paying for the actual reads and writes your application performs.",
                },
                {
                  value: "provisioned",
                  label: "Provisioned",
                  description: "Manage and optimize your costs by allocating read/write capacity in advance.",
                },
              ]}
            />
            {input.capacityMode === "provisioned" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="read-capacity" label="Read capacity units" description="Provisioned capacity units for reads, from 1 to 40,000." error={shown("readCapacity")}>
                  <TextInput id="read-capacity" type="number" min={1} value={read} onChange={(event) => setRead(event.target.value)} />
                </Field>
                <Field id="write-capacity" label="Write capacity units" description="Provisioned capacity units for writes, from 1 to 40,000." error={shown("writeCapacity")}>
                  <TextInput id="write-capacity" type="number" min={1} value={write} onChange={(event) => setWrite(event.target.value)} />
                </Field>
              </div>
            )}
          </FormSection>
          <FormSection title="Encryption at rest" description="All user data stored in DynamoDB is fully encrypted at rest. By default, DynamoDB manages the encryption key, and you are not charged any fee for using it.">
            <RadioCards
              legend="Encryption key management"
              name="encryption"
              value="owned"
              onChange={() => undefined}
              columns={1}
              options={[
                { value: "owned", label: "Owned by Amazon DynamoDB", description: "The AWS owned key is used. Default." },
                { value: "aws-managed", label: "AWS managed key", description: "Key alias: aws/dynamodb.", disabled: true },
                { value: "customer", label: "Stored in your account, and owned and managed by you", description: "A customer managed key.", disabled: true },
              ]}
            />
          </FormSection>
        </>
      )}

      <TagsSection tags={input.tags} onChange={(tags) => update({ tags })} error={shown("tags")} />

      {error && !Object.values(errors).some(Boolean) && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={cancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Create table
        </Button>
      </div>
    </form>
  );
}

function DefaultSettingsTable() {
  const rows: Array<[string, string, string]> = [
    ["Table class", "DynamoDB Standard", "Yes"],
    ["Capacity mode", "On-demand", "Yes"],
    ["Maximum read request units", "-", "Yes"],
    ["Maximum write request units", "-", "Yes"],
    ["Local secondary indexes", "-", "No"],
    ["Global secondary indexes", "-", "Yes"],
    ["Encryption key management", "Owned by Amazon DynamoDB", "Yes"],
    ["Deletion protection", "Off", "Yes"],
    ["Resource-based policy", "Not active", "Yes"],
  ];
  return (
    <div>
      <h3 className="text-[13.5px] font-semibold">Default table settings</h3>
      <p className="text-[12.5px] text-[#536780]">These are the default settings for your new table. You can change some of these settings after creating the table.</p>
      <div className="mt-2 overflow-x-auto rounded-lg border border-[#d7e2f2]">
        <table aria-label="Default table settings" className="w-full min-w-[480px] text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
              <th scope="col" className="px-3 py-2">Setting</th>
              <th scope="col" className="px-3 py-2">Value</th>
              <th scope="col" className="px-3 py-2">Editable after creation</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([setting, value, editable]) => (
              <tr key={setting} className="border-b border-[#eef2f7] last:border-b-0">
                <td className="px-3 py-2">{setting}</td>
                <td className="px-3 py-2 text-[#334a68]">{value}</td>
                <td className="px-3 py-2 text-[#334a68]">{editable}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TagsSection({
  tags,
  onChange,
  error,
}: {
  tags: Array<{ key: string; value: string }>;
  onChange: (tags: Array<{ key: string; value: string }>) => void;
  error: string | null;
}) {
  const set = (index: number, patch: Partial<{ key: string; value: string }>) =>
    onChange(tags.map((tag, position) => (position === index ? { ...tag, ...patch } : tag)));
  return (
    <FormSection title="Tags" description="Tags are pairs of keys and optional values, that you can assign to AWS resources. You can use tags to control access to your resources or track your AWS spending.">
      {tags.length === 0 && <p className="text-[13px] text-[#536780]">No tags are associated with the resource.</p>}
      {tags.map((tag, index) => (
        <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Field id={`tag-key-${index}`} label="Key">
            <TextInput id={`tag-key-${index}`} value={tag.key} onChange={(event) => set(index, { key: event.target.value })} placeholder="Enter key" />
          </Field>
          <Field id={`tag-value-${index}`} label="Value - optional">
            <TextInput id={`tag-value-${index}`} value={tag.value} onChange={(event) => set(index, { value: event.target.value })} placeholder="Enter value" />
          </Field>
          <Button onClick={() => onChange(tags.filter((_, position) => position !== index))}>Remove</Button>
        </div>
      ))}
      {error && <p className="text-[12.5px] text-[#b52b3a]">{error}</p>}
      <div>
        <Button disabled={tags.length >= 50} onClick={() => onChange([...tags, { key: "", value: "" }])}>
          Add new tag
        </Button>
        <p className="mt-1 text-[12px] text-[#536780]">You can add {50 - tags.length} more tags.</p>
      </div>
    </FormSection>
  );
}

/* ---------------------------------------------------------------------- */
/* Table details and point-in-time recovery                               */
/* ---------------------------------------------------------------------- */

function TableDetailView({
  table,
  tab,
  go,
  open,
  onTab,
  onDelete,
}: {
  table: Table;
  tab: TableTab;
  go: (view: View) => void;
  open: (view: View) => void;
  onTab: (tab: TableTab) => void;
  onDelete: () => void;
}) {
  const size = table.items.reduce((sum, item) => sum + itemSize(item), 0);
  return (
    <div>
      <Breadcrumbs items={[ddbCrumb(go), { label: "Tables", onClick: () => go({ name: "tables" }) }, { label: table.name }]} />
      <PageHeading
        title={table.name}
        actions={
          <>
            <Button onClick={onDelete}>Delete table</Button>
            <Button variant="primary" onClick={() => open({ name: "explore", table: table.name })}>
              Explore table items
            </Button>
          </>
        }
      />
      <Tabs
        label="Table details"
        active={tab}
        onChange={onTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "indexes", label: "Indexes", disabled: true },
          { id: "monitor", label: "Monitor", disabled: true },
          { id: "global-tables", label: "Global tables", disabled: true },
          { id: "backups", label: "Backups" },
          { id: "exports", label: "Exports and streams", disabled: true },
          { id: "additional-settings", label: "Additional settings", disabled: true },
        ]}
      />
      {tab === "backups" ? (
        <BackupsTab table={table} onEdit={() => go({ name: "edit-pitr", table: table.name })} />
      ) : (
        <>
          <DetailsCard
            title="General information"
            items={[
              { label: "Partition key", value: keyLabel(table.partitionKey) },
              { label: "Sort key", value: keyLabel(table.sortKey) },
              { label: "Capacity mode", value: table.capacityMode === "on-demand" ? "On-demand" : "Provisioned" },
              { label: "Table status", value: <TableStatus table={table} /> },
              { label: "Point-in-time recovery (PITR)", value: table.pitr ? "On" : "Off" },
              { label: "Table class", value: tableClassLabel(table) },
              { label: "Creation date", value: formatDate(table.createdAt) },
              { label: "Encryption", value: "Owned by Amazon DynamoDB" },
              { label: "Amazon Resource Name (ARN)", value: <span className="break-all font-mono text-[12.5px]">{tableArn(table.name)}</span> },
            ]}
          />
          <DetailsCard
            title="Items summary"
            items={[
              { label: "Item count", value: table.items.length },
              { label: "Table size", value: formatBytes(size) },
              { label: "Average item size", value: formatBytes(table.items.length ? Math.round(size / table.items.length) : 0) },
            ]}
          />
          {table.capacityMode === "provisioned" && (
            <DetailsCard
              title="Capacity"
              items={[
                { label: "Read capacity units", value: table.readCapacity },
                { label: "Write capacity units", value: table.writeCapacity },
              ]}
            />
          )}
        </>
      )}
    </div>
  );
}

function BackupsTab({ table, onEdit }: { table: Table; onEdit: () => void }) {
  return (
    <>
      <Card
        title="Point-in-time recovery (PITR)"
        description="Point-in-time recovery helps protect your DynamoDB tables from accidental write or delete operations. With PITR, you can restore a table to any second within the backup recovery period."
        actions={
          <>
            <Button disabled title="Not part of this lab">
              Restore
            </Button>
            <Button onClick={onEdit}>Edit</Button>
          </>
        }
        className="mb-4"
      >
        <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
          <KeyValue label="Status">
            {table.pitr ? <StatusIndicator tone="ok">On</StatusIndicator> : <StatusIndicator tone="stopped">Off</StatusIndicator>}
          </KeyValue>
          {table.pitr && (
            <>
              <KeyValue label="Backup recovery period">{table.pitr.recoveryPeriodDays} days</KeyValue>
              <KeyValue label="Earliest restorable time">{formatDate(table.pitr.enabledAt)}</KeyValue>
              <KeyValue label="Latest restorable time">{formatDate(table.pitr.enabledAt)}</KeyValue>
            </>
          )}
        </dl>
      </Card>
      <DataTable
        label="Backups"
        title="Backups"
        description="On-demand backups of this table."
        rows={[] as Array<{ name: string }>}
        rowKey={(row) => row.name}
        actions={
          <Button disabled title="Not part of this lab">
            Create backup
          </Button>
        }
        emptyTitle="No backups"
        emptyBody="On-demand backups aren't part of this lab."
        columns={[
          { header: "Backup name", cell: (row) => row.name },
          { header: "Status", cell: () => "-" },
          { header: "Creation time", cell: () => "-" },
        ]}
      />
    </>
  );
}

function EditPitrView({
  table,
  go,
  onSave,
}: {
  table: Table;
  go: (view: View) => void;
  onSave: (input: { enabled: boolean; recoveryPeriodDays: number }) => string | null;
}) {
  const [enabled, setEnabled] = useState(Boolean(table.pitr));
  const [days, setDays] = useState(String(table.pitr?.recoveryPeriodDays ?? 35));
  const [error, setError] = useState<string | null>(null);
  const cancel = () => go({ name: "table", table: table.name, tab: "backups" });
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setError(onSave({ enabled, recoveryPeriodDays: Number(days) }));
      }}
    >
      <Breadcrumbs
        items={[ddbCrumb(go), { label: "Tables", onClick: () => go({ name: "tables" }) }, { label: table.name, onClick: cancel }, { label: "Edit point-in-time recovery" }]}
      />
      <PageHeading title="Edit point-in-time recovery" info />
      <FormSection title="Point-in-time recovery settings">
        <Checkbox
          label="Turn on point-in-time recovery"
          description="Continuous backups let you restore the table to any second in the backup recovery period. Billed per GB of table data (simulated)."
          checked={enabled}
          onChange={setEnabled}
        />
        {enabled && (
          <Field id="recovery-period" label="Backup recovery period" description="The number of days of backups to keep, between 1 and 35. The default is 35 days.">
            <div className="flex max-w-[200px] items-center gap-2">
              <TextInput id="recovery-period" type="number" min={1} max={35} value={days} onChange={(event) => setDays(event.target.value)} />
              <span className="text-[13px] text-[#536780]">days</span>
            </div>
          </Field>
        )}
      </FormSection>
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
          Save changes
        </Button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* Explore items                                                          */
/* ---------------------------------------------------------------------- */

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-[#bfd0e7] bg-white p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={`h-7 rounded-full px-3.5 text-[12.5px] font-semibold ${
            value === option.value ? "bg-[#2453d4] text-white" : "text-[#4b607a] hover:text-[#142d4e]"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const emptyFilter = (): ReadFilter => ({ attribute: "", type: "S", condition: "=", value: "" });

function ExploreView({
  sim,
  table,
  go,
  open,
  onRun,
  onDelete,
}: {
  sim: DynamoState;
  table: Table | null;
  go: (view: View) => void;
  open: (view: View) => void;
  onRun: (table: string, request: Parameters<typeof readItems>[2]) => { error: string | null; run: ReadRun | null };
  onDelete: (keys: string[]) => void;
}) {
  const [tableFilter, setTableFilter] = useState("");
  const [mode, setMode] = useState<"scan" | "query">("scan");
  const [partitionValue, setPartitionValue] = useState("");
  const [operator, setOperator] = useState<SortOperator>("=");
  const [sortValue, setSortValue] = useState("");
  const [sortValue2, setSortValue2] = useState("");
  const [filters, setFilters] = useState<ReadFilter[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<ReadRun | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  const tables = sim.tables.filter((item) => item.name.toLowerCase().includes(tableFilter.trim().toLowerCase()));

  function reset() {
    setPartitionValue("");
    setOperator("=");
    setSortValue("");
    setSortValue2("");
    setFilters([]);
    setError(null);
    setShown(null);
  }

  function runRequest(event: FormEvent) {
    event.preventDefault();
    if (!table) return;
    const result = onRun(table.name, {
      mode,
      partitionValue,
      sortCondition: mode === "query" && sortValue.trim() ? { operator, value: sortValue.trim(), value2: sortValue2.trim() } : null,
      filters,
    });
    setError(result.error);
    if (result.run) {
      setShown(result.run);
      setSelected([]);
    }
  }

  const setFilter = (index: number, patch: Partial<ReadFilter>) =>
    setFilters((current) => current.map((filter, position) => (position === index ? { ...filter, ...patch } : filter)));

  const items = shown ? shown.items : table ? sortedItems(table) : [];
  const keyNames = table ? [table.partitionKey.name, ...(table.sortKey ? [table.sortKey.name] : [])] : [];
  const otherNames = [...new Set(items.flatMap((item) => Object.keys(item)))].filter((name) => !keyNames.includes(name)).sort();
  const columns: Column<Item>[] = [...keyNames, ...otherNames].map((name) => ({
    header: name,
    text: (item) => displayValue(item[name]),
    cell: (item) => (item[name] ? <span className={keyNames.includes(name) ? "font-medium text-[#142d4e]" : ""}>{displayValue(item[name])}</span> : <span className="text-[#a7b2c2]">-</span>),
  }));

  return (
    <div>
      <Breadcrumbs items={[ddbCrumb(go), { label: "Explore items" }, ...(table ? [{ label: table.name }] : [])]} />
      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <Card title="Tables" count={sim.tables.length}>
          <div className="border-t border-[#eef2f7] px-4 py-3">
            <input
              type="search"
              aria-label="Find tables"
              placeholder="Find tables by table name"
              value={tableFilter}
              onChange={(event) => setTableFilter(event.target.value)}
              className={inputClass}
            />
            <ul className="mt-3 space-y-1">
              {tables.map((item) => (
                <li key={item.name}>
                  <label className="flex items-center gap-2 text-[13px]">
                    <input
                      type="radio"
                      name="explore-table"
                      checked={item.name === table?.name}
                      onChange={() => open({ name: "explore", table: item.name })}
                      className="size-4 accent-[#2453d4]"
                    />
                    {item.name}
                  </label>
                </li>
              ))}
              {sim.tables.length === 0 && <li className="text-[12.5px] text-[#536780]">No tables</li>}
            </ul>
          </div>
        </Card>

        <div className="min-w-0">
          {!table ? (
            <Card title="No table selected">
              <div className="border-t border-[#eef2f7] px-5 py-4">
                <p className="text-[13px] text-[#536780]">Create a table first, then come back to add and read items.</p>
                <Button variant="primary" className="mt-3" onClick={() => go({ name: "create-table" })}>
                  Create table
                </Button>
              </div>
            </Card>
          ) : (
            <>
              <PageHeading title={table.name} description="Explore items in the table. Choose Scan to read every item, or Query to read the items for one partition key value." />
              <form onSubmit={runRequest} noValidate>
                <Card title="Scan or query items">
                  <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
                    <Segmented
                      label="Scan or query"
                      value={mode}
                      onChange={(next) => {
                        setMode(next);
                        setError(null);
                      }}
                      options={[
                        { value: "scan", label: "Scan" },
                        { value: "query", label: "Query" },
                      ]}
                    />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field id="read-source" label="Select a table or index">
                        <Select id="read-source" value={table.name} onChange={() => undefined} options={[{ value: table.name, label: `Table - ${table.name}` }]} />
                      </Field>
                      <Field id="projection" label="Select attribute projection">
                        <Select id="projection" value="all" disabled onChange={() => undefined} options={[{ value: "all", label: "All attributes" }]} />
                      </Field>
                    </div>
                    {mode === "query" && (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field id="partition-value" label={`${table.partitionKey.name} (Partition key)`}>
                          <TextInput
                            id="partition-value"
                            value={partitionValue}
                            onChange={(event) => setPartitionValue(event.target.value)}
                            placeholder="Enter partition key value"
                            autoComplete="off"
                          />
                        </Field>
                        {table.sortKey && (
                          <fieldset>
                            <legend className="text-[13px] font-semibold">{table.sortKey.name} (Sort key) - optional</legend>
                            <div className="mt-1.5 flex flex-wrap gap-2 sm:flex-nowrap">
                              <select aria-label="Sort key condition" className={`${inputClass} sm:max-w-[190px]`} value={operator} onChange={(event) => setOperator(event.target.value as SortOperator)}>
                                {SORT_OPERATORS.map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                              <input aria-label="Sort key value" className={inputClass} value={sortValue} onChange={(event) => setSortValue(event.target.value)} placeholder="Enter sort key value" />
                              {operator === "between" && (
                                <input aria-label="Sort key upper value" className={inputClass} value={sortValue2} onChange={(event) => setSortValue2(event.target.value)} placeholder="and" />
                              )}
                            </div>
                          </fieldset>
                        )}
                      </div>
                    )}
                    <fieldset>
                      <legend className="text-[13px] font-semibold">Filters - optional</legend>
                      <div className="mt-1.5 space-y-2">
                        {filters.map((filter, index) => (
                          <div key={index} className="grid items-center gap-2 sm:grid-cols-[1fr_110px_150px_1fr_auto]">
                            <input aria-label={`Filter ${index + 1} attribute name`} className={inputClass} value={filter.attribute} onChange={(event) => setFilter(index, { attribute: event.target.value })} placeholder="Enter attribute name" />
                            <select aria-label={`Filter ${index + 1} type`} className={inputClass} value={filter.type} onChange={(event) => setFilter(index, { type: event.target.value as ReadFilter["type"] })}>
                              <option value="S">String</option>
                              <option value="N">Number</option>
                              <option value="BOOL">Boolean</option>
                            </select>
                            <select aria-label={`Filter ${index + 1} condition`} className={inputClass} value={filter.condition} onChange={(event) => setFilter(index, { condition: event.target.value as FilterCondition })}>
                              {FILTER_CONDITIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                            <input aria-label={`Filter ${index + 1} value`} className={inputClass} value={filter.value} disabled={filter.condition === "exists"} onChange={(event) => setFilter(index, { value: event.target.value })} placeholder="Enter attribute value" />
                            <Button onClick={() => setFilters((current) => current.filter((_, position) => position !== index))}>Remove</Button>
                          </div>
                        ))}
                        <Button onClick={() => setFilters((current) => [...current, emptyFilter()])}>
                          <PlusIcon width={14} height={14} />
                          Add filter
                        </Button>
                      </div>
                    </fieldset>
                    {error && <Alert kind="error">{error}</Alert>}
                    <div className="flex gap-2">
                      <Button type="submit" variant="primary">
                        Run
                      </Button>
                      <Button variant="ghost" onClick={reset}>
                        Reset
                      </Button>
                    </div>
                  </div>
                </Card>
              </form>

              {shown && (
                <div className="mt-4 space-y-2">
                  <Alert kind="success">
                    Completed · Items returned: {shown.returned} · Items scanned: {shown.scanned} · Efficiency: {efficiency(shown)}% · RCUs consumed:{" "}
                    {shown.rcu}
                  </Alert>
                  <Alert kind="info" title="Read cost at scale (simulated)">
                    {shown.mode === "scan"
                      ? `A scan reads every item, then applies filters. If ${table.name} held ${AT_SCALE_ITEMS.toLocaleString("en-US")} items of this size, this scan would read all of them and consume about ${rcuAtScale(table, shown).toLocaleString("en-US")} RCUs.`
                      : `A query reads only the items with this partition key value. Even with ${AT_SCALE_ITEMS.toLocaleString("en-US")} items in ${table.name}, this query would still read ${shown.scanned} item(s) and consume about ${rcuAtScale(table, shown)} RCUs.`}
                  </Alert>
                </div>
              )}

              <div className="mt-4">
                <DataTable
                  label="Items returned"
                  title="Items returned"
                  rows={items}
                  rowKey={(item) => itemKey(table, item)}
                  selectable
                  multiSelect
                  selected={selected}
                  onSelect={setSelected}
                  filterPlaceholder="Find items"
                  minWidth={560}
                  actions={
                    <>
                      <Button disabled={selected.length === 0} onClick={() => onDelete(selected)}>
                        <TrashIcon width={14} height={14} />
                        Delete items
                      </Button>
                      <Button variant="primary" onClick={() => go({ name: "create-item", table: table.name })}>
                        Create item
                      </Button>
                    </>
                  }
                  emptyTitle="The query did not return any results"
                  emptyBody={shown ? "Try a different partition key value or remove filters." : "This table has no items yet. Choose Create item to add one."}
                  columns={columns}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Create item                                                            */
/* ---------------------------------------------------------------------- */

type RowType = "S" | "N" | "B" | "BOOL" | "NULL" | "L" | "M";

interface AttributeRow {
  id: number;
  name: string;
  type: RowType;
  value: string;
  key?: "Partition key" | "Sort key";
}

const ROW_TYPE_LABELS: Record<RowType, string> = {
  S: "String",
  N: "Number",
  B: "Binary",
  BOOL: "Boolean",
  NULL: "Null",
  L: "List",
  M: "Map",
};

const ADD_OPTIONS: Array<{ value: string; label: string; disabled?: boolean }> = [
  { value: "", label: "Add new attribute" },
  { value: "S", label: "String" },
  { value: "N", label: "Number" },
  { value: "B", label: "Binary", disabled: true },
  { value: "BOOL", label: "Boolean" },
  { value: "NULL", label: "Null" },
  { value: "SS", label: "String set", disabled: true },
  { value: "NS", label: "Number set", disabled: true },
  { value: "BS", label: "Binary set", disabled: true },
  { value: "L", label: "List" },
  { value: "M", label: "Map" },
];

function rowsToItem(rows: AttributeRow[]): { ok: true; item: Item } | { ok: false; error: string } {
  const item: Item = {};
  for (const row of rows) {
    const name = row.name.trim();
    if (!name) {
      return { ok: false, error: "One or more parameter values were invalid: An attribute name can't be empty." };
    }
    if (item[name]) {
      return { ok: false, error: `Duplicate attribute name: ${name}. Each attribute in an item needs a unique name.` };
    }
    let value: AttributeValue;
    switch (row.type) {
      case "S":
        value = { S: row.value };
        break;
      case "N":
        if (!row.value.trim()) {
          return { ok: false, error: `Enter a number for ${name}.` };
        }
        value = { N: row.value.trim() };
        break;
      case "B":
        value = { B: row.value };
        break;
      case "BOOL":
        value = { BOOL: row.value === "true" };
        break;
      case "NULL":
        value = { NULL: true };
        break;
      case "L":
      case "M": {
        let parsed: unknown;
        try {
          parsed = JSON.parse(row.value || (row.type === "L" ? "[]" : "{}"));
        } catch {
          parsed = undefined;
        }
        const valid = row.type === "L" ? Array.isArray(parsed) : Boolean(parsed) && typeof parsed === "object" && !Array.isArray(parsed);
        if (!valid) {
          return {
            ok: false,
            error:
              row.type === "L"
                ? `Enter the List value for ${name} as JSON, like ["Croissant", "Baguette"].`
                : `Enter the Map value for ${name} as JSON, like {"size": "large"}.`,
          };
        }
        value = fromPlain(parsed);
        break;
      }
    }
    item[name] = value;
  }
  return { ok: true, item };
}

function itemToRows(item: Item, table: Table, startId: number): AttributeRow[] {
  const keyNames = [table.partitionKey.name, table.sortKey?.name].filter(Boolean) as string[];
  const keys: AttributeRow[] = keyNames.map((name, index) => {
    const value = item[name];
    return {
      id: index,
      name,
      type: index === 0 ? table.partitionKey.type : table.sortKey!.type,
      value: value ? displayValue(value) : "",
      key: index === 0 ? "Partition key" : "Sort key",
    };
  });
  const others = Object.entries(item)
    .filter(([name]) => !keyNames.includes(name))
    .map(([name, value], index): AttributeRow => {
      const type = Object.keys(value)[0] as RowType;
      return {
        id: startId + index,
        name,
        type,
        value: type === "L" || type === "M" ? JSON.stringify(toPlain(value)) : type === "BOOL" ? String(toPlain(value)) : type === "NULL" ? "" : displayValue(value),
      };
    });
  return [...keys, ...others];
}

function CreateItemView({ table, go, onCreate }: { table: Table; go: (view: View) => void; onCreate: (item: Item) => string | null }) {
  const [rows, setRows] = useState<AttributeRow[]>(() => itemToRows({}, table, 2));
  const [nextId, setNextId] = useState(100);
  const [mode, setMode] = useState<"form" | "json">("form");
  const [dynamodbJson, setDynamodbJson] = useState(true);
  const [json, setJson] = useState("");
  const [error, setError] = useState<string | null>(null);
  const cancel = () => go({ name: "explore", table: table.name });

  const setRow = (id: number, patch: Partial<AttributeRow>) => setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  function addRow(type: string) {
    if (!type) return;
    setRows((current) => [...current, { id: nextId, name: "", type: type as RowType, value: type === "BOOL" ? "false" : "" }]);
    setNextId((id) => id + 1);
  }

  function switchMode(next: "form" | "json") {
    if (next === mode) return;
    if (next === "json") {
      const result = rowsToItem(rows.filter((row) => row.key || row.name.trim() || row.value.trim()));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setJson(itemToJson(result.item, dynamodbJson));
    } else {
      const result = parseItemJson(json, dynamodbJson);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setRows(itemToRows(result.item, table, nextId));
      setNextId((id) => id + Object.keys(result.item).length);
    }
    setError(null);
    setMode(next);
  }

  function toggleDynamodbJson(next: boolean) {
    const result = parseItemJson(json, dynamodbJson);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setJson(itemToJson(result.item, next));
    setDynamodbJson(next);
    setError(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = mode === "json" ? parseItemJson(json, dynamodbJson) : rowsToItem(rows);
    setError(result.ok ? onCreate(result.item) : result.error);
  }

  return (
    <form onSubmit={submit} noValidate>
      <Breadcrumbs items={[ddbCrumb(go), { label: "Explore items", onClick: cancel }, { label: table.name, onClick: cancel }, { label: "Create item" }]} />
      <PageHeading
        title="Create item"
        description="You can add, remove, or edit the attributes of an item. You can nest attributes inside other attributes up to 32 levels deep."
        actions={
          <Segmented
            label="Editor view"
            value={mode}
            onChange={switchMode}
            options={[
              { value: "form", label: "Form" },
              { value: "json", label: "JSON view" },
            ]}
          />
        }
      />
      {mode === "form" ? (
        <Card
          title="Attributes"
          actions={
            <select aria-label="Add new attribute" className={`${inputClass} w-auto`} value="" onChange={(event) => addRow(event.target.value)}>
              {ADD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value} disabled={option.disabled}>
                  {option.label}
                </option>
              ))}
            </select>
          }
        >
          <div className="overflow-x-auto border-t border-[#eef2f7]">
            <table aria-label="Item attributes" className="w-full min-w-[620px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                  <th scope="col" className="px-4 py-2">Attribute name</th>
                  <th scope="col" className="px-3 py-2">Value</th>
                  <th scope="col" className="px-3 py-2">Type</th>
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const position = index + 1;
                  const valueLabel = row.key ? `${row.name} value` : `Attribute ${position} value`;
                  return (
                    <tr key={row.id} className="border-b border-[#eef2f7] align-top last:border-b-0">
                      <td className="px-4 py-2">
                        {row.key ? (
                          <div>
                            <p className="font-semibold">{row.name}</p>
                            <p className="text-[12px] text-[#536780]">{row.key}</p>
                          </div>
                        ) : (
                          <input aria-label={`Attribute ${position} name`} className={inputClass} value={row.name} onChange={(event) => setRow(row.id, { name: event.target.value })} placeholder="Enter attribute name" />
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {row.type === "BOOL" ? (
                          <select aria-label={valueLabel} className={inputClass} value={row.value} onChange={(event) => setRow(row.id, { value: event.target.value })}>
                            <option value="true">True</option>
                            <option value="false">False</option>
                          </select>
                        ) : row.type === "NULL" ? (
                          <span className="font-mono text-[12.5px] text-[#536780]">null</span>
                        ) : (
                          <input
                            aria-label={valueLabel}
                            className={`${inputClass} ${row.type === "L" || row.type === "M" ? "font-mono" : ""}`}
                            value={row.value}
                            onChange={(event) => setRow(row.id, { value: event.target.value })}
                            placeholder={row.type === "L" ? '["Croissant", "Baguette"]' : row.type === "M" ? '{"size": "large"}' : "Enter value"}
                          />
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 pt-3.5 text-[#334a68]">{ROW_TYPE_LABELS[row.type]}</td>
                      <td className="px-3 py-2">
                        {!row.key && (
                          <Button aria-label={`Remove attribute ${row.name || position}`} onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}>
                            Remove
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card title="Attributes" actions={<Toggle label="View DynamoDB JSON" checked={dynamodbJson} onChange={toggleDynamodbJson} onLabel="On" offLabel="Off" />}>
          <div className="border-t border-[#eef2f7] px-5 py-4">
            <textarea aria-label="Item JSON" rows={14} spellCheck={false} className={textareaClass} value={json} onChange={(event) => setJson(event.target.value)} />
          </div>
        </Card>
      )}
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
          Create item
        </Button>
      </div>
    </form>
  );
}
