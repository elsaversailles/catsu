"use client";

/**
 * Lab 7 on AWS: a products API built from three services in one console.
 * DynamoDB holds the Products table, Lambda runs the products-api function,
 * and API Gateway exposes it as a REST API with a stage and a method tester.
 * The side navigation, title and product label follow the service area of
 * the current page, like the real console does.
 */

import Alert from "@cloudscape-design/components/alert";
import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TextFilter from "@cloudscape-design/components/text-filter";
import Textarea from "@cloudscape-design/components/textarea";
import Tiles from "@cloudscape-design/components/tiles";
import Toggle from "@cloudscape-design/components/toggle";
import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  ACCOUNT_ID,
  countMethods,
  createFunction,
  createInitialServerlessState,
  createResource,
  createRestApi,
  createTable,
  deleteFunction,
  deleteMethod,
  deleteResource,
  deleteRestApi,
  deleteTable,
  deployApi,
  ENDPOINT_TYPES,
  endpointLabel,
  findApi,
  findFunction,
  findResource,
  findRole,
  findTable,
  functionArn,
  functionTriggers,
  HANDLER_CODE,
  HTTP_METHODS,
  invokeUrl,
  KEY_TYPE_LABELS,
  lastTest,
  LAB_ROLE,
  LAB_STAGE,
  NEW_STAGE,
  putMethod,
  reasonPhrase,
  REGION,
  REGION_LABEL,
  roleArn,
  rolePermissionRows,
  RUNTIMES,
  runtimeLabel,
  serverlessApiAwsResources,
  serverlessApiAwsTasks,
  setEnvironment,
  stageDeployment,
  stageIsCurrent,
  tableArn,
  testMethod,
  updateBasicSettings,
  updateIntegration,
  validateCreateTable,
  type ApiResource,
  type Architecture,
  type CreateTableInput,
  type EndpointType,
  type EnvVar,
  type HttpMethod,
  type Integration,
  type Item,
  type KeyType,
  type LambdaFunction,
  type RestApi,
  type Runtime,
  type ServerlessState,
  type SimResult,
  type Table as DynamoTable,
} from "@/lib/console/wave2/serverless-api-aws-sim";
import { AwsConsoleFrame } from "../aws/aws-frame";
import { ConfirmModal, Crumbs, Details, NOT_IN_LAB, Status } from "../aws/aws-ui";
import type { NavGroup } from "../console-shell";
import { nowIso, useConsole, useLabState, type Flash } from "../kit";

type FnTab = "code" | "configuration";
type ConfigTab = "general" | "triggers" | "permissions" | "environment";
type MethodTab = "method-request" | "integration-request" | "integration-response" | "method-response" | "test";

type View =
  | { name: "ddb-tables" }
  | { name: "ddb-create" }
  | { name: "ddb-table"; table: string }
  | { name: "ddb-explore"; table: string | null }
  | { name: "fn-list" }
  | { name: "fn-create" }
  | { name: "fn"; fn: string; tab: FnTab; config: ConfigTab }
  | { name: "fn-edit-settings"; fn: string }
  | { name: "fn-edit-env"; fn: string }
  | { name: "api-list" }
  | { name: "api-choose" }
  | { name: "api-create" }
  | { name: "api-resources"; api: string; resourceId: string; method: HttpMethod | null; tab: MethodTab }
  | { name: "api-create-resource"; api: string; parentId: string }
  | { name: "api-create-method"; api: string; resourceId: string }
  | { name: "api-edit-integration"; api: string; resourceId: string; method: HttpMethod }
  | { name: "api-stages"; api: string; stage: string | null };

type Dialog =
  | { kind: "delete-table"; table: string }
  | { kind: "delete-function"; fn: string }
  | { kind: "delete-api"; api: string }
  | { kind: "delete-resource"; api: string; resourceId: string }
  | { kind: "delete-method"; api: string; resourceId: string; method: HttpMethod }
  | { kind: "deploy"; api: string }
  | null;

const info = <Link variant="info">Info</Link>;

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });
const formatDate = (iso: string) => `${dateFormat.format(new Date(iso))} UTC`;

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

function SimpleConfirm({ title, body, confirmLabel, onConfirm, onClose }: { title: string; body: ReactNode; confirmLabel: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal
      visible
      header={title}
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      {body}
    </Modal>
  );
}

function area(view: View): "ddb" | "fn" | "api" {
  return view.name.startsWith("ddb") ? "ddb" : view.name.startsWith("fn") ? "fn" : "api";
}

export function ServerlessApiAwsConsole() {
  const [sim, setSim] = useLabState<ServerlessState>(createInitialServerlessState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [lastMethod, setLastMethod] = useState<Record<string, { resourceId: string; method: HttpMethod }>>({});
  const state = useConsole<View>(
    { name: "ddb-tables" },
    { entries: { dynamodb: { name: "ddb-tables" }, lambda: { name: "fn-list" }, "api-gateway": { name: "api-list" } } },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => serverlessApiAwsTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  const run = useCallback(
    (result: SimResult, success?: string, next?: View): string | null => {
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
    },
    [go, setFlash, setSim],
  );

  const toResources = (apiId: string, resourceId: string, method: HttpMethod | null, tab: MethodTab = "method-request", message?: Flash) => {
    if (method) {
      setLastMethod((current) => ({ ...current, [apiId]: { resourceId, method } }));
    }
    go({ name: "api-resources", api: apiId, resourceId, method, tab }, message);
  };
  /** The Resources page, back on the method the learner last worked on. */
  const openResources = (api: RestApi) => {
    const last = lastMethod[api.id];
    const resource = last && findResource(api, last.resourceId);
    if (resource && resource.methods.some((method) => method.httpMethod === last.method)) {
      toResources(api.id, resource.id, last.method, "method-request");
    } else {
      toResources(api.id, api.resources[0].id, null);
    }
  };

  const section = area(view);
  const currentApi = "api" in view ? findApi(sim, view.api) : undefined;

  let navTitle: string;
  let navGroups: NavGroup[];
  if (section === "ddb") {
    navTitle = "DynamoDB";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Dashboard" },
          { label: "Tables", active: ["ddb-tables", "ddb-create", "ddb-table"].includes(view.name), onSelect: () => go({ name: "ddb-tables" }) },
          { label: "Explore items", active: view.name === "ddb-explore", onSelect: () => go({ name: "ddb-explore", table: sim.tables[0]?.name ?? null }) },
          { label: "PartiQL editor" },
          { label: "Backups" },
          { label: "Exports to S3" },
          { label: "Imports from S3" },
          { label: "Integrations" },
          { label: "Reserved capacity" },
          { label: "Settings" },
        ],
      },
      { label: "DAX", items: [{ label: "Clusters" }, { label: "Subnet groups" }, { label: "Parameter groups" }, { label: "Events" }] },
    ];
  } else if (section === "fn") {
    navTitle = "Lambda";
    navGroups = [
      {
        label: "",
        items: [{ label: "Dashboard" }, { label: "Applications" }, { label: "Functions", active: true, onSelect: () => go({ name: "fn-list" }) }],
      },
      {
        label: "Additional resources",
        items: [{ label: "Code signing configurations" }, { label: "Event source mappings" }, { label: "Layers" }, { label: "Replicas" }],
      },
      { label: "Related AWS resources", items: [{ label: "Step Functions state machines" }] },
    ];
  } else {
    navTitle = "API Gateway";
    navGroups = [
      {
        label: "",
        items: [
          { label: "APIs", active: !currentApi, onSelect: () => go({ name: "api-list" }) },
          { label: "Custom domain names" },
          { label: "Domain name access associations" },
          { label: "VPC links" },
        ],
      },
      ...(currentApi
        ? [
            {
              label: `API: ${currentApi.name}`,
              items: [
                {
                  label: "Resources",
                  active: ["api-resources", "api-create-resource", "api-create-method", "api-edit-integration"].includes(view.name),
                  onSelect: () => openResources(currentApi),
                },
                {
                  label: "Stages",
                  active: view.name === "api-stages",
                  onSelect: () => go({ name: "api-stages", api: currentApi.id, stage: currentApi.stages[0]?.name ?? null }),
                },
                { label: "Authorizers" },
                { label: "Gateway responses" },
                { label: "Models" },
                { label: "Resource policy" },
                { label: "Documentation" },
                { label: "Dashboard" },
                { label: "API settings" },
              ],
            },
          ]
        : []),
      { label: "Settings and usage", items: [{ label: "Usage plans" }, { label: "API keys" }, { label: "Client certificates" }, { label: "Settings" }] },
    ];
  }

  let content: ReactNode;
  const notFound = (what: string, back: View) => (
    <Alert type="error" header={`${what} not found`} action={<Button onClick={() => go(back)}>Go back</Button>}>
      It no longer exists.
    </Alert>
  );

  switch (view.name) {
    case "ddb-tables":
      content = (
        <TablesView
          sim={sim}
          onCreate={() => go({ name: "ddb-create" })}
          onOpen={(table) => go({ name: "ddb-table", table })}
          onDelete={(table) => setDialog({ kind: "delete-table", table })}
        />
      );
      break;
    case "ddb-create":
      content = (
        <CreateTableView
          sim={sim}
          onCancel={() => go({ name: "ddb-tables" })}
          onCreate={(input) => run(createTable(sim, input, nowIso()), `The ${input.name.trim()} table was created successfully.`, { name: "ddb-tables" })}
        />
      );
      break;
    case "ddb-table": {
      const table = findTable(sim, view.table);
      content = table ? (
        <TableDetailView table={table} onBack={() => go({ name: "ddb-tables" })} onExplore={() => go({ name: "ddb-explore", table: table.name })} />
      ) : (
        notFound("Table", { name: "ddb-tables" })
      );
      break;
    }
    case "ddb-explore":
      content = <ExploreView sim={sim} tableName={view.table} onTable={(table) => go({ name: "ddb-explore", table })} onBack={() => go({ name: "ddb-tables" })} />;
      break;
    case "fn-list":
      content = (
        <FunctionsView
          sim={sim}
          onCreate={() => go({ name: "fn-create" })}
          onOpen={(fn) => go({ name: "fn", fn, tab: "code", config: "general" })}
          onDelete={(fn) => setDialog({ kind: "delete-function", fn })}
        />
      );
      break;
    case "fn-create":
      content = (
        <CreateFunctionView
          sim={sim}
          onCancel={() => go({ name: "fn-list" })}
          onCreate={(input) =>
            run(
              createFunction(sim, input, nowIso()),
              `Successfully created the function ${input.name.trim()}. You can now change its code and configuration.`,
              { name: "fn", fn: input.name.trim(), tab: "code", config: "general" },
            )
          }
        />
      );
      break;
    case "fn": {
      const fn = findFunction(sim, view.fn);
      content = fn ? (
        <FunctionView
          sim={sim}
          fn={fn}
          tab={view.tab}
          config={view.config}
          onTab={(tab) => state.setView({ ...view, tab })}
          onConfig={(config) => state.setView({ ...view, config })}
          onBack={() => go({ name: "fn-list" })}
          onEditSettings={() => go({ name: "fn-edit-settings", fn: fn.name })}
          onEditEnv={() => go({ name: "fn-edit-env", fn: fn.name })}
          onDelete={() => setDialog({ kind: "delete-function", fn: fn.name })}
        />
      ) : (
        notFound("Function", { name: "fn-list" })
      );
      break;
    }
    case "fn-edit-settings": {
      const fn = findFunction(sim, view.fn);
      const back: View = { name: "fn", fn: view.fn, tab: "configuration", config: "general" };
      content = fn ? (
        <EditSettingsView
          sim={sim}
          fn={fn}
          onBack={() => go({ name: "fn-list" })}
          onCancel={() => go(back)}
          onSave={(input) =>
            run(updateBasicSettings(sim, fn.name, input, nowIso()), `Successfully updated the function ${fn.name}.`, {
              ...back,
              config: input.roleName !== fn.roleName ? "permissions" : "general",
            })
          }
        />
      ) : (
        notFound("Function", { name: "fn-list" })
      );
      break;
    }
    case "fn-edit-env": {
      const fn = findFunction(sim, view.fn);
      content = fn ? (
        <EditEnvView
          fn={fn}
          onBack={() => go({ name: "fn-list" })}
          onCancel={() => go({ name: "fn", fn: fn.name, tab: "configuration", config: "environment" })}
          onSave={(vars) =>
            run(setEnvironment(sim, fn.name, vars, nowIso()), `Successfully updated the function ${fn.name}.`, {
              name: "fn",
              fn: fn.name,
              tab: "configuration",
              config: "environment",
            })
          }
        />
      ) : (
        notFound("Function", { name: "fn-list" })
      );
      break;
    }
    case "api-list":
      content = (
        <ApisView
          sim={sim}
          onCreate={() => go({ name: "api-choose" })}
          onOpen={(api) => toResources(api.id, api.resources[0].id, null)}
          onDelete={(api) => setDialog({ kind: "delete-api", api })}
        />
      );
      break;
    case "api-choose":
      content = <ChooseApiView onBack={() => go({ name: "api-list" })} onBuildRest={() => go({ name: "api-create" })} />;
      break;
    case "api-create":
      content = (
        <CreateApiView
          onBack={() => go({ name: "api-list" })}
          onCancel={() => go({ name: "api-choose" })}
          onCreate={(input) => {
            const result = createRestApi(sim, input, nowIso());
            if (!result.ok) return result.error;
            const api = result.state.apis[result.state.apis.length - 1];
            setSim(result.state);
            toResources(api.id, api.resources[0].id, null, "method-request", {
              kind: "success",
              message: `Successfully created REST API '${api.name} (${api.id})'.`,
            });
            return null;
          }}
        />
      );
      break;
    case "api-resources": {
      const resource = currentApi && findResource(currentApi, view.resourceId);
      content =
        currentApi && resource ? (
          <ResourcesView
            sim={sim}
            api={currentApi}
            resource={resource}
            method={view.method}
            tab={view.tab}
            onSelect={(resourceId, method) => toResources(currentApi.id, resourceId, method)}
            onTab={(tab) => state.setView({ ...view, tab })}
            onApis={() => go({ name: "api-list" })}
            onCreateResource={() => go({ name: "api-create-resource", api: currentApi.id, parentId: resource.id })}
            onCreateMethod={() => go({ name: "api-create-method", api: currentApi.id, resourceId: resource.id })}
            onEditIntegration={(method) => go({ name: "api-edit-integration", api: currentApi.id, resourceId: resource.id, method })}
            onDeleteResource={() => setDialog({ kind: "delete-resource", api: currentApi.id, resourceId: resource.id })}
            onDeleteMethod={(method) => setDialog({ kind: "delete-method", api: currentApi.id, resourceId: resource.id, method })}
            onDeploy={() => setDialog({ kind: "deploy", api: currentApi.id })}
            onTest={(method, request) => run(testMethod(sim, currentApi.id, resource.id, method, request, nowIso()))}
          />
        ) : (
          notFound("API", { name: "api-list" })
        );
      break;
    }
    case "api-create-resource":
      content = currentApi ? (
        <CreateResourceView
          api={currentApi}
          parentId={view.parentId}
          onApis={() => go({ name: "api-list" })}
          onCancel={() => toResources(currentApi.id, view.parentId, null)}
          onCreate={(input) => {
            const result = createResource(sim, currentApi.id, input);
            if (!result.ok) return result.error;
            const created = findApi(result.state, currentApi.id)!.resources.at(-1)!;
            setSim(result.state);
            toResources(currentApi.id, created.id, null, "method-request", { kind: "success", message: `Successfully created resource '${created.path}'.` });
            return null;
          }}
        />
      ) : (
        notFound("API", { name: "api-list" })
      );
      break;
    case "api-create-method": {
      const resource = currentApi && findResource(currentApi, view.resourceId);
      content =
        currentApi && resource ? (
          <MethodFormView
            sim={sim}
            api={currentApi}
            resource={resource}
            onApis={() => go({ name: "api-list" })}
            onCancel={() => toResources(currentApi.id, resource.id, null)}
            onSubmit={(httpMethod, integration) => {
              const result = putMethod(sim, currentApi.id, resource.id, { httpMethod, integration });
              if (!result.ok) return result.error;
              setSim(result.state);
              toResources(currentApi.id, resource.id, httpMethod, "method-request", {
                kind: "success",
                message: `Successfully created method '${httpMethod}' in '${resource.path}'.`,
              });
              return null;
            }}
          />
        ) : (
          notFound("Resource", { name: "api-list" })
        );
      break;
    }
    case "api-edit-integration": {
      const resource = currentApi && findResource(currentApi, view.resourceId);
      const method = resource?.methods.find((entry) => entry.httpMethod === view.method);
      content =
        currentApi && resource && method ? (
          <MethodFormView
            sim={sim}
            api={currentApi}
            resource={resource}
            existing={method}
            onApis={() => go({ name: "api-list" })}
            onCancel={() => toResources(currentApi.id, resource.id, method.httpMethod, "integration-request")}
            onSubmit={(_, integration) => {
              const result = updateIntegration(sim, currentApi.id, resource.id, method.httpMethod, integration);
              if (!result.ok) return result.error;
              setSim(result.state);
              toResources(currentApi.id, resource.id, method.httpMethod, "integration-request", {
                kind: "success",
                message: "Successfully edited integration request.",
              });
              return null;
            }}
          />
        ) : (
          notFound("Method", { name: "api-list" })
        );
      break;
    }
    case "api-stages":
      content = currentApi ? (
        <StagesView
          api={currentApi}
          stage={view.stage}
          onStage={(stage) => go({ name: "api-stages", api: currentApi.id, stage })}
          onApis={() => go({ name: "api-list" })}
          onDeploy={() => setDialog({ kind: "deploy", api: currentApi.id })}
        />
      ) : (
        notFound("API", { name: "api-list" })
      );
      break;
  }

  const productLabel = section === "ddb" ? "DynamoDB" : section === "fn" ? "Lambda" : "API Gateway";
  const close = () => setDialog(null);

  return (
    <AwsConsoleFrame
      labId="serverless-api"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel={productLabel}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => serverlessApiAwsResources(sim)}
    >
      {content}

      {dialog?.kind === "delete-table" && (
        <ConfirmModal
          title={`Delete table: ${dialog.table}`}
          description={`Deleting ${dialog.table} permanently removes the table and all its items. You can't undo this.`}
          phrase="confirm"
          confirmLabel="Delete"
          onClose={close}
          onConfirm={() => {
            run(deleteTable(sim, dialog.table), `The ${dialog.table} table was deleted.`, { name: "ddb-tables" });
            close();
          }}
        />
      )}
      {dialog?.kind === "delete-function" && (
        <ConfirmModal
          title={`Delete function ${dialog.fn}`}
          description="Deleting a function permanently removes its code and configuration. API Gateway methods that use it will stop working."
          phrase="confirm"
          confirmLabel="Delete"
          onClose={close}
          onConfirm={() => {
            run(deleteFunction(sim, dialog.fn), `Successfully deleted function ${dialog.fn}.`, { name: "fn-list" });
            close();
          }}
        />
      )}
      {dialog?.kind === "delete-api" && (
        <ConfirmModal
          title={`Delete ${findApi(sim, dialog.api)?.name ?? "API"}`}
          description="Deleting the API removes its resources, methods, deployments and stages. Clients that use its invoke URL will get errors."
          phrase="confirm"
          confirmLabel="Delete"
          onClose={close}
          onConfirm={() => {
            run(deleteRestApi(sim, dialog.api), "Successfully deleted the API.", { name: "api-list" });
            close();
          }}
        />
      )}
      {dialog?.kind === "delete-resource" && (
        <SimpleConfirm
          title="Delete resource"
          body={`Delete ${currentApi && findResource(currentApi, dialog.resourceId)?.path}? Its child resources and methods are deleted too.`}
          confirmLabel="Delete"
          onClose={close}
          onConfirm={() => {
            const parentId = currentApi && findResource(currentApi, dialog.resourceId)?.parentId;
            const error = run(deleteResource(sim, dialog.api, dialog.resourceId), "Successfully deleted the resource.", {
              name: "api-resources",
              api: dialog.api,
              resourceId: parentId ?? "",
              method: null,
              tab: "method-request",
            });
            if (error) setFlash({ kind: "error", message: error });
            close();
          }}
        />
      )}
      {dialog?.kind === "delete-method" && (
        <SimpleConfirm
          title="Delete method"
          body={`Delete the ${dialog.method} method? Clients get an error for this method after you deploy the API again.`}
          confirmLabel="Delete"
          onClose={close}
          onConfirm={() => {
            run(deleteMethod(sim, dialog.api, dialog.resourceId, dialog.method), `Successfully deleted method '${dialog.method}'.`, {
              name: "api-resources",
              api: dialog.api,
              resourceId: dialog.resourceId,
              method: null,
              tab: "method-request",
            });
            close();
          }}
        />
      )}
      {dialog?.kind === "deploy" && findApi(sim, dialog.api) && (
        <DeployModal
          api={findApi(sim, dialog.api)!}
          onClose={close}
          onDeploy={(input) => {
            const api = findApi(sim, dialog.api)!;
            const stageName = input.stage === NEW_STAGE ? input.stageName.trim() : input.stage;
            const error = run(
              deployApi(sim, api.id, input, nowIso()),
              `Successfully created deployment for ${api.name}. This deployment is active for ${stageName}.`,
              { name: "api-stages", api: api.id, stage: stageName },
            );
            if (!error) close();
            return error;
          }}
        />
      )}
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* DynamoDB                                                               */
/* ---------------------------------------------------------------------- */

function TablesView({
  sim,
  onCreate,
  onOpen,
  onDelete,
}: {
  sim: ServerlessState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onDelete: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const rows = sim.tables.filter((table) => table.name.toLowerCase().includes(query.trim().toLowerCase()));
  const selectedTable = selected ? findTable(sim, selected) : undefined;
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "DynamoDB" }, { label: "Tables" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="name"
        selectionType="single"
        selectedItems={selectedTable ? [selectedTable] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems[0]?.name ?? null)}
        ariaLabels={{ selectionGroupLabel: "Table selection", itemSelectionLabel: (_, table) => `Select ${table.name}`, tableLabel: "Tables" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.tables.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={() => setQuery((value) => value)} />
                <Button disabled={!selectedTable} onClick={() => selectedTable && onDelete(selectedTable.name)}>
                  Delete
                </Button>
                <Button variant="primary" onClick={onCreate}>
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
            filteringPlaceholder="Find tables by table name"
            filteringAriaLabel="Find tables by table name"
          />
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (table) => (
              <Button variant="inline-link" onClick={() => onOpen(table.name)}>
                {table.name}
              </Button>
            ),
          },
          { id: "status", header: "Status", cell: () => <Status tone="ok">Active</Status> },
          { id: "pk", header: "Partition key", cell: (table) => `${table.partitionKey.name} (${table.partitionKey.type})` },
          { id: "sk", header: "Sort key", cell: (table) => (table.sortKey ? `${table.sortKey.name} (${table.sortKey.type})` : "-") },
          { id: "indexes", header: "Indexes", cell: () => "0" },
          { id: "capacity", header: "Read capacity mode", cell: (table) => (table.capacityMode === "on-demand" ? "On-demand" : `Provisioned (${table.readCapacity})`) },
          { id: "items", header: "Item count", cell: (table) => String(table.items.length) },
        ]}
        empty={
          sim.tables.length === 0 ? (
            <EmptyState title="No tables" body="You don't have any tables in this Region." action={<Button onClick={onCreate}>Create table</Button>} />
          ) : (
            <EmptyState title="No matches" body={`No tables match "${query}".`} />
          )
        }
      />
    </ContentLayout>
  );
}

const KEY_TYPE_OPTIONS = (["S", "N", "B"] as KeyType[]).map((value) => ({ value, label: KEY_TYPE_LABELS[value] }));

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

function CreateTableView({ sim, onCancel, onCreate }: { sim: ServerlessState; onCancel: () => void; onCreate: (input: CreateTableInput) => string | null }) {
  const [input, setInput] = useState<CreateTableInput>({
    name: "",
    partitionKey: { name: "", type: "S" },
    sortKey: { name: "", type: "S" },
    capacityMode: "on-demand",
    readCapacity: 5,
    writeCapacity: 5,
  });
  const [settings, setSettings] = useState<"default" | "customize">("default");
  const [read, setRead] = useState("5");
  const [write, setWrite] = useState("5");
  const [showErrors, setShowErrors] = useState(false);
  const update = (patch: Partial<CreateTableInput>) => setInput((current) => ({ ...current, ...patch }));
  const full: CreateTableInput = {
    ...input,
    capacityMode: settings === "default" ? "on-demand" : input.capacityMode,
    readCapacity: Number(read),
    writeCapacity: Number(write),
  };
  const errors = validateCreateTable(sim, full);
  const shown = (key: string) => (showErrors ? errors[key] ?? null : null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    onCreate(full);
  }

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "DynamoDB", onClick: onCancel }, { label: "Tables", onClick: onCancel }, { label: "Create table" }]} />}
      header={<Header variant="h1">Create table</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form actions={<FormButtons onCancel={onCancel} submitLabel="Create table" />}>
          <SpaceBetween size="l">
            <Container
              header={
                <Header variant="h2" description="DynamoDB is a schemaless database that requires only a table name and a primary key when you create the table.">
                  Table details
                </Header>
              }
            >
              <SpaceBetween size="l">
                <FormField
                  label="Table name"
                  description="This will be used to identify your table. Between 3 and 255 characters, containing only letters, numbers, underscores (_), hyphens (-), and periods (.)."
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
                  value={settings}
                  onChange={({ detail }) => setSettings(detail.value as "default" | "customize")}
                  items={[
                    {
                      value: "default",
                      label: "Default settings",
                      description: "The fastest way to create your table. You can modify most of these settings after your table has been created.",
                    },
                    { value: "customize", label: "Customize settings", description: "Use these advanced features to make DynamoDB work better for your needs." },
                  ]}
                />
                {settings === "default" && (
                  <Details
                    columns={3}
                    items={[
                      { label: "Table class", value: "DynamoDB Standard" },
                      { label: "Capacity mode", value: "On-demand" },
                      { label: "Encryption key management", value: "Owned by Amazon DynamoDB" },
                    ]}
                  />
                )}
              </SpaceBetween>
            </Container>

            {settings === "customize" && (
              <Container header={<Header variant="h2">Read/write capacity settings</Header>}>
                <SpaceBetween size="l">
                  <Tiles
                    ariaLabel="Capacity mode"
                    value={input.capacityMode}
                    onChange={({ detail }) => update({ capacityMode: detail.value as CreateTableInput["capacityMode"] })}
                    items={[
                      { value: "on-demand", label: "On-demand", description: "Simplify billing by paying for the actual reads and writes your application performs." },
                      { value: "provisioned", label: "Provisioned", description: "Manage and optimize your costs by allocating read/write capacity in advance." },
                    ]}
                  />
                  {input.capacityMode === "provisioned" && (
                    <Grid gridDefinition={[{ colspan: { default: 12, s: 6 } }, { colspan: { default: 12, s: 6 } }]}>
                      <FormField label="Read capacity units" errorText={shown("readCapacity")}>
                        <Input type="number" value={read} onChange={({ detail }) => setRead(detail.value)} />
                      </FormField>
                      <FormField label="Write capacity units" errorText={shown("writeCapacity")}>
                        <Input type="number" value={write} onChange={({ detail }) => setWrite(detail.value)} />
                      </FormField>
                    </Grid>
                  )}
                </SpaceBetween>
              </Container>
            )}
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function TableDetailView({ table, onBack, onExplore }: { table: DynamoTable; onBack: () => void; onExplore: () => void }) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "DynamoDB", onClick: onBack }, { label: "Tables", onClick: onBack }, { label: table.name }]} />}
      header={
        <Header variant="h1" actions={<Button onClick={onExplore}>Explore table items</Button>}>
          {table.name}
        </Header>
      }
    >
      <Tabs
        ariaLabel="Table details"
        tabs={[
          {
            id: "overview",
            label: "Overview",
            content: (
              <Container header={<Header variant="h2">General information</Header>}>
                <Details
                  items={[
                    { label: "Partition key", value: `${table.partitionKey.name} (${KEY_TYPE_LABELS[table.partitionKey.type]})` },
                    { label: "Sort key", value: table.sortKey ? `${table.sortKey.name} (${KEY_TYPE_LABELS[table.sortKey.type]})` : "-" },
                    { label: "Capacity mode", value: table.capacityMode === "on-demand" ? "On-demand" : "Provisioned" },
                    { label: "Table status", value: <Status tone="ok">Active</Status> },
                    { label: "Item count", value: String(table.items.length) },
                    { label: "Amazon Resource Name (ARN)", value: tableArn(table.name) },
                  ]}
                />
              </Container>
            ),
          },
          { id: "indexes", label: "Indexes", disabled: true, disabledReason: NOT_IN_LAB },
          { id: "monitor", label: "Monitor", disabled: true, disabledReason: NOT_IN_LAB },
          { id: "backups", label: "Backups", disabled: true, disabledReason: NOT_IN_LAB },
          { id: "permissions", label: "Permissions", disabled: true, disabledReason: NOT_IN_LAB },
        ]}
      />
    </ContentLayout>
  );
}

function ExploreView({ sim, tableName, onTable, onBack }: { sim: ServerlessState; tableName: string | null; onTable: (name: string) => void; onBack: () => void }) {
  const table = tableName ? findTable(sim, tableName) : undefined;
  const options = sim.tables.map((entry) => ({ value: entry.name, label: entry.name }));
  const columns = table ? [table.partitionKey.name, ...[...new Set(table.items.flatMap((item) => Object.keys(item)))].filter((key) => key !== table.partitionKey.name)] : [];
  const cell = (value: unknown) => (value === undefined ? "" : typeof value === "string" ? value : JSON.stringify(value));
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "DynamoDB", onClick: onBack }, { label: "Explore items" }]} />} header={<Header variant="h1">Explore items</Header>}>
      {sim.tables.length === 0 ? (
        <Container>
          <EmptyState title="No tables" body="Create a table first, then explore its items here." />
        </Container>
      ) : (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Scan or query items</Header>}>
            <SpaceBetween size="m">
              <SegmentedControl
                label="Scan or query"
                selectedId="scan"
                options={[
                  { id: "scan", text: "Scan" },
                  { id: "query", text: "Query", disabled: true },
                ]}
              />
              <FormField label="Select a table or index">
                <Select selectedOption={options.find((option) => option.value === tableName) ?? null} onChange={({ detail }) => onTable(detail.selectedOption.value ?? "")} options={options} />
              </FormField>
            </SpaceBetween>
          </Container>
          {table && (
            <Table
              variant="container"
              items={table.items}
              trackBy={(item: Item) => String(item[table.partitionKey.name])}
              ariaLabels={{ tableLabel: "Items returned" }}
              header={
                <Header variant="h2" counter={`(${table.items.length})`} description="Every item in the table, read with a Scan.">
                  {`Table: ${table.name} - Items returned`}
                </Header>
              }
              columnDefinitions={columns.map((column, index) => ({
                id: column,
                header: index === 0 ? `${column} (${KEY_TYPE_LABELS[table.partitionKey.type]})` : column,
                isRowHeader: index === 0,
                cell: (item: Item) => cell(item[column]),
              }))}
              empty={<EmptyState title="The query did not return any results" body="Create a product with POST /products in API Gateway, then come back here." />}
            />
          )}
        </SpaceBetween>
      )}
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Lambda                                                                 */
/* ---------------------------------------------------------------------- */

function FunctionsView({
  sim,
  onCreate,
  onOpen,
  onDelete,
}: {
  sim: ServerlessState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onDelete: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const rows = sim.functions.filter((fn) => fn.name.toLowerCase().includes(query.trim().toLowerCase()));
  const selectedFn = selected ? findFunction(sim, selected) : undefined;
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Lambda" }, { label: "Functions" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="name"
        selectionType="single"
        selectedItems={selectedFn ? [selectedFn] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems[0]?.name ?? null)}
        ariaLabels={{ selectionGroupLabel: "Function selection", itemSelectionLabel: (_, fn) => `Select ${fn.name}`, tableLabel: "Functions" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.functions.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={() => setQuery((value) => value)} />
                <ButtonDropdown
                  items={[{ id: "delete", text: "Delete", disabled: !selectedFn }]}
                  onItemClick={({ detail }) => detail.id === "delete" && selectedFn && onDelete(selectedFn.name)}
                >
                  Actions
                </ButtonDropdown>
                <Button variant="primary" onClick={onCreate}>
                  Create function
                </Button>
              </SpaceBetween>
            }
          >
            Functions
          </Header>
        }
        filter={
          <TextFilter
            filteringText={query}
            onChange={({ detail }) => setQuery(detail.filteringText)}
            filteringPlaceholder="Filter by attributes or search by keyword"
            filteringAriaLabel="Filter functions"
          />
        }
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
          { id: "description", header: "Description", cell: (fn) => fn.description || "-" },
          { id: "package", header: "Package type", cell: () => "Zip" },
          { id: "runtime", header: "Runtime", cell: (fn) => runtimeLabel(fn.runtime) },
          { id: "modified", header: "Last modified", cell: (fn) => formatDate(fn.lastModified) },
        ]}
        empty={
          sim.functions.length === 0 ? (
            <EmptyState title="No functions" body="There is no data to display." action={<Button onClick={onCreate}>Create function</Button>} />
          ) : (
            <EmptyState title="No matches" body={`No functions match "${query}".`} />
          )
        }
      />
    </ContentLayout>
  );
}

const ROLE_HELP = "Choose a role that defines the permissions of your function.";

function CreateFunctionView({
  sim,
  onCancel,
  onCreate,
}: {
  sim: ServerlessState;
  onCancel: () => void;
  onCreate: (input: { name: string; runtime: Runtime; architecture: Architecture; role: { mode: "new" } | { mode: "existing"; roleName: string } }) => string | null;
}) {
  const [name, setName] = useState("");
  const [runtime, setRuntime] = useState<Runtime>("nodejs22.x");
  const [architecture, setArchitecture] = useState<Architecture>("x86_64");
  const [roleMode, setRoleMode] = useState<"new" | "existing">("new");
  const [roleName, setRoleName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const runtimeOptions = RUNTIMES.map((option) => ({ value: option.value, label: option.label }));
  const roleOptions = sim.roles.map((role) => ({ value: role.name, label: role.name, description: role.description }));
  const roleError = error === "Choose an existing role." ? error : null;
  const nameError = error && !roleError ? error : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ name, runtime, architecture, role: roleMode === "new" ? { mode: "new" } : { mode: "existing", roleName } }));
  }

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Lambda", onClick: onCancel }, { label: "Functions", onClick: onCancel }, { label: "Create function" }]} />}
      header={
        <Header variant="h1" info={info}>
          Create function
        </Header>
      }
    >
      <form onSubmit={submit} noValidate>
        <Form actions={<FormButtons onCancel={onCancel} submitLabel="Create function" />}>
          <SpaceBetween size="l">
            <Tiles
              ariaLabel="Create function options"
              value="scratch"
              columns={3}
              items={[
                { value: "scratch", label: "Author from scratch", description: "Start with a simple Hello World example." },
                { value: "blueprint", label: "Use a blueprint", description: "Build a Lambda application from sample code and configuration presets.", disabled: true },
                { value: "container", label: "Container image", description: "Select a container image to deploy for your function.", disabled: true },
              ]}
            />
            <Container header={<Header variant="h2">Basic information</Header>}>
              <SpaceBetween size="l">
                <FormField
                  label="Function name"
                  description="Enter a name that describes the purpose of your function."
                  constraintText="Function name must be 1 to 64 characters, must be unique to the Region, and can't include spaces. Valid characters are a-z, A-Z, 0-9, hyphens (-), and underscores (_)."
                  errorText={nameError}
                >
                  <Input
                    value={name}
                    onChange={({ detail }) => {
                      setName(detail.value);
                      setError(null);
                    }}
                    placeholder="myFunctionName"
                    autoComplete={false}
                    spellcheck={false}
                    invalid={Boolean(nameError)}
                  />
                </FormField>
                <FormField label="Runtime" info={info} description="Choose the language to use to write your function.">
                  <Select selectedOption={runtimeOptions.find((option) => option.value === runtime) ?? null} onChange={({ detail }) => setRuntime(detail.selectedOption.value as Runtime)} options={runtimeOptions} />
                </FormField>
                <FormField label="Architecture" info={info} description="Choose the instruction set architecture you want for your function code.">
                  <RadioGroup
                    value={architecture}
                    onChange={({ detail }) => setArchitecture(detail.value as Architecture)}
                    items={[
                      { value: "x86_64", label: "x86_64" },
                      { value: "arm64", label: "arm64" },
                    ]}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container
              header={
                <Header variant="h2" info={info} description="By default, Lambda will create an execution role with permissions to upload logs to Amazon CloudWatch Logs.">
                  Permissions
                </Header>
              }
            >
              <ExpandableSection headerText="Change default execution role">
                <SpaceBetween size="l">
                  <FormField label="Execution role" description={ROLE_HELP}>
                    <RadioGroup
                      value={roleMode}
                      onChange={({ detail }) => {
                        setRoleMode(detail.value as "new" | "existing");
                        setError(null);
                      }}
                      items={[
                        { value: "new", label: "Create a new role with basic Lambda permissions" },
                        { value: "existing", label: "Use an existing role" },
                        { value: "template", label: "Create a new role from AWS policy templates", disabled: true },
                      ]}
                    />
                  </FormField>
                  {roleMode === "new" ? (
                    <Alert type="info">
                      Lambda will create an execution role named {name.trim() || "myFunctionName"}-role-xxxxxxxx, with permission to upload logs to Amazon CloudWatch Logs.
                    </Alert>
                  ) : (
                    <FormField
                      label="Existing role"
                      description="Choose an existing role that you've created to be used with this Lambda function. The role must have permission to upload logs to Amazon CloudWatch Logs."
                      errorText={roleError}
                    >
                      <Select
                        selectedOption={roleOptions.find((option) => option.value === roleName) ?? null}
                        onChange={({ detail }) => {
                          setRoleName(detail.selectedOption.value ?? "");
                          setError(null);
                        }}
                        options={roleOptions}
                        placeholder="Choose an existing role"
                        invalid={Boolean(roleError)}
                      />
                    </FormField>
                  )}
                </SpaceBetween>
              </ExpandableSection>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function FunctionView({
  sim,
  fn,
  tab,
  config,
  onTab,
  onConfig,
  onBack,
  onEditSettings,
  onEditEnv,
  onDelete,
}: {
  sim: ServerlessState;
  fn: LambdaFunction;
  tab: FnTab;
  config: ConfigTab;
  onTab: (tab: FnTab) => void;
  onConfig: (tab: ConfigTab) => void;
  onBack: () => void;
  onEditSettings: () => void;
  onEditEnv: () => void;
  onDelete: () => void;
}) {
  const triggers = functionTriggers(sim, fn.name);
  const role = findRole(sim, fn.roleName);
  const permissionRows = role ? rolePermissionRows(role) : [];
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
                  { id: "delete", text: "Delete function" },
                ]}
                onItemClick={({ detail }) => detail.id === "delete" && onDelete()}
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
          <SpaceBetween size="m">
            <Details
              items={[
                { label: "Description", value: fn.description || "-" },
                { label: "Last modified", value: formatDate(fn.lastModified) },
                { label: "Function ARN", value: functionArn(fn.name) },
                {
                  label: "Triggers",
                  value: triggers.length > 0 ? `API Gateway (${triggers.length})` : "None. Add an API Gateway method that uses this function.",
                },
                { label: "Function URL", value: "-" },
              ]}
            />
          </SpaceBetween>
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
                <SpaceBetween size="l">
                  <Container
                    header={
                      <Header
                        variant="h2"
                        description="The products handler is provided for this lab, so the editor is read-only."
                        actions={
                          <Button disabled disabledReason="The handler is provided for this lab.">
                            Deploy
                          </Button>
                        }
                      >
                        Code source
                      </Header>
                    }
                  >
                    <SpaceBetween size="s">
                      {!fn.runtime.startsWith("nodejs") && (
                        <Alert type="warning" header="This code needs a Node.js runtime">
                          The handler is JavaScript (index.mjs). With {runtimeLabel(fn.runtime)}, Lambda can&apos;t load it. Delete this function and create it again with Node.js 22.x.
                        </Alert>
                      )}
                      <FormField label="index.mjs" stretch>
                        <Textarea value={HANDLER_CODE} readOnly rows={24} spellcheck={false} onChange={() => undefined} />
                      </FormField>
                    </SpaceBetween>
                  </Container>
                  <Container header={<Header variant="h2">Runtime settings</Header>}>
                    <Details
                      items={[
                        { label: "Runtime", value: runtimeLabel(fn.runtime) },
                        { label: "Handler", value: "index.handler" },
                        { label: "Architecture", value: fn.architecture },
                      ]}
                    />
                  </Container>
                </SpaceBetween>
              ),
            },
            { id: "test", label: "Test", disabled: true, disabledReason: "Test this function through its API Gateway methods in this lab." },
            { id: "monitor", label: "Monitor", disabled: true, disabledReason: NOT_IN_LAB },
            {
              id: "configuration",
              label: "Configuration",
              content: (
                <Tabs
                  ariaLabel="Configuration"
                  activeTabId={config}
                  onChange={({ detail }) => onConfig(detail.activeTabId as ConfigTab)}
                  tabs={[
                    {
                      id: "general",
                      label: "General configuration",
                      content: (
                        <Container header={<Header variant="h2" actions={<Button onClick={onEditSettings}>Edit</Button>}>General configuration</Header>}>
                          <Details
                            items={[
                              { label: "Description", value: fn.description || "-" },
                              { label: "Memory", value: `${fn.memoryMb} MB` },
                              { label: "Ephemeral storage", value: "512 MB" },
                              { label: "Timeout", value: `0 min ${fn.timeoutSeconds} sec` },
                              { label: "SnapStart", value: "None" },
                            ]}
                          />
                        </Container>
                      ),
                    },
                    {
                      id: "triggers",
                      label: "Triggers",
                      content: (
                        <Table
                          variant="container"
                          items={triggers}
                          trackBy={(trigger) => `${trigger.api.id} ${trigger.method} ${trigger.path}`}
                          ariaLabels={{ tableLabel: "Triggers" }}
                          header={
                            <Header variant="h2" counter={`(${triggers.length})`} description="API Gateway adds a trigger when a method's integration uses this function.">
                              Triggers
                            </Header>
                          }
                          columnDefinitions={[
                            { id: "trigger", header: "Trigger", isRowHeader: true, cell: (trigger) => `API Gateway: ${trigger.api.name}` },
                            { id: "method", header: "Method", cell: (trigger) => `${trigger.method} ${trigger.path}` },
                            { id: "arn", header: "API ID", cell: (trigger) => trigger.api.id },
                          ]}
                          empty={<EmptyState title="No triggers" body="Create an API Gateway method that uses this function." />}
                        />
                      ),
                    },
                    {
                      id: "permissions",
                      label: "Permissions",
                      content: (
                        <SpaceBetween size="l">
                          <Container header={<Header variant="h2" actions={<Button onClick={onEditSettings}>Edit</Button>}>Execution role</Header>}>
                            <Details
                              columns={2}
                              items={[
                                { label: "Role name", value: fn.roleName },
                                { label: "Role ARN", value: roleArn(fn.roleName) },
                              ]}
                            />
                          </Container>
                          <Table
                            variant="container"
                            items={permissionRows}
                            trackBy={(row) => `${row.policy} ${row.action} ${row.resource}`}
                            ariaLabels={{ tableLabel: "Resource summary" }}
                            header={
                              <Header variant="h2" counter={`(${permissionRows.length})`} description="What the execution role lets this function do, by action.">
                                Resource summary
                              </Header>
                            }
                            columnDefinitions={[
                              { id: "service", header: "Service", cell: (row) => row.service },
                              { id: "action", header: "Action", isRowHeader: true, cell: (row) => row.action },
                              { id: "resource", header: "Resource", cell: (row) => row.resource },
                              { id: "policy", header: "Policy", cell: (row) => row.policy },
                            ]}
                          />
                        </SpaceBetween>
                      ),
                    },
                    {
                      id: "environment",
                      label: "Environment variables",
                      content: (
                        <Table
                          variant="container"
                          items={fn.env}
                          trackBy="key"
                          ariaLabels={{ tableLabel: "Environment variables" }}
                          header={
                            <Header
                              variant="h2"
                              counter={`(${fn.env.length})`}
                              description="Key-value pairs your function code can read, like process.env.TABLE_NAME."
                              actions={<Button onClick={onEditEnv}>Edit</Button>}
                            >
                              Environment variables
                            </Header>
                          }
                          columnDefinitions={[
                            { id: "key", header: "Key", isRowHeader: true, cell: (entry) => entry.key },
                            { id: "value", header: "Value", cell: (entry) => entry.value },
                          ]}
                          empty={<EmptyState title="No environment variables" body="No environment variables associated with this function." action={<Button onClick={onEditEnv}>Edit</Button>} />}
                        />
                      ),
                    },
                  ]}
                />
              ),
            },
            { id: "aliases", label: "Aliases", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "versions", label: "Versions", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function EditSettingsView({
  sim,
  fn,
  onBack,
  onCancel,
  onSave,
}: {
  sim: ServerlessState;
  fn: LambdaFunction;
  onBack: () => void;
  onCancel: () => void;
  onSave: (input: { description: string; memoryMb: number; timeoutSeconds: number; roleName: string }) => string | null;
}) {
  const [description, setDescription] = useState(fn.description);
  const [memory, setMemory] = useState(String(fn.memoryMb));
  const [minutes, setMinutes] = useState(String(Math.floor(fn.timeoutSeconds / 60)));
  const [seconds, setSeconds] = useState(String(fn.timeoutSeconds % 60));
  const [roleName, setRoleName] = useState(fn.roleName);
  const [error, setError] = useState<string | null>(null);
  const roleOptions = sim.roles.map((role) => ({ value: role.name, label: role.name, description: role.description }));

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSave({ description, memoryMb: Number(memory), timeoutSeconds: Number(minutes) * 60 + Number(seconds), roleName }));
  }

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Lambda", onClick: onBack }, { label: "Functions", onClick: onBack }, { label: fn.name, onClick: onCancel }, { label: "Edit basic settings" }]} />}
      header={<Header variant="h1">Edit basic settings</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Save" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Basic settings</Header>}>
              <SpaceBetween size="l">
                <FormField label="Description - optional">
                  <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
                </FormField>
                <FormField label="Memory" description="Your function is allocated CPU proportional to the memory configured." constraintText="Set memory to between 128 MB and 10240 MB.">
                  <Input type="number" value={memory} onChange={({ detail }) => setMemory(detail.value)} />
                </FormField>
                <FormField label="Timeout">
                  <Grid gridDefinition={[{ colspan: 6 }, { colspan: 6 }]}>
                    <Input type="number" ariaLabel="Timeout minutes" value={minutes} onChange={({ detail }) => setMinutes(detail.value)} />
                    <Input type="number" ariaLabel="Timeout seconds" value={seconds} onChange={({ detail }) => setSeconds(detail.value)} />
                  </Grid>
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" description={ROLE_HELP}>Execution role</Header>}>
              <SpaceBetween size="l">
                <RadioGroup
                  value="existing"
                  items={[
                    { value: "existing", label: "Use an existing role" },
                    { value: "template", label: "Create a new role from AWS policy templates", disabled: true },
                  ]}
                />
                <FormField label="Existing role" description="Choose an existing role to be used with this Lambda function. It decides what the function can access.">
                  <Select selectedOption={roleOptions.find((option) => option.value === roleName) ?? null} onChange={({ detail }) => setRoleName(detail.selectedOption.value ?? "")} options={roleOptions} />
                </FormField>
                <Box color="text-body-secondary">
                  {roleName === LAB_ROLE
                    ? "This role allows only the item actions the function needs, on the Products table."
                    : `View the ${roleName} role on the Permissions tab after you save.`}
                </Box>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function EditEnvView({ fn, onBack, onCancel, onSave }: { fn: LambdaFunction; onBack: () => void; onCancel: () => void; onSave: (vars: EnvVar[]) => string | null }) {
  const [items, setItems] = useState<EnvVar[]>(fn.env);
  const [error, setError] = useState<string | null>(null);
  const update = (index: number, patch: Partial<EnvVar>) => setItems((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSave(items));
  }

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Lambda", onClick: onBack }, { label: "Functions", onClick: onBack }, { label: fn.name, onClick: onCancel }, { label: "Edit environment variables" }]} />}
      header={<Header variant="h1">Edit environment variables</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Save" />}>
          <Container
            header={
              <Header variant="h2" description="You can define environment variables as key-value pairs that are accessible from your function code. These are useful to store configuration settings without the need to change function code.">
                Environment variables
              </Header>
            }
          >
            <AttributeEditor
              items={items}
              addButtonText="Add environment variable"
              removeButtonText="Remove"
              onAddButtonClick={() => setItems((current) => [...current, { key: "", value: "" }])}
              onRemoveButtonClick={({ detail }) => setItems((current) => current.filter((_, index) => index !== detail.itemIndex))}
              empty="No environment variables associated with this function."
              definition={[
                {
                  label: "Key",
                  control: (item: EnvVar, index: number) => <Input ariaLabel={`Key ${index + 1}`} value={item.key} onChange={({ detail }) => update(index, { key: detail.value })} autoComplete={false} spellcheck={false} />,
                },
                {
                  label: "Value",
                  control: (item: EnvVar, index: number) => <Input ariaLabel={`Value ${index + 1}`} value={item.value} onChange={({ detail }) => update(index, { value: detail.value })} autoComplete={false} spellcheck={false} />,
                },
              ]}
            />
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* API Gateway                                                            */
/* ---------------------------------------------------------------------- */

function apiCrumbs(api: RestApi, onApis: () => void, ...rest: Array<{ label: string; onClick?: () => void }>) {
  return <Crumbs items={[{ label: "API Gateway", onClick: onApis }, { label: "APIs", onClick: onApis }, { label: `${api.name} (${api.id})` }, ...rest]} />;
}

function ApisView({ sim, onCreate, onOpen, onDelete }: { sim: ServerlessState; onCreate: () => void; onOpen: (api: RestApi) => void; onDelete: (apiId: string) => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const rows = sim.apis.filter((api) => api.name.toLowerCase().includes(query.trim().toLowerCase()));
  const selectedApi = selected ? findApi(sim, selected) : undefined;
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "API Gateway" }, { label: "APIs" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="id"
        selectionType="single"
        selectedItems={selectedApi ? [selectedApi] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems[0]?.id ?? null)}
        ariaLabels={{ selectionGroupLabel: "API selection", itemSelectionLabel: (_, api) => `Select ${api.name}`, tableLabel: "APIs" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.apis.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled={!selectedApi} onClick={() => selectedApi && onDelete(selectedApi.id)}>
                  Delete
                </Button>
                <Button variant="primary" onClick={onCreate}>
                  Create API
                </Button>
              </SpaceBetween>
            }
          >
            APIs
          </Header>
        }
        filter={<TextFilter filteringText={query} onChange={({ detail }) => setQuery(detail.filteringText)} filteringPlaceholder="Find APIs" filteringAriaLabel="Find APIs" />}
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (api) => (
              <Button variant="inline-link" onClick={() => onOpen(api)}>
                {api.name}
              </Button>
            ),
          },
          { id: "description", header: "Description", cell: (api) => api.description || "-" },
          { id: "id", header: "ID", cell: (api) => api.id },
          { id: "protocol", header: "Protocol", cell: () => "REST" },
          { id: "endpoint", header: "API endpoint type", cell: (api) => endpointLabel(api.endpointType) },
          { id: "created", header: "Created", cell: (api) => formatDate(api.createdAt) },
        ]}
        empty={
          sim.apis.length === 0 ? (
            <EmptyState title="No APIs" body="You don't have any APIs in this Region." action={<Button onClick={onCreate}>Create API</Button>} />
          ) : (
            <EmptyState title="No matches" body={`No APIs match "${query}".`} />
          )
        }
      />
    </ContentLayout>
  );
}

function ChooseApiView({ onBack, onBuildRest }: { onBack: () => void; onBuildRest: () => void }) {
  const types = [
    {
      id: "http",
      title: "HTTP API",
      description: "Build low-latency and cost-effective REST APIs with built-in features such as OIDC and OAuth2, and native CORS support.",
      works: "Works with the following: Lambda, HTTP backends",
    },
    {
      id: "websocket",
      title: "WebSocket API",
      description: "Build a WebSocket API using persistent connections for real-time use cases such as chat applications or dashboards.",
      works: "Works with the following: Lambda, HTTP, AWS Services",
    },
    {
      id: "rest",
      title: "REST API",
      description: "Develop a REST API where you gain complete control over the request and response along with API management capabilities.",
      works: "Works with the following: Lambda, HTTP, AWS Services",
    },
    {
      id: "rest-private",
      title: "REST API Private",
      description: "Create a REST API that is only accessible from within a VPC.",
      works: "Works with the following: Lambda, HTTP, AWS Services",
    },
  ];
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "API Gateway", onClick: onBack }, { label: "APIs", onClick: onBack }, { label: "Create API" }]} />}
      header={
        <Header variant="h1" description="Choose an API type">
          Create API
        </Header>
      }
    >
      <SpaceBetween size="l">
        {types.map((type) => (
          <Container
            key={type.id}
            header={
              <Header
                variant="h2"
                description={type.description}
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button disabled disabledReason={NOT_IN_LAB} ariaLabel={`Import ${type.title}`}>
                      Import
                    </Button>
                    {type.id === "rest" ? (
                      <Button variant="primary" ariaLabel={`Build ${type.title}`} onClick={onBuildRest}>
                        Build
                      </Button>
                    ) : (
                      <Button disabled disabledReason={NOT_IN_LAB} ariaLabel={`Build ${type.title}`}>
                        Build
                      </Button>
                    )}
                  </SpaceBetween>
                }
              >
                {type.title}
              </Header>
            }
          >
            <Box color="text-body-secondary">{type.works}</Box>
          </Container>
        ))}
      </SpaceBetween>
    </ContentLayout>
  );
}

function CreateApiView({ onBack, onCancel, onCreate }: { onBack: () => void; onCancel: () => void; onCreate: (input: { name: string; description: string; endpointType: EndpointType }) => string | null }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [endpointType, setEndpointType] = useState<EndpointType>("REGIONAL");
  const [error, setError] = useState<string | null>(null);
  const options = ENDPOINT_TYPES.map((option) => ({ value: option.value, label: option.label, description: option.description }));

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ name, description, endpointType }));
  }

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "API Gateway", onClick: onBack }, { label: "APIs", onClick: onBack }, { label: "Create API", onClick: onCancel }, { label: "Create REST API" }]} />}
      header={<Header variant="h1">Create REST API</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form actions={<FormButtons onCancel={onCancel} submitLabel="Create API" />}>
          <Container header={<Header variant="h2">API details</Header>}>
            <SpaceBetween size="l">
              <Tiles
                ariaLabel="API details"
                value="new"
                columns={4}
                items={[
                  { value: "new", label: "New API", description: "Create a new REST API." },
                  { value: "clone", label: "Clone existing API", description: "Create a copy of an API in this AWS account.", disabled: true },
                  { value: "import", label: "Import API", description: "Import an API from an OpenAPI definition.", disabled: true },
                  { value: "example", label: "Example API", description: "Learn about API Gateway with an example API.", disabled: true },
                ]}
              />
              <FormField label="API name" errorText={error}>
                <Input
                  value={name}
                  onChange={({ detail }) => {
                    setName(detail.value);
                    setError(null);
                  }}
                  placeholder="My REST API"
                  autoComplete={false}
                  spellcheck={false}
                  invalid={Boolean(error)}
                />
              </FormField>
              <FormField label="Description - optional">
                <Textarea value={description} onChange={({ detail }) => setDescription(detail.value)} rows={2} />
              </FormField>
              <FormField
                label="API endpoint type"
                info={info}
                description="Regional APIs are deployed in the current AWS Region. Edge-optimized APIs route requests to the nearest CloudFront Point of Presence. Private APIs are only accessible from VPCs."
              >
                <Select selectedOption={options.find((option) => option.value === endpointType) ?? null} onChange={({ detail }) => setEndpointType(detail.selectedOption.value as EndpointType)} options={options} />
              </FormField>
              <FormField label="IP address type" description="Clients can call the API with IPv4 addresses.">
                <RadioGroup
                  value="ipv4"
                  items={[
                    { value: "ipv4", label: "IPv4" },
                    { value: "dualstack", label: "Dualstack", disabled: true },
                  ]}
                />
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

const INDENT = ["n", "l", "xxl", "xxxl"] as const;

/** The resource tree with each resource's methods, like the left panel of the Resources page. */
function ResourceTree({
  api,
  resourceId,
  method,
  onSelect,
  onCreateResource,
}: {
  api: RestApi;
  resourceId: string;
  method: HttpMethod | null;
  onSelect: (resourceId: string, method: HttpMethod | null) => void;
  onCreateResource: () => void;
}) {
  const depth = (resource: ApiResource): number => (resource.parentId ? 1 + depth(findResource(api, resource.parentId)!) : 0);
  const ordered = [...api.resources].sort((a, b) => a.path.localeCompare(b.path));
  return (
    <Container header={<Header variant="h2" actions={<Button onClick={onCreateResource}>Create resource</Button>}>Resources</Header>}>
      <SpaceBetween size="xxs">
        {ordered.map((resource) => (
          <Box key={resource.id} padding={{ left: INDENT[Math.min(depth(resource), INDENT.length - 1)] }}>
            <SpaceBetween size="xxs">
              <Button variant="inline-link" ariaLabel={`Resource ${resource.path}`} onClick={() => onSelect(resource.id, null)}>
                {resource.id === resourceId && !method ? <strong>{resource.parentId ? `/${resource.pathPart}` : "/"}</strong> : resource.parentId ? `/${resource.pathPart}` : "/"}
              </Button>
              {resource.methods.map((entry) => (
                <Box key={entry.httpMethod} padding={{ left: "l" }}>
                  <Button variant="inline-link" ariaLabel={`${entry.httpMethod} ${resource.path}`} onClick={() => onSelect(resource.id, entry.httpMethod)}>
                    {resource.id === resourceId && method === entry.httpMethod ? <strong>{entry.httpMethod}</strong> : entry.httpMethod}
                  </Button>
                </Box>
              ))}
            </SpaceBetween>
          </Box>
        ))}
      </SpaceBetween>
    </Container>
  );
}

function integrationLabel(integration: Integration) {
  return integration.type === "MOCK" ? "Mock" : integration.proxy ? "Lambda proxy" : "Lambda";
}

function ResourcesView({
  sim,
  api,
  resource,
  method,
  tab,
  onSelect,
  onTab,
  onApis,
  onCreateResource,
  onCreateMethod,
  onEditIntegration,
  onDeleteResource,
  onDeleteMethod,
  onDeploy,
  onTest,
}: {
  sim: ServerlessState;
  api: RestApi;
  resource: ApiResource;
  method: HttpMethod | null;
  tab: MethodTab;
  onSelect: (resourceId: string, method: HttpMethod | null) => void;
  onTab: (tab: MethodTab) => void;
  onApis: () => void;
  onCreateResource: () => void;
  onCreateMethod: () => void;
  onEditIntegration: (method: HttpMethod) => void;
  onDeleteResource: () => void;
  onDeleteMethod: (method: HttpMethod) => void;
  onDeploy: () => void;
  onTest: (method: HttpMethod, request: { pathValue: string; query: string; headers: string; body: string }) => string | null;
}) {
  const selectedMethod = method ? resource.methods.find((entry) => entry.httpMethod === method) : undefined;
  return (
    <ContentLayout
      breadcrumbs={apiCrumbs(api, onApis, { label: "Resources" })}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <ButtonDropdown items={[{ id: "export", text: "Export API", disabled: true, disabledReason: NOT_IN_LAB }]}>API actions</ButtonDropdown>
              <Button variant="primary" onClick={onDeploy}>
                Deploy API
              </Button>
            </SpaceBetween>
          }
        >
          Resources
        </Header>
      }
    >
      <Grid gridDefinition={[{ colspan: { default: 12, m: 4 } }, { colspan: { default: 12, m: 8 } }]}>
        <ResourceTree api={api} resourceId={resource.id} method={method} onSelect={onSelect} onCreateResource={onCreateResource} />
        {selectedMethod ? (
          <MethodPanel
            key={`${resource.id} ${selectedMethod.httpMethod}`}
            sim={sim}
            api={api}
            resource={resource}
            method={selectedMethod}
            tab={tab}
            onTab={onTab}
            onEdit={() => onEditIntegration(selectedMethod.httpMethod)}
            onDelete={() => onDeleteMethod(selectedMethod.httpMethod)}
            onTest={(request) => onTest(selectedMethod.httpMethod, request)}
          />
        ) : (
          <ResourcePanel api={api} resource={resource} onSelect={onSelect} onCreateMethod={onCreateMethod} onDelete={onDeleteResource} />
        )}
      </Grid>
    </ContentLayout>
  );
}

function ResourcePanel({
  api,
  resource,
  onSelect,
  onCreateMethod,
  onDelete,
}: {
  api: RestApi;
  resource: ApiResource;
  onSelect: (resourceId: string, method: HttpMethod | null) => void;
  onCreateMethod: () => void;
  onDelete: () => void;
}) {
  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled={!resource.parentId} disabledReason="You can't delete the root resource." onClick={onDelete}>
                  Delete
                </Button>
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Enable CORS
                </Button>
              </SpaceBetween>
            }
          >
            Resource details
          </Header>
        }
      >
        <Details
          columns={2}
          items={[
            { label: "Path", value: resource.path },
            { label: "Resource ID", value: resource.id },
          ]}
        />
      </Container>
      <Table
        variant="container"
        items={resource.methods}
        trackBy="httpMethod"
        ariaLabels={{ tableLabel: "Methods" }}
        header={
          <Header
            variant="h2"
            counter={`(${resource.methods.length})`}
            actions={
              <Button variant="primary" onClick={onCreateMethod}>
                Create method
              </Button>
            }
          >
            Methods
          </Header>
        }
        columnDefinitions={[
          {
            id: "method",
            header: "Method type",
            isRowHeader: true,
            cell: (entry) => (
              <Button variant="inline-link" onClick={() => onSelect(resource.id, entry.httpMethod)}>
                {entry.httpMethod}
              </Button>
            ),
          },
          { id: "integration", header: "Integration type", cell: (entry) => integrationLabel(entry.integration) },
          { id: "function", header: "Lambda function", cell: (entry) => entry.integration.functionName ?? "-" },
          { id: "auth", header: "Authorization", cell: () => "None" },
          { id: "key", header: "API key", cell: () => "Not required" },
        ]}
        empty={<EmptyState title="No methods" body={`No methods defined for ${resource.path} in ${api.name}.`} action={<Button onClick={onCreateMethod}>Create method</Button>} />}
      />
    </SpaceBetween>
  );
}

function MethodPanel({
  sim,
  api,
  resource,
  method,
  tab,
  onTab,
  onEdit,
  onDelete,
  onTest,
}: {
  sim: ServerlessState;
  api: RestApi;
  resource: ApiResource;
  method: { httpMethod: HttpMethod; integration: Integration };
  tab: MethodTab;
  onTab: (tab: MethodTab) => void;
  onEdit: () => void;
  onDelete: () => void;
  onTest: (request: { pathValue: string; query: string; headers: string; body: string }) => string | null;
}) {
  const { integration } = method;
  const methodArn = `arn:aws:execute-api:${REGION}:${ACCOUNT_ID}:${api.id}/*/${method.httpMethod}${resource.path === "/" ? "/" : resource.path}`;
  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <Button onClick={onDelete} ariaLabel={`Delete method ${method.httpMethod}`}>
                Delete
              </Button>
            }
          >
            {`${resource.path} - ${method.httpMethod} - Method execution`}
          </Header>
        }
      >
        <Details
          columns={2}
          items={[
            { label: "ARN", value: methodArn },
            { label: "Resource ID", value: resource.id },
          ]}
        />
      </Container>
      <Tabs
        ariaLabel="Method execution"
        activeTabId={tab}
        onChange={({ detail }) => onTab(detail.activeTabId as MethodTab)}
        tabs={[
          {
            id: "method-request",
            label: "Method request",
            content: (
              <Container header={<Header variant="h2">Method request settings</Header>}>
                <Details
                  items={[
                    { label: "Authorization", value: "NONE" },
                    { label: "Request validator", value: "None" },
                    { label: "API key required", value: "False" },
                    { label: "Request paths", value: resource.path.includes("{") ? resource.path.match(/\{([^}]+)\}/)?.[1] ?? "-" : "-" },
                  ]}
                />
              </Container>
            ),
          },
          {
            id: "integration-request",
            label: "Integration request",
            content: (
              <Container header={<Header variant="h2" actions={<Button onClick={onEdit}>Edit</Button>}>Integration request settings</Header>}>
                <Details
                  items={[
                    { label: "Integration type", value: integration.type === "LAMBDA" ? "Lambda" : "Mock" },
                    ...(integration.type === "LAMBDA"
                      ? [
                          { label: "Lambda proxy integration", value: integration.proxy ? "True" : "False" },
                          { label: "Lambda function", value: functionArn(integration.functionName ?? "") },
                        ]
                      : []),
                    { label: "Timeout", value: "Default (29 seconds)" },
                  ]}
                />
              </Container>
            ),
          },
          {
            id: "integration-response",
            label: "Integration response",
            content: (
              <Container header={<Header variant="h2">Integration responses</Header>}>
                {integration.type === "LAMBDA" && integration.proxy ? (
                  <Alert type="info">Proxy integrations cannot be configured to transform responses. The function&apos;s statusCode, headers and body go straight to the client.</Alert>
                ) : (
                  <Details columns={2} items={[{ label: "Default - Response", value: "Method response status code 200, no mapping templates" }]} />
                )}
              </Container>
            ),
          },
          {
            id: "method-response",
            label: "Method response",
            content: (
              <Container header={<Header variant="h2">Method responses</Header>}>
                <Details columns={2} items={[{ label: "Response 200", value: integration.proxy ? "Defined by the function (proxy)" : "application/json: Empty" }]} />
              </Container>
            ),
          },
          { id: "test", label: "Test", content: <TestPanel sim={sim} api={api} resource={resource} method={method.httpMethod} onTest={onTest} /> },
        ]}
      />
    </SpaceBetween>
  );
}

function pretty(body: string): string {
  if (!body) return "";
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

function TestPanel({
  sim,
  api,
  resource,
  method,
  onTest,
}: {
  sim: ServerlessState;
  api: RestApi;
  resource: ApiResource;
  method: HttpMethod;
  onTest: (request: { pathValue: string; query: string; headers: string; body: string }) => string | null;
}) {
  const variable = resource.path.match(/\{([^}+]+)\+?\}/)?.[1];
  const [pathValue, setPathValue] = useState("");
  const [query, setQuery] = useState("");
  const [headers, setHeaders] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const result = lastTest(sim, api.id, resource.path, method);
  const prod = api.stages.find((stage) => stage.name === LAB_STAGE);

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header variant="h2" description="Make a test call to your method. When you make a test call, API Gateway skips authorization and directly invokes your method.">
            Test method
          </Header>
        }
      >
        <SpaceBetween size="l">
          {!prod ? (
            <Alert type="info">
              The Test tab runs this method&apos;s current settings. For the lab, tests count once the API is deployed to the prod stage.
            </Alert>
          ) : (
            !stageIsCurrent(api, LAB_STAGE) && (
              <Alert type="warning">You changed resources or methods after the last deployment to prod. Deploy the API again so the stage matches what you test.</Alert>
            )
          )}
          {variable && (
            <FormField label={`{${variable}}`} description="Path parameter value" errorText={error && error.includes("path parameter") ? error : null}>
              <Input
                value={pathValue}
                onChange={({ detail }) => {
                  setPathValue(detail.value);
                  setError(null);
                }}
                placeholder="p-100"
              />
            </FormField>
          )}
          <FormField label="Query strings" description="Example: param1=value1&param2=value2">
            <Input value={query} onChange={({ detail }) => setQuery(detail.value)} placeholder="param1=value1&param2=value2" />
          </FormField>
          <FormField label="Headers" description="Enter each header as header:value on its own line.">
            <Textarea value={headers} onChange={({ detail }) => setHeaders(detail.value)} rows={2} placeholder="header1:value1" />
          </FormField>
          <FormField label="Request body" description={["POST", "PUT", "PATCH"].includes(method) ? 'JSON, like {"productId": "p-100", "name": "Mug", "price": 12}' : undefined}>
            <Textarea value={body} onChange={({ detail }) => setBody(detail.value)} rows={5} spellcheck={false} />
          </FormField>
          {error && !error.includes("path parameter") && <Alert type="error">{error}</Alert>}
          <Button variant="primary" onClick={() => setError(onTest({ pathValue, query, headers, body }))}>
            Test
          </Button>
        </SpaceBetween>
      </Container>
      {result && (
        <Container header={<Header variant="h2">{`${result.httpMethod} ${result.requestPath}`}</Header>}>
          <SpaceBetween size="l">
            <Details
              columns={2}
              items={[
                {
                  label: "Status",
                  value: (
                    <StatusIndicator type={result.status < 300 ? "success" : result.status < 500 ? "warning" : "error"}>
                      {`${result.status} ${reasonPhrase(result.status)}`.trim()}
                    </StatusIndicator>
                  ),
                },
                { label: "Latency", value: `${result.latencyMs} ms` },
              ]}
            />
            <FormField label="Response body" stretch>
              <Textarea value={pretty(result.body)} readOnly rows={Math.min(12, Math.max(2, pretty(result.body).split("\n").length))} spellcheck={false} onChange={() => undefined} />
            </FormField>
            <FormField label="Response headers" stretch>
              <Textarea value={JSON.stringify(result.headers, null, 2)} readOnly rows={4} spellcheck={false} onChange={() => undefined} />
            </FormField>
            <FormField label="Logs" stretch>
              <Textarea value={result.logs.join("\n")} readOnly rows={12} spellcheck={false} onChange={() => undefined} />
            </FormField>
          </SpaceBetween>
        </Container>
      )}
    </SpaceBetween>
  );
}

function CreateResourceView({
  api,
  parentId,
  onApis,
  onCancel,
  onCreate,
}: {
  api: RestApi;
  parentId: string;
  onApis: () => void;
  onCancel: () => void;
  onCreate: (input: { parentId: string; pathPart: string }) => string | null;
}) {
  const [parent, setParent] = useState(parentId);
  const [pathPart, setPathPart] = useState("");
  const [cors, setCors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = [...api.resources].sort((a, b) => a.path.localeCompare(b.path)).map((resource) => ({ value: resource.id, label: resource.path }));

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ parentId: parent, pathPart }));
  }

  return (
    <ContentLayout breadcrumbs={apiCrumbs(api, onApis, { label: "Resources", onClick: onCancel }, { label: "Create resource" })} header={<Header variant="h1">Create resource</Header>}>
      <form onSubmit={submit} noValidate>
        <Form actions={<FormButtons onCancel={onCancel} submitLabel="Create resource" />}>
          <Container header={<Header variant="h2">Resource details</Header>}>
            <SpaceBetween size="l">
              <Toggle checked={false} disabled description="Proxy resources handle requests to all sub-resources with a greedy path parameter, like {proxy+}. Not part of this lab.">
                Proxy resource
              </Toggle>
              <Grid gridDefinition={[{ colspan: { default: 12, s: 5 } }, { colspan: { default: 12, s: 7 } }]}>
                <FormField label="Resource path">
                  <Select selectedOption={options.find((option) => option.value === parent) ?? null} onChange={({ detail }) => setParent(detail.selectedOption.value ?? parentId)} options={options} />
                </FormField>
                <FormField label="Resource name" errorText={error} constraintText="Use curly braces for a path parameter, like {id}.">
                  <Input
                    value={pathPart}
                    onChange={({ detail }) => {
                      setPathPart(detail.value);
                      setError(null);
                    }}
                    placeholder="my-resource"
                    autoComplete={false}
                    spellcheck={false}
                    invalid={Boolean(error)}
                  />
                </FormField>
              </Grid>
              <FormField label="CORS (Cross Origin Resource Sharing)" description="Create an OPTIONS method that allows all origins, all methods, and several common headers.">
                <Toggle checked={cors} onChange={({ detail }) => setCors(detail.checked)}>
                  CORS
                </Toggle>
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function MethodFormView({
  sim,
  api,
  resource,
  existing,
  onApis,
  onCancel,
  onSubmit,
}: {
  sim: ServerlessState;
  api: RestApi;
  resource: ApiResource;
  existing?: { httpMethod: HttpMethod; integration: Integration };
  onApis: () => void;
  onCancel: () => void;
  onSubmit: (method: HttpMethod, integration: Integration) => string | null;
}) {
  const [httpMethod, setHttpMethod] = useState<HttpMethod | null>(existing?.httpMethod ?? null);
  const [type, setType] = useState<"LAMBDA" | "MOCK">(existing?.integration.type ?? "LAMBDA");
  const [proxy, setProxy] = useState(existing?.integration.proxy ?? false);
  const [functionName, setFunctionName] = useState<string | null>(existing?.integration.functionName ?? null);
  const [methodError, setMethodError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const methodOptions = HTTP_METHODS.map((value) => ({ value, label: value }));
  const fnOptions = sim.functions.map((fn) => ({ value: fn.name, label: fn.name, description: functionArn(fn.name) }));
  const editing = Boolean(existing);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!httpMethod) {
      setMethodError("Choose a method type.");
      return;
    }
    const result = onSubmit(httpMethod, { type, proxy: type === "LAMBDA" && proxy, functionName: type === "LAMBDA" ? functionName : null });
    if (result === "Method already exists for this resource") {
      setMethodError(result);
    } else {
      setError(result);
    }
  }

  return (
    <ContentLayout
      breadcrumbs={apiCrumbs(api, onApis, { label: "Resources", onClick: onCancel }, { label: editing ? "Edit integration request" : "Create method" })}
      header={<Header variant="h1">{editing ? "Edit integration request" : "Create method"}</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel={editing ? "Save" : "Create method"} />}>
          <Container header={<Header variant="h2" description={`Resource: ${resource.path}`}>{editing ? "Integration request settings" : "Method details"}</Header>}>
            <SpaceBetween size="l">
              {!editing && (
                <FormField label="Method type" errorText={methodError}>
                  <Select
                    selectedOption={methodOptions.find((option) => option.value === httpMethod) ?? null}
                    onChange={({ detail }) => {
                      setHttpMethod(detail.selectedOption.value as HttpMethod);
                      setMethodError(null);
                    }}
                    options={methodOptions}
                    placeholder="Select method type"
                    invalid={Boolean(methodError)}
                  />
                </FormField>
              )}
              <FormField label="Integration type">
                <Tiles
                  ariaLabel="Integration type"
                  value={type}
                  onChange={({ detail }) => setType(detail.value as "LAMBDA" | "MOCK")}
                  columns={3}
                  items={[
                    { value: "LAMBDA", label: "Lambda function", description: "Integrate your API with a Lambda function." },
                    { value: "HTTP", label: "HTTP", description: "Integrate with an existing HTTP endpoint.", disabled: true },
                    { value: "MOCK", label: "Mock", description: "Generate a response based on API Gateway mappings and transformations." },
                    { value: "AWS", label: "AWS service", description: "Integrate with an AWS Service.", disabled: true },
                    { value: "VPC", label: "VPC link", description: "Integrate with a resource that isn't accessible over the public internet.", disabled: true },
                  ]}
                />
              </FormField>
              {type === "LAMBDA" && (
                <>
                  <FormField
                    label="Lambda proxy integration"
                    description="Send the request to your Lambda function as a structured event, and return the function's statusCode, headers and body as the response."
                  >
                    <Toggle checked={proxy} onChange={({ detail }) => setProxy(detail.checked)}>
                      Lambda proxy integration
                    </Toggle>
                  </FormField>
                  <FormField
                    label="Lambda function"
                    description={`Provide the Lambda function name or alias. Region: ${REGION}.`}
                    constraintText={functionName ? functionArn(functionName) : undefined}
                  >
                    <Select
                      selectedOption={fnOptions.find((option) => option.value === functionName) ?? null}
                      onChange={({ detail }) => setFunctionName(detail.selectedOption.value ?? null)}
                      options={fnOptions}
                      placeholder="Choose a function"
                      empty="No functions in this Region. Create one in Lambda first."
                    />
                  </FormField>
                  <Toggle checked disabled description="The default timeout is 29 seconds.">
                    Default timeout
                  </Toggle>
                </>
              )}
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function DeployModal({ api, onClose, onDeploy }: { api: RestApi; onClose: () => void; onDeploy: (input: { stage: string; stageName: string; description: string }) => string | null }) {
  const [stage, setStage] = useState<string>("");
  const [stageName, setStageName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const options = [{ value: NEW_STAGE, label: NEW_STAGE }, ...api.stages.map((entry) => ({ value: entry.name, label: entry.name }))];
  return (
    <Modal
      visible
      header="Deploy API"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setError(onDeploy({ stage, stageName, description }))}>
              Deploy
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box>Create or select a stage where your API will be deployed. You can use the deployment history to revert or change the active deployment for a stage.</Box>
        <FormField label="Stage">
          <Select
            selectedOption={options.find((option) => option.value === stage) ?? null}
            onChange={({ detail }) => {
              setStage(detail.selectedOption.value ?? "");
              setError(null);
            }}
            options={options}
            placeholder="Choose a stage"
          />
        </FormField>
        {stage === NEW_STAGE && (
          <FormField label="Stage name">
            <Input
              value={stageName}
              onChange={({ detail }) => {
                setStageName(detail.value);
                setError(null);
              }}
              placeholder="prod"
            />
          </FormField>
        )}
        {stage === NEW_STAGE && <Alert type="info">A new stage will be created with the default settings. Edit your stage settings on the Stages page.</Alert>}
        <FormField label="Deployment description - optional">
          <Textarea value={description} onChange={({ detail }) => setDescription(detail.value)} rows={2} />
        </FormField>
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}

function StagesView({
  api,
  stage,
  onStage,
  onApis,
  onDeploy,
}: {
  api: RestApi;
  stage: string | null;
  onStage: (name: string) => void;
  onApis: () => void;
  onDeploy: () => void;
}) {
  const current = api.stages.find((entry) => entry.name === stage) ?? api.stages[0];
  const deployment = current ? stageDeployment(api, current.name) : undefined;
  const routes = deployment ? deployment.resources.flatMap((resource) => resource.methods.map((method) => ({ method: method.httpMethod, path: resource.path, integration: method.integration }))) : [];
  const url = current ? invokeUrl(api, current.name) : "";
  return (
    <ContentLayout
      breadcrumbs={apiCrumbs(api, onApis, { label: "Stages" })}
      header={
        <Header
          variant="h1"
          actions={
            <Button disabled disabledReason="Create a stage with Deploy API on the Resources page.">
              Create stage
            </Button>
          }
        >
          Stages
        </Header>
      }
    >
      {api.stages.length === 0 ? (
        <Container>
          <EmptyState title="No stages" body="Deploy the API to create a stage. Clients call the stage's invoke URL." action={<Button onClick={onDeploy}>Deploy API</Button>} />
        </Container>
      ) : (
        <Grid gridDefinition={[{ colspan: { default: 12, m: 3 } }, { colspan: { default: 12, m: 9 } }]}>
          <Container header={<Header variant="h2">Stages</Header>}>
            <SpaceBetween size="xs">
              {api.stages.map((entry) => (
                <Button key={entry.name} variant="inline-link" ariaLabel={`Stage ${entry.name}`} onClick={() => onStage(entry.name)}>
                  {entry.name === current?.name ? <strong>{entry.name}</strong> : entry.name}
                </Button>
              ))}
            </SpaceBetween>
          </Container>
          {current && (
            <SpaceBetween size="l">
              {!stageIsCurrent(api, current.name) && (
                <Alert type="warning" header="This stage is out of date" action={<Button onClick={onDeploy}>Deploy API</Button>}>
                  Resources or methods changed after this stage&apos;s deployment. Clients still get the old version until you deploy the API to {current.name} again.
                </Alert>
              )}
              <Container header={<Header variant="h2">Stage details</Header>}>
                <Details
                  columns={2}
                  items={[
                    { label: "Stage name", value: current.name },
                    {
                      label: "Invoke URL",
                      value: <CopyToClipboard variant="inline" textToCopy={url} copyButtonAriaLabel="Copy invoke URL" copySuccessText="Invoke URL copied" copyErrorText="Invoke URL couldn't be copied" />,
                    },
                    { label: "Active deployment", value: `${current.deploymentId} on ${formatDate(deployment?.createdAt ?? current.lastUpdated)}` },
                    { label: "Deployment description", value: deployment?.description || "-" },
                    { label: "Created", value: formatDate(current.createdAt) },
                    { label: "Last updated", value: formatDate(current.lastUpdated) },
                  ]}
                />
              </Container>
              <Table
                variant="container"
                items={routes}
                trackBy={(route) => `${route.method} ${route.path}`}
                ariaLabels={{ tableLabel: "Deployed methods" }}
                header={
                  <Header variant="h2" counter={`(${countMethods(deployment?.resources ?? [])})`} description="The methods in this stage's active deployment, and the URL clients call.">
                    Deployed methods
                  </Header>
                }
                columnDefinitions={[
                  { id: "method", header: "Method", isRowHeader: true, cell: (route) => `${route.method} ${route.path}` },
                  { id: "integration", header: "Integration", cell: (route) => `${integrationLabel(route.integration)}${route.integration.functionName ? `: ${route.integration.functionName}` : ""}` },
                  { id: "url", header: "Invoke URL", cell: (route) => `${url}${route.path === "/" ? "" : route.path}` },
                ]}
                empty={<EmptyState title="No methods" body="This deployment has no methods." />}
              />
            </SpaceBetween>
          )}
        </Grid>
      )}
    </ContentLayout>
  );
}
