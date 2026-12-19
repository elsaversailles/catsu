"use client";

import Alert from "@cloudscape-design/components/alert";
import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import Checkbox from "@cloudscape-design/components/checkbox";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TextFilter from "@cloudscape-design/components/text-filter";
import Textarea from "@cloudscape-design/components/textarea";
import Tiles from "@cloudscape-design/components/tiles";
import Toggle from "@cloudscape-design/components/toggle";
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
  type Table as DynamoTable,
} from "@/lib/console/dynamodb-sim";
import { AwsConsoleFrame } from "./aws/aws-frame";
import { ConfirmModal, Crumbs, Details, NOT_IN_LAB, Status } from "./aws/aws-ui";
import type { NavGroup } from "./console-shell";
import { nowIso, useConsole, useLabState, type Flash } from "./kit";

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
const tableClassLabel = (table: DynamoTable) => (table.tableClass === "STANDARD" ? "DynamoDB Standard" : "DynamoDB Standard-IA");
const keyLabel = (key: { name: string; type: KeyType } | null) => (key ? `${key.name} (${KEY_TYPE_LABELS[key.type]})` : "-");

const info = <Link variant="info">Info</Link>;

const pagination = (
  <Pagination
    currentPageIndex={1}
    pagesCount={1}
    ariaLabels={{ nextPageLabel: "Next page", previousPageLabel: "Previous page", pageLabel: (page) => `Page ${page}` }}
  />
);

/** A Cloudscape table empty state: a title, a line of text and an optional action. */
function EmptyState({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <Box textAlign="center" color="inherit">
      <SpaceBetween size="m">
        <div>
          <Box variant="strong" color="inherit">
            {title}
          </Box>
          {body && (
            <Box variant="p" color="inherit">
              {body}
            </Box>
          )}
        </div>
        {action}
      </SpaceBetween>
    </Box>
  );
}

/** The Cancel / submit row under every form. */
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

export function DynamoDbConsole() {
  const [sim, setSim] = useLabState<DynamoState>(createInitialDynamoState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "dashboard" }, { entries: { dynamodb: { name: "dashboard" } } });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => dynamoLabTasks(sim), [sim]);

  function run(result: DynamoResult, success?: string, next?: View): string | null {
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
  }

  /** Opening a table or refreshing finishes table creation. */
  function open(next: View) {
    setSim((current) => activateTables(current));
    go(next);
  }

  const crumb = { label: "DynamoDB", onClick: () => go({ name: "dashboard" }) };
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

  const notFound = (name?: string) => (
    <ContentLayout breadcrumbs={<Crumbs items={[crumb, { label: "Tables", onClick: () => go({ name: "tables" }) }]} />}>
      <Alert type="error" header="Requested resource not found" action={<Button onClick={() => go({ name: "tables" })}>Go to tables</Button>}>
        {name ? `Requested resource not found: Table: ${name} not found` : "Requested resource not found"}
      </Alert>
    </ContentLayout>
  );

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
        notFound(view.table)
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
        notFound(view.table)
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
        notFound()
      );
      break;
    }
    case "backups":
      content = <BackupsView sim={sim} go={go} open={open} />;
      break;
  }

  return (
    <AwsConsoleFrame
      labId="nosql-database"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel="DynamoDB"
      navTitle="DynamoDB"
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => dynamoProjectResources(sim)}
    >
      {content}

      {dialog?.kind === "delete-table" && (
        <ConfirmModal
          title={`Delete table: ${dialog.table}?`}
          description="Deleting the table permanently removes all of its items. You can't undo this. Point-in-time recovery backups are deleted with it."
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
          visible
          header={`Delete ${dialog.keys.length} item(s)?`}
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
                    run(deleteItems(sim, dialog.table, dialog.keys), `${dialog.keys.length} item(s) deleted.`, { name: "explore", table: dialog.table });
                    setDialog(null);
                  }}
                >
                  Delete
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          The selected items are permanently deleted from {dialog.table}.
        </Modal>
      )}
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Dashboard, tables and backups                                          */
/* ---------------------------------------------------------------------- */

function TableStatus({ table }: { table: DynamoTable }) {
  return table.status === "ACTIVE" ? <Status tone="ok">Active</Status> : <Status tone="pending">Creating</Status>;
}

function DashboardView({ sim, go, open }: { sim: DynamoState; go: (view: View) => void; open: (view: View) => void }) {
  const half = { colspan: { default: 12, m: 6 } };
  return (
    <ContentLayout header={<Header variant="h1" info={info}>Dashboard</Header>}>
      <Grid gridDefinition={[half, half, half, half]}>
        <Container header={<Header variant="h2" description="Create a table to store and access your data.">Create resources</Header>}>
          <Button variant="primary" onClick={() => go({ name: "create-table" })}>
            Create table
          </Button>
        </Container>
        <Container header={<Header variant="h2" counter={`(${sim.tables.length})`} description={`Tables in ${REGION_LABEL}`}>Tables</Header>}>
          {sim.tables.length === 0 ? (
            <Box color="text-body-secondary">No tables yet.</Box>
          ) : (
            <SpaceBetween size="s">
              {sim.tables.map((table) => (
                <SpaceBetween key={table.name} direction="horizontal" size="m" alignItems="center">
                  <Button variant="inline-link" onClick={() => open({ name: "table", table: table.name, tab: "overview" })}>
                    {table.name}
                  </Button>
                  <TableStatus table={table} />
                </SpaceBetween>
              ))}
            </SpaceBetween>
          )}
        </Container>
        <Container header={<Header variant="h2" description="CloudWatch alarms for your tables aren't part of this lab.">Alarms (0)</Header>} />
        <Container header={<Header variant="h2" description="In-memory caching isn't part of this lab.">DAX clusters (0)</Header>} />
      </Grid>
    </ContentLayout>
  );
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
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const chosen = selected.filter((name) => findTable(sim, name));
  const rows = sim.tables.filter((table) => table.name.toLowerCase().includes(query.trim().toLowerCase()));
  const create = () => go({ name: "create-table" });
  const capacity = (table: DynamoTable, units: number) => (table.capacityMode === "on-demand" ? "On-demand" : `Provisioned (${units})`);

  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "DynamoDB", onClick: () => go({ name: "dashboard" }) }, { label: "Tables" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="name"
        selectionType="single"
        selectedItems={rows.filter((table) => chosen.includes(table.name))}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems.map((table) => table.name))}
        ariaLabels={{
          selectionGroupLabel: "Table selection",
          itemSelectionLabel: (_, table) => `Select ${table.name}`,
          tableLabel: "Tables",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.tables.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={onRefresh} />
                <Button disabled={chosen.length === 0} onClick={() => onDelete(chosen[0])}>
                  Delete
                </Button>
                <Button variant="primary" onClick={create}>
                  Create table
                </Button>
              </SpaceBetween>
            }
          >
            Tables
          </Header>
        }
        filter={
          <TextFilter
            filteringText={query}
            onChange={({ detail }) => setQuery(detail.filteringText)}
            filteringPlaceholder="Find tables"
            filteringAriaLabel="Find tables"
            countText={query ? `${rows.length} match${rows.length === 1 ? "" : "es"}` : undefined}
          />
        }
        pagination={pagination}
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (table) => (
              <Button variant="inline-link" onClick={() => open({ name: "table", table: table.name, tab: "overview" })}>
                {table.name}
              </Button>
            ),
          },
          { id: "status", header: "Status", cell: (table) => <TableStatus table={table} /> },
          { id: "partition", header: "Partition key", cell: (table) => `${table.partitionKey.name} (${table.partitionKey.type})` },
          { id: "sort", header: "Sort key", cell: (table) => (table.sortKey ? `${table.sortKey.name} (${table.sortKey.type})` : "-") },
          { id: "indexes", header: "Indexes", cell: () => 0 },
          { id: "read", header: "Read capacity mode", cell: (table) => capacity(table, table.readCapacity) },
          { id: "write", header: "Write capacity mode", cell: (table) => capacity(table, table.writeCapacity) },
          { id: "size", header: "Size", cell: (table) => formatBytes(table.items.reduce((sum, item) => sum + itemSize(item), 0)) },
          { id: "class", header: "Table class", cell: tableClassLabel },
        ]}
        empty={
          sim.tables.length === 0 ? (
            <EmptyState
              title="No tables"
              body="You don't have any tables in this account in this AWS Region."
              action={
                <Button variant="primary" onClick={create}>
                  Create table
                </Button>
              }
            />
          ) : (
            <EmptyState title="No matches" body={`No tables match "${query}".`} />
          )
        }
      />
    </ContentLayout>
  );
}

function BackupsView({ sim, go, open }: { sim: DynamoState; go: (view: View) => void; open: (view: View) => void }) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "DynamoDB", onClick: () => go({ name: "dashboard" }) }, { label: "Backups" }]} />}
      header={
        <Header
          variant="h1"
          info={info}
          description="Restore a table from an on-demand backup, or turn on point-in-time recovery for a table on its Backups tab."
        >
          Backups
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Table
          variant="container"
          items={sim.tables}
          trackBy="name"
          ariaLabels={{ tableLabel: "Point-in-time recovery by table" }}
          header={<Header variant="h2">Point-in-time recovery</Header>}
          columnDefinitions={[
            {
              id: "name",
              header: "Table name",
              isRowHeader: true,
              cell: (table) => (
                <Button variant="inline-link" onClick={() => open({ name: "table", table: table.name, tab: "backups" })}>
                  {table.name}
                </Button>
              ),
            },
            {
              id: "pitr",
              header: "Point-in-time recovery",
              cell: (table) => (table.pitr ? <Status tone="ok">On</Status> : <Status tone="stopped">Off</Status>),
            },
            { id: "period", header: "Backup recovery period", cell: (table) => (table.pitr ? `${table.pitr.recoveryPeriodDays} days` : "-") },
          ]}
          empty={<EmptyState title="No tables" />}
        />
        <OnDemandBackups thirdColumn="Table name" />
      </SpaceBetween>
    </ContentLayout>
  );
}

/** The on-demand backups table. On-demand backups aren't part of this lab, so it's always empty. */
function OnDemandBackups({ thirdColumn, description }: { thirdColumn: string; description?: string }) {
  return (
    <Table
      variant="container"
      items={[] as Array<{ name: string }>}
      trackBy="name"
      ariaLabels={{ tableLabel: "Backups" }}
      header={
        <Header
          variant="h2"
          description={description}
          actions={
            <Button disabled disabledReason={NOT_IN_LAB}>
              Create backup
            </Button>
          }
        >
          Backups
        </Header>
      }
      columnDefinitions={[
        { id: "name", header: "Backup name", isRowHeader: true, cell: (row) => row.name },
        { id: "status", header: "Status", cell: () => "-" },
        { id: "third", header: thirdColumn, cell: () => "-" },
      ]}
      empty={<EmptyState title="No backups" body="On-demand backups aren't part of this lab." />}
    />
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
  label,
  description,
  value,
  onChange,
  error,
  placeholder,
}: {
  label: string;
  description: string;
  value: { name: string; type: KeyType };
  onChange: (value: { name: string; type: KeyType }) => void;
  error: string | null;
  placeholder: string;
}) {
  return (
    <FormField label={label} description={description} constraintText="1 to 255 characters and case sensitive." errorText={error} stretch>
      <Grid gridDefinition={[{ colspan: { default: 12, s: 8 } }, { colspan: { default: 12, s: 4 } }]}>
        <Input
          value={value.name}
          onChange={({ detail }) => onChange({ ...value, name: detail.value })}
          placeholder={placeholder}
          autoComplete={false}
          spellcheck={false}
          invalid={Boolean(error)}
        />
        <Select
          ariaLabel={`${label} type`}
          selectedOption={KEY_TYPE_OPTIONS.find((option) => option.value === value.type) ?? null}
          onChange={({ detail }) => onChange({ ...value, type: detail.selectedOption.value as KeyType })}
          options={KEY_TYPE_OPTIONS}
        />
      </Grid>
    </FormField>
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
  const shown = (key: string) => (showErrors ? errors[key] ?? null : null);
  const cancel = () => go({ name: "tables" });

  function submit(event: FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    setError(onCreate(full));
  }

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs items={[{ label: "DynamoDB", onClick: () => go({ name: "dashboard" }) }, { label: "Tables", onClick: cancel }, { label: "Create table" }]} />
      }
      header={<Header variant="h1">Create table</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form
          errorText={error && !Object.values(errors).some(Boolean) ? error : undefined}
          actions={<FormButtons onCancel={cancel} submitLabel="Create table" />}
        >
          <SpaceBetween size="l">
            <Container
              header={
                <Header
                  variant="h2"
                  description="DynamoDB is a schemaless database that requires only a table name and a primary key when you create the table."
                >
                  Table details
                </Header>
              }
            >
              <SpaceBetween size="l">
                <FormField
                  label="Table name"
                  description={`This will be used to identify your table. ${TABLE_NAME_RULE.replace("Table name must be b", "B")}`}
                  errorText={shown("name")}
                >
                  <Input
                    value={input.name}
                    onChange={({ detail }) => update({ name: detail.value })}
                    placeholder="Enter the table name"
                    autoComplete={false}
                    spellcheck={false}
                    invalid={Boolean(shown("name"))}
                  />
                </FormField>
                <KeyField
                  label="Partition key"
                  description="The partition key is part of the table's primary key. It is a hash value that is used to retrieve items from your table and allocate data across hosts for scalability and availability."
                  value={input.partitionKey}
                  onChange={(partitionKey) => update({ partitionKey })}
                  error={shown("partitionKey")}
                  placeholder="Enter the partition key name"
                />
                <KeyField
                  label="Sort key - optional"
                  description="You can use a sort key as the second part of a table's primary key. The sort key allows you to sort or search among all items sharing the same partition key."
                  value={input.sortKey}
                  onChange={(sortKey) => update({ sortKey })}
                  error={shown("sortKey")}
                  placeholder="Enter the sort key name"
                />
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2">Table settings</Header>}>
              <SpaceBetween size="l">
                <Tiles
                  ariaLabel="Table settings"
                  value={input.settings}
                  onChange={({ detail }) => update({ settings: detail.value as CreateTableInput["settings"] })}
                  items={[
                    {
                      value: "default",
                      label: "Default settings",
                      description:
                        "The fastest way to create your table. You can modify most of these settings after your table has been created. To modify these settings now, choose 'Customize settings'.",
                    },
                    {
                      value: "customize",
                      label: "Customize settings",
                      description: "Use these advanced features to make DynamoDB work better for your needs.",
                    },
                  ]}
                />
                {input.settings === "default" && <DefaultSettingsTable />}
              </SpaceBetween>
            </Container>

            {input.settings === "customize" && (
              <>
                <Container
                  header={
                    <Header variant="h2" description="Choose a table class that optimizes for your table's storage and access needs.">
                      Table class
                    </Header>
                  }
                >
                  <Tiles
                    ariaLabel="Table class"
                    value={input.tableClass}
                    onChange={({ detail }) => update({ tableClass: detail.value as CreateTableInput["tableClass"] })}
                    items={[
                      {
                        value: "STANDARD",
                        label: "DynamoDB Standard",
                        description:
                          "The default general-purpose table class. Recommended for the vast majority of tables that store frequently accessed data, with throughput (reads and writes) as the dominant table cost.",
                      },
                      {
                        value: "STANDARD_INFREQUENT_ACCESS",
                        label: "DynamoDB Standard-IA",
                        description: "Recommended for tables that store data that is infrequently accessed, with storage as the dominant table cost.",
                      },
                    ]}
                  />
                </Container>
                <Container header={<Header variant="h2">Read/write capacity settings</Header>}>
                  <SpaceBetween size="l">
                    <Tiles
                      ariaLabel="Capacity mode"
                      value={input.capacityMode}
                      onChange={({ detail }) => update({ capacityMode: detail.value as CreateTableInput["capacityMode"] })}
                      items={[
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
                      <Grid gridDefinition={[{ colspan: { default: 12, s: 6 } }, { colspan: { default: 12, s: 6 } }]}>
                        <FormField
                          label="Read capacity units"
                          description="Provisioned capacity units for reads, from 1 to 40,000."
                          errorText={shown("readCapacity")}
                        >
                          <Input type="number" value={read} onChange={({ detail }) => setRead(detail.value)} invalid={Boolean(shown("readCapacity"))} />
                        </FormField>
                        <FormField
                          label="Write capacity units"
                          description="Provisioned capacity units for writes, from 1 to 40,000."
                          errorText={shown("writeCapacity")}
                        >
                          <Input type="number" value={write} onChange={({ detail }) => setWrite(detail.value)} invalid={Boolean(shown("writeCapacity"))} />
                        </FormField>
                      </Grid>
                    )}
                  </SpaceBetween>
                </Container>
                <Container
                  header={
                    <Header
                      variant="h2"
                      description="All user data stored in DynamoDB is fully encrypted at rest. By default, DynamoDB manages the encryption key, and you are not charged any fee for using it."
                    >
                      Encryption at rest
                    </Header>
                  }
                >
                  <Tiles
                    ariaLabel="Encryption key management"
                    value="owned"
                    columns={1}
                    items={[
                      { value: "owned", label: "Owned by Amazon DynamoDB", description: "The AWS owned key is used. Default." },
                      { value: "aws-managed", label: "AWS managed key", description: "Key alias: aws/dynamodb.", disabled: true },
                      { value: "customer", label: "Stored in your account, and owned and managed by you", description: "A customer managed key.", disabled: true },
                    ]}
                  />
                </Container>
              </>
            )}

            <TagsSection tags={input.tags} onChange={(tags) => update({ tags })} error={shown("tags")} />
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function DefaultSettingsTable() {
  const rows = [
    ["Table class", "DynamoDB Standard", "Yes"],
    ["Capacity mode", "On-demand", "Yes"],
    ["Maximum read request units", "-", "Yes"],
    ["Maximum write request units", "-", "Yes"],
    ["Local secondary indexes", "-", "No"],
    ["Global secondary indexes", "-", "Yes"],
    ["Encryption key management", "Owned by Amazon DynamoDB", "Yes"],
    ["Deletion protection", "Off", "Yes"],
    ["Resource-based policy", "Not active", "Yes"],
  ].map(([setting, value, editable]) => ({ setting, value, editable }));
  return (
    <Table
      variant="embedded"
      items={rows}
      trackBy="setting"
      ariaLabels={{ tableLabel: "Default table settings" }}
      header={
        <Header variant="h3" description="These are the default settings for your new table. You can change some of these settings after creating the table.">
          Default table settings
        </Header>
      }
      columnDefinitions={[
        { id: "setting", header: "Setting", isRowHeader: true, cell: (row) => row.setting },
        { id: "value", header: "Value", cell: (row) => row.value },
        { id: "editable", header: "Editable after creation", cell: (row) => row.editable },
      ]}
    />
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
    <Container
      header={
        <Header
          variant="h2"
          description="Tags are pairs of keys and optional values, that you can assign to AWS resources. You can use tags to control access to your resources or track your AWS spending."
        >
          Tags
        </Header>
      }
    >
      <FormField errorText={error} stretch>
        <AttributeEditor
          items={tags}
          addButtonText="Add new tag"
          removeButtonText="Remove"
          disableAddButton={tags.length >= 50}
          onAddButtonClick={() => onChange([...tags, { key: "", value: "" }])}
          onRemoveButtonClick={({ detail }) => onChange(tags.filter((_, position) => position !== detail.itemIndex))}
          empty="No tags are associated with the resource."
          additionalInfo={`You can add ${50 - tags.length} more tags.`}
          definition={[
            {
              label: "Key",
              control: (tag, index) => <Input value={tag.key} onChange={({ detail }) => set(index, { key: detail.value })} placeholder="Enter key" />,
            },
            {
              label: "Value - optional",
              control: (tag, index) => <Input value={tag.value} onChange={({ detail }) => set(index, { value: detail.value })} placeholder="Enter value" />,
            },
          ]}
        />
      </FormField>
    </Container>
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
  table: DynamoTable;
  tab: TableTab;
  go: (view: View) => void;
  open: (view: View) => void;
  onTab: (tab: TableTab) => void;
  onDelete: () => void;
}) {
  const size = table.items.reduce((sum, item) => sum + itemSize(item), 0);
  const overview = (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">General information</Header>}>
        <Details
          items={[
            { label: "Partition key", value: keyLabel(table.partitionKey) },
            { label: "Sort key", value: keyLabel(table.sortKey) },
            { label: "Capacity mode", value: table.capacityMode === "on-demand" ? "On-demand" : "Provisioned" },
            { label: "Table status", value: <TableStatus table={table} /> },
            { label: "Point-in-time recovery (PITR)", value: table.pitr ? "On" : "Off" },
            { label: "Table class", value: tableClassLabel(table) },
            { label: "Creation date", value: formatDate(table.createdAt) },
            { label: "Encryption", value: "Owned by Amazon DynamoDB" },
            {
              label: "Amazon Resource Name (ARN)",
              value: (
                <CopyToClipboard
                  variant="inline"
                  textToCopy={tableArn(table.name)}
                  copyButtonAriaLabel="Copy ARN"
                  copySuccessText="ARN copied"
                  copyErrorText="ARN couldn't be copied"
                />
              ),
            },
          ]}
        />
      </Container>
      <Container header={<Header variant="h2">Items summary</Header>}>
        <Details
          items={[
            { label: "Item count", value: table.items.length },
            { label: "Table size", value: formatBytes(size) },
            { label: "Average item size", value: formatBytes(table.items.length ? Math.round(size / table.items.length) : 0) },
          ]}
        />
      </Container>
      {table.capacityMode === "provisioned" && (
        <Container header={<Header variant="h2">Capacity</Header>}>
          <Details
            items={[
              { label: "Read capacity units", value: table.readCapacity },
              { label: "Write capacity units", value: table.writeCapacity },
            ]}
          />
        </Container>
      )}
    </SpaceBetween>
  );

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "DynamoDB", onClick: () => go({ name: "dashboard" }) },
            { label: "Tables", onClick: () => go({ name: "tables" }) },
            { label: table.name },
          ]}
        />
      }
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onDelete}>Delete table</Button>
              <Button variant="primary" onClick={() => open({ name: "explore", table: table.name })}>
                Explore table items
              </Button>
            </SpaceBetween>
          }
        >
          {table.name}
        </Header>
      }
    >
      <Tabs
        ariaLabel="Table details"
        activeTabId={tab}
        onChange={({ detail }) => onTab(detail.activeTabId as TableTab)}
        tabs={[
          { id: "overview", label: "Overview", content: overview },
          { id: "indexes", label: "Indexes", disabled: true, disabledReason: NOT_IN_LAB },
          { id: "monitor", label: "Monitor", disabled: true, disabledReason: NOT_IN_LAB },
          { id: "global-tables", label: "Global tables", disabled: true, disabledReason: NOT_IN_LAB },
          { id: "backups", label: "Backups", content: <BackupsTab table={table} onEdit={() => go({ name: "edit-pitr", table: table.name })} /> },
          { id: "exports", label: "Exports and streams", disabled: true, disabledReason: NOT_IN_LAB },
          { id: "additional-settings", label: "Additional settings", disabled: true, disabledReason: NOT_IN_LAB },
        ]}
      />
    </ContentLayout>
  );
}

function BackupsTab({ table, onEdit }: { table: DynamoTable; onEdit: () => void }) {
  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            info={info}
            description="Point-in-time recovery helps protect your DynamoDB tables from accidental write or delete operations. With PITR, you can restore a table to any second within the backup recovery period."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Restore
                </Button>
                <Button onClick={onEdit}>Edit</Button>
              </SpaceBetween>
            }
          >
            Point-in-time recovery (PITR)
          </Header>
        }
      >
        <Details
          columns={4}
          items={[
            { label: "Status", value: table.pitr ? <Status tone="ok">On</Status> : <Status tone="stopped">Off</Status> },
            ...(table.pitr
              ? [
                  { label: "Backup recovery period", value: `${table.pitr.recoveryPeriodDays} days` },
                  { label: "Earliest restorable time", value: formatDate(table.pitr.enabledAt) },
                  { label: "Latest restorable time", value: formatDate(table.pitr.enabledAt) },
                ]
              : []),
          ]}
        />
      </Container>
      <OnDemandBackups thirdColumn="Creation time" description="On-demand backups of this table." />
    </SpaceBetween>
  );
}

function EditPitrView({
  table,
  go,
  onSave,
}: {
  table: DynamoTable;
  go: (view: View) => void;
  onSave: (input: { enabled: boolean; recoveryPeriodDays: number }) => string | null;
}) {
  const [enabled, setEnabled] = useState(Boolean(table.pitr));
  const [days, setDays] = useState(String(table.pitr?.recoveryPeriodDays ?? 35));
  const [error, setError] = useState<string | null>(null);
  const cancel = () => go({ name: "table", table: table.name, tab: "backups" });
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "DynamoDB", onClick: () => go({ name: "dashboard" }) },
            { label: "Tables", onClick: () => go({ name: "tables" }) },
            { label: table.name, onClick: cancel },
            { label: "Edit point-in-time recovery" },
          ]}
        />
      }
      header={
        <Header variant="h1" info={info}>
          Edit point-in-time recovery
        </Header>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setError(onSave({ enabled, recoveryPeriodDays: Number(days) }));
        }}
      >
        <Form errorText={error} actions={<FormButtons onCancel={cancel} submitLabel="Save changes" />}>
          <Container header={<Header variant="h2">Point-in-time recovery settings</Header>}>
            <SpaceBetween size="l">
              <Checkbox
                checked={enabled}
                onChange={({ detail }) => setEnabled(detail.checked)}
                description="Continuous backups let you restore the table to any second in the backup recovery period. Billed per GB of table data (simulated)."
              >
                Turn on point-in-time recovery
              </Checkbox>
              {enabled && (
                <FormField
                  label="Backup recovery period"
                  description="The number of days of backups to keep, between 1 and 35. The default is 35 days."
                  constraintText="Days"
                >
                  <Input type="number" value={days} onChange={({ detail }) => setDays(detail.value)} />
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
/* Explore items                                                          */
/* ---------------------------------------------------------------------- */

const emptyFilter = (): ReadFilter => ({ attribute: "", type: "S", condition: "=", value: "" });

const FILTER_TYPE_OPTIONS = [
  { value: "S", label: "String" },
  { value: "N", label: "Number" },
  { value: "BOOL", label: "Boolean" },
];

function ExploreView({
  sim,
  table,
  go,
  open,
  onRun,
  onDelete,
}: {
  sim: DynamoState;
  table: DynamoTable | null;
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
  const [itemFilter, setItemFilter] = useState("");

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
  const names = [...keyNames, ...otherNames];
  const needle = itemFilter.trim().toLowerCase();
  const visibleItems = needle ? items.filter((item) => names.some((name) => item[name] && displayValue(item[name]).toLowerCase().includes(needle))) : items;
  const selectedItems = table ? visibleItems.filter((item) => selected.includes(itemKey(table, item))) : [];

  const tablesPanel = (
    <Container header={<Header variant="h2" counter={`(${sim.tables.length})`}>Tables</Header>}>
      <SpaceBetween size="s">
        <TextFilter
          filteringText={tableFilter}
          onChange={({ detail }) => setTableFilter(detail.filteringText)}
          filteringPlaceholder="Find tables by table name"
          filteringAriaLabel="Find tables"
        />
        {sim.tables.length === 0 ? (
          <Box color="text-body-secondary">No tables</Box>
        ) : (
          <RadioGroup
            ariaLabel="Tables"
            value={table?.name ?? null}
            onChange={({ detail }) => open({ name: "explore", table: detail.value })}
            items={tables.map((item) => ({ value: item.name, label: item.name }))}
          />
        )}
      </SpaceBetween>
    </Container>
  );

  const crumbs = (
    <Crumbs
      items={[{ label: "DynamoDB", onClick: () => go({ name: "dashboard" }) }, { label: "Explore items" }, ...(table ? [{ label: table.name }] : [])]}
    />
  );

  if (!table) {
    return (
      <ContentLayout breadcrumbs={crumbs} header={<Header variant="h1">Explore items</Header>}>
        <Grid gridDefinition={[{ colspan: { default: 12, l: 3 } }, { colspan: { default: 12, l: 9 } }]}>
          {tablesPanel}
          <Container header={<Header variant="h2">No table selected</Header>}>
            <SpaceBetween size="m">
              <Box color="text-body-secondary">Create a table first, then come back to add and read items.</Box>
              <Button variant="primary" onClick={() => go({ name: "create-table" })}>
                Create table
              </Button>
            </SpaceBetween>
          </Container>
        </Grid>
      </ContentLayout>
    );
  }

  const sortKey = table.sortKey;

  return (
    <ContentLayout
      breadcrumbs={crumbs}
      header={
        <Header variant="h1" description="Explore items in the table. Choose Scan to read every item, or Query to read the items for one partition key value.">
          {table.name}
        </Header>
      }
    >
      <Grid gridDefinition={[{ colspan: { default: 12, l: 3 } }, { colspan: { default: 12, l: 9 } }]}>
        {tablesPanel}
        <SpaceBetween size="l">
          <form onSubmit={runRequest} noValidate>
            <Container header={<Header variant="h2">Scan or query items</Header>}>
              <SpaceBetween size="l">
                <SegmentedControl
                  label="Scan or query"
                  selectedId={mode}
                  onChange={({ detail }) => {
                    setMode(detail.selectedId as "scan" | "query");
                    setError(null);
                  }}
                  options={[
                    { id: "scan", text: "Scan" },
                    { id: "query", text: "Query" },
                  ]}
                />
                <Grid gridDefinition={[{ colspan: { default: 12, s: 6 } }, { colspan: { default: 12, s: 6 } }]}>
                  <FormField label="Select a table or index">
                    <Select
                      selectedOption={{ value: table.name, label: `Table - ${table.name}` }}
                      options={[{ value: table.name, label: `Table - ${table.name}` }]}
                      onChange={() => undefined}
                    />
                  </FormField>
                  <FormField label="Select attribute projection">
                    <Select disabled selectedOption={{ value: "all", label: "All attributes" }} options={[{ value: "all", label: "All attributes" }]} onChange={() => undefined} />
                  </FormField>
                </Grid>
                {mode === "query" && (
                  <Grid gridDefinition={[{ colspan: { default: 12, s: 6 } }, { colspan: { default: 12, s: 6 } }]}>
                    <FormField label={`${table.partitionKey.name} (Partition key)`}>
                      <Input
                        value={partitionValue}
                        onChange={({ detail }) => setPartitionValue(detail.value)}
                        placeholder="Enter partition key value"
                        autoComplete={false}
                      />
                    </FormField>
                    {sortKey ? (
                      <FormField label={`${sortKey.name} (Sort key) - optional`} stretch>
                        <SpaceBetween size="xs">
                          <Select
                            ariaLabel="Sort key condition"
                            selectedOption={SORT_OPERATORS.find((option) => option.value === operator) ?? null}
                            onChange={({ detail }) => setOperator(detail.selectedOption.value as SortOperator)}
                            options={SORT_OPERATORS}
                          />
                          <Input ariaLabel="Sort key value" value={sortValue} onChange={({ detail }) => setSortValue(detail.value)} placeholder="Enter sort key value" />
                          {operator === "between" && (
                            <Input ariaLabel="Sort key upper value" value={sortValue2} onChange={({ detail }) => setSortValue2(detail.value)} placeholder="and" />
                          )}
                        </SpaceBetween>
                      </FormField>
                    ) : (
                      <div />
                    )}
                  </Grid>
                )}
                <FormField label="Filters - optional" stretch>
                  <AttributeEditor
                    items={filters}
                    addButtonText="Add filter"
                    removeButtonText="Remove"
                    onAddButtonClick={() => setFilters((current) => [...current, emptyFilter()])}
                    onRemoveButtonClick={({ detail }) => setFilters((current) => current.filter((_, position) => position !== detail.itemIndex))}
                    definition={[
                      {
                        label: "Attribute name",
                        control: (filter, index) => (
                          <Input
                            ariaLabel={`Filter ${index + 1} attribute name`}
                            value={filter.attribute}
                            onChange={({ detail }) => setFilter(index, { attribute: detail.value })}
                            placeholder="Enter attribute name"
                          />
                        ),
                      },
                      {
                        label: "Type",
                        control: (filter, index) => (
                          <Select
                            ariaLabel={`Filter ${index + 1} type`}
                            selectedOption={FILTER_TYPE_OPTIONS.find((option) => option.value === filter.type) ?? null}
                            onChange={({ detail }) => setFilter(index, { type: detail.selectedOption.value as ReadFilter["type"] })}
                            options={FILTER_TYPE_OPTIONS}
                          />
                        ),
                      },
                      {
                        label: "Condition",
                        control: (filter, index) => (
                          <Select
                            ariaLabel={`Filter ${index + 1} condition`}
                            selectedOption={FILTER_CONDITIONS.find((option) => option.value === filter.condition) ?? null}
                            onChange={({ detail }) => setFilter(index, { condition: detail.selectedOption.value as FilterCondition })}
                            options={FILTER_CONDITIONS}
                          />
                        ),
                      },
                      {
                        label: "Value",
                        control: (filter, index) => (
                          <Input
                            ariaLabel={`Filter ${index + 1} value`}
                            value={filter.value}
                            disabled={filter.condition === "exists"}
                            onChange={({ detail }) => setFilter(index, { value: detail.value })}
                            placeholder="Enter attribute value"
                          />
                        ),
                      },
                    ]}
                  />
                </FormField>
                {error && <Alert type="error">{error}</Alert>}
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="primary">Run</Button>
                  <Button formAction="none" variant="link" onClick={reset}>
                    Reset
                  </Button>
                </SpaceBetween>
              </SpaceBetween>
            </Container>
          </form>

          {shown && (
            <SpaceBetween size="s">
              <Alert type="success">
                Completed · Items returned: {shown.returned} · Items scanned: {shown.scanned} · Efficiency: {efficiency(shown)}% · RCUs consumed:{" "}
                {shown.rcu}
              </Alert>
              <Alert type="info" header="Read cost at scale (simulated)">
                {shown.mode === "scan"
                  ? `A scan reads every item, then applies filters. If ${table.name} held ${AT_SCALE_ITEMS.toLocaleString("en-US")} items of this size, this scan would read all of them and consume about ${rcuAtScale(table, shown).toLocaleString("en-US")} RCUs.`
                  : `A query reads only the items with this partition key value. Even with ${AT_SCALE_ITEMS.toLocaleString("en-US")} items in ${table.name}, this query would still read ${shown.scanned} item(s) and consume about ${rcuAtScale(table, shown)} RCUs.`}
              </Alert>
            </SpaceBetween>
          )}

          <Table
            variant="container"
            items={visibleItems}
            trackBy={(item) => itemKey(table, item)}
            selectionType="multi"
            selectedItems={selectedItems}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems.map((item) => itemKey(table, item)))}
            ariaLabels={{
              selectionGroupLabel: "Item selection",
              allItemsSelectionLabel: () => "Select all items",
              itemSelectionLabel: (_, item) => `Select item ${itemKey(table, item)}`,
              tableLabel: "Items returned",
            }}
            header={
              <Header
                variant="h2"
                counter={`(${items.length})`}
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button iconName="remove" disabled={selected.length === 0} onClick={() => onDelete(selected)}>
                      Delete items
                    </Button>
                    <Button variant="primary" onClick={() => go({ name: "create-item", table: table.name })}>
                      Create item
                    </Button>
                  </SpaceBetween>
                }
              >
                Items returned
              </Header>
            }
            filter={
              <TextFilter
                filteringText={itemFilter}
                onChange={({ detail }) => setItemFilter(detail.filteringText)}
                filteringPlaceholder="Find items"
                filteringAriaLabel="Find items"
              />
            }
            pagination={pagination}
            columnDefinitions={names.map((name, index) => ({
              id: name,
              header: name,
              isRowHeader: index === 0,
              cell: (item: Item) =>
                item[name] ? (
                  keyNames.includes(name) ? (
                    <Box variant="strong">{displayValue(item[name])}</Box>
                  ) : (
                    displayValue(item[name])
                  )
                ) : (
                  <Box color="text-status-inactive">-</Box>
                ),
            }))}
            empty={
              <EmptyState
                title="The query did not return any results"
                body={shown ? "Try a different partition key value or remove filters." : "This table has no items yet. Choose Create item to add one."}
              />
            }
          />
        </SpaceBetween>
      </Grid>
    </ContentLayout>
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

const BOOL_OPTIONS = [
  { value: "true", label: "True" },
  { value: "false", label: "False" },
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

function itemToRows(item: Item, table: DynamoTable, startId: number): AttributeRow[] {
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

function CreateItemView({ table, go, onCreate }: { table: DynamoTable; go: (view: View) => void; onCreate: (item: Item) => string | null }) {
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

  function valueControl(row: AttributeRow, position: number) {
    const label = row.key ? `${row.name} value` : `Attribute ${position} value`;
    if (row.type === "BOOL") {
      return (
        <Select
          ariaLabel={label}
          selectedOption={BOOL_OPTIONS.find((option) => option.value === row.value) ?? null}
          onChange={({ detail }) => setRow(row.id, { value: detail.selectedOption.value ?? "false" })}
          options={BOOL_OPTIONS}
        />
      );
    }
    if (row.type === "NULL") {
      return <Box variant="code">null</Box>;
    }
    return (
      <Input
        ariaLabel={label}
        value={row.value}
        onChange={({ detail }) => setRow(row.id, { value: detail.value })}
        placeholder={row.type === "L" ? '["Croissant", "Baguette"]' : row.type === "M" ? '{"size": "large"}' : "Enter value"}
      />
    );
  }

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "DynamoDB", onClick: () => go({ name: "dashboard" }) },
            { label: "Explore items", onClick: cancel },
            { label: table.name, onClick: cancel },
            { label: "Create item" },
          ]}
        />
      }
      header={
        <Header
          variant="h1"
          description="You can add, remove, or edit the attributes of an item. You can nest attributes inside other attributes up to 32 levels deep."
          actions={
            <SegmentedControl
              label="Editor view"
              selectedId={mode}
              onChange={({ detail }) => switchMode(detail.selectedId as "form" | "json")}
              options={[
                { id: "form", text: "Form" },
                { id: "json", text: "JSON view" },
              ]}
            />
          }
        >
          Create item
        </Header>
      }
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={cancel} submitLabel="Create item" />}>
          {mode === "form" ? (
            <Container header={<Header variant="h2">Attributes</Header>}>
              <AttributeEditor
                items={rows}
                hideAddButton
                addButtonText="Add new attribute"
                additionalActions={
                  <ButtonDropdown
                    items={ADD_OPTIONS.map((option) => ({
                      id: option.value,
                      text: option.label,
                      disabled: option.disabled,
                      disabledReason: option.disabled ? NOT_IN_LAB : undefined,
                    }))}
                    onItemClick={({ detail }) => addRow(detail.id)}
                  >
                    Add new attribute
                  </ButtonDropdown>
                }
                removeButtonText="Remove"
                isItemRemovable={(row) => !row.key}
                removeButtonAriaLabel={(row) => `Remove attribute ${row.name || rows.indexOf(row) + 1}`}
                onRemoveButtonClick={({ detail }) => {
                  const removed = rows[detail.itemIndex];
                  setRows((current) => current.filter((item) => item.id !== removed?.id));
                }}
                definition={[
                  {
                    label: "Attribute name",
                    control: (row, index) =>
                      row.key ? (
                        <div>
                          <Box variant="strong">{row.name}</Box>
                          <Box variant="small" color="text-body-secondary" display="block">
                            {row.key}
                          </Box>
                        </div>
                      ) : (
                        <Input
                          ariaLabel={`Attribute ${index + 1} name`}
                          value={row.name}
                          onChange={({ detail }) => setRow(row.id, { name: detail.value })}
                          placeholder="Enter attribute name"
                        />
                      ),
                  },
                  { label: "Value", control: (row, index) => valueControl(row, index + 1) },
                  { label: "Type", control: (row) => <Box padding={{ top: "xxs" }}>{ROW_TYPE_LABELS[row.type]}</Box> },
                ]}
              />
            </Container>
          ) : (
            <Container
              header={
                <Header
                  variant="h2"
                  actions={
                    <Toggle checked={dynamodbJson} onChange={({ detail }) => toggleDynamodbJson(detail.checked)}>
                      View DynamoDB JSON
                    </Toggle>
                  }
                >
                  Attributes
                </Header>
              }
            >
              <Textarea ariaLabel="Item JSON" rows={14} spellcheck={false} value={json} onChange={({ detail }) => setJson(detail.value)} />
            </Container>
          )}
        </Form>
      </form>
    </ContentLayout>
  );
}
