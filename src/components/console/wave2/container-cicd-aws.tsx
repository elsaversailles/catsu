"use client";

/**
 * Lab 10 on AWS: CI/CD for the team's booking-web Docker app, in one console.
 * Elastic Container Registry stores the images, CodeBuild tests and builds
 * them, Elastic Container Service runs them on Fargate, and CodePipeline
 * ties a simulated source repository to all three. The side navigation,
 * title and product label follow the service area of the current page, and
 * CodeBuild and CodePipeline share the Developer Tools navigation like the
 * real console.
 */

import Alert from "@cloudscape-design/components/alert";
import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import Multiselect from "@cloudscape-design/components/multiselect";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator, { type StatusIndicatorProps } from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TextFilter from "@cloudscape-design/components/text-filter";
import Textarea from "@cloudscape-design/components/textarea";
import Tiles from "@cloudscape-design/components/tiles";
import Toggle from "@cloudscape-design/components/toggle";
import Wizard from "@cloudscape-design/components/wizard";
import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  BUILDSPEC_CHECKS,
  checkBuildspec,
  clusterArn,
  clusterServices,
  codebuildRoleName,
  containerCicdAwsResources,
  containerCicdAwsTasks,
  cpuLabel,
  createBuildProject,
  createCluster,
  createInitialCicdState,
  createPipeline,
  createRepository,
  createService,
  DEFAULT_SECURITY_GROUP,
  DEFAULT_SUBNETS,
  DEFAULT_VPC,
  deleteBuildProject,
  deletePipeline,
  deleteRepository,
  ECR_HOST,
  executionModeLabel,
  EXECUTION_MODES,
  EXECUTION_ROLE,
  familyRevisions,
  families,
  FARGATE_SIZES,
  findBuild,
  findCluster,
  findPipeline,
  findProject,
  findRepository,
  findService,
  findTaskDefinition,
  IMAGE_DEFINITIONS,
  latestCommit,
  memoryLabel,
  nextCommitPlan,
  pendingCount,
  pipelineArn,
  pipelineRoleName,
  primaryDeployment,
  projectArn,
  pushCommit,
  refresh,
  registerTaskDefinition,
  REGION_LABEL,
  releaseChange,
  REPO_FILES,
  repositoryArn,
  repositoryUri,
  runningCount,
  serviceArn,
  shortSha,
  startBuild,
  taskDefinitionArn,
  tdName,
  updateEnvironment,
  updateRepository,
  updateService,
  watchingPipelines,
  type Build,
  type BuildOs,
  type BuildProject,
  type CicdState,
  type CreateBuildProjectInput,
  type CreatePipelineInput,
  type CreateRepositoryInput,
  type CreateServiceInput,
  type EcsService,
  type EnvVar,
  type ExecutionMode,
  type ExecutionStatus,
  type Pipeline,
  type SimResult,
  type StageStatus,
  type TaskDefinitionInput,
  type TaskStatus,
} from "@/lib/console/wave2/container-cicd-aws-sim";
import { AwsConsoleFrame } from "../aws/aws-frame";
import { ConfirmModal, Crumbs, Details, NOT_IN_LAB } from "../aws/aws-ui";
import type { NavGroup } from "../console-shell";
import { nowIso, useConsole, useLabState, type Flash } from "../kit";

type ProjectTab = "history" | "details" | "buildspec";
type ClusterTab = "services" | "tasks";
type ServiceTab = "tasks" | "deployments" | "events" | "configuration";
type PipelineTab = "pipeline" | "executions" | "settings";

type View =
  | { name: "ecr-repos" }
  | { name: "ecr-create" }
  | { name: "ecr-repo"; repo: string }
  | { name: "ecr-edit"; repo: string }
  | { name: "cb-projects" }
  | { name: "cb-create" }
  | { name: "cb-project"; project: string; tab: ProjectTab }
  | { name: "cb-edit-env"; project: string }
  | { name: "cb-history" }
  | { name: "cb-build"; id: string }
  | { name: "ecs-clusters" }
  | { name: "ecs-cluster-create" }
  | { name: "ecs-cluster"; cluster: string; tab: ClusterTab }
  | { name: "ecs-service-create"; cluster: string }
  | { name: "ecs-service"; cluster: string; service: string; tab: ServiceTab }
  | { name: "ecs-service-update"; cluster: string; service: string }
  | { name: "ecs-taskdefs" }
  | { name: "ecs-taskdef-create" }
  | { name: "ecs-taskdef"; family: string }
  | { name: "cp-pipelines" }
  | { name: "cp-create" }
  | { name: "cp-pipeline"; pipeline: string; tab: PipelineTab }
  | { name: "src-repo"; file: string };

type Area = "ecr" | "codebuild" | "ecs" | "codepipeline";

type Dialog =
  | { kind: "delete-repo"; repo: string }
  | { kind: "delete-project"; project: string }
  | { kind: "delete-pipeline"; pipeline: string }
  | null;

const info = <Link variant="info">Info</Link>;
const dateFormat = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: "UTC" });
const formatDate = (iso: string) => `${dateFormat.format(new Date(iso))} UTC`;
const option = (value: string, label = value, extra: Partial<SelectProps.Option> = {}): SelectProps.Option => ({ value, label, ...extra });
const notInLab = (value: string, label = value): SelectProps.Option => ({ value, label, disabled: true, disabledReason: NOT_IN_LAB });

function area(view: View): Area {
  if (view.name.startsWith("ecr")) return "ecr";
  if (view.name.startsWith("cb")) return "codebuild";
  if (view.name.startsWith("ecs")) return "ecs";
  return "codepipeline";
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

function Copy({ text, label }: { text: string; label: string }) {
  return <CopyToClipboard variant="inline" textToCopy={text} copyButtonAriaLabel={`Copy ${label}`} copySuccessText={`${label} copied`} copyErrorText={`${label} couldn't be copied`} />;
}

const BUILD_STATUS: Record<Build["status"], { type: StatusIndicatorProps.Type; label: string }> = {
  SUCCEEDED: { type: "success", label: "Succeeded" },
  FAILED: { type: "error", label: "Failed" },
};
const EXECUTION_STATUS: Record<ExecutionStatus, { type: StatusIndicatorProps.Type; label: string }> = {
  InProgress: { type: "in-progress", label: "In progress" },
  Succeeded: { type: "success", label: "Succeeded" },
  Failed: { type: "error", label: "Failed" },
  Queued: { type: "pending", label: "Queued" },
  Superseded: { type: "stopped", label: "Superseded" },
};
const STAGE_STATUS: Record<StageStatus, { type: StatusIndicatorProps.Type; label: string }> = {
  Succeeded: { type: "success", label: "Succeeded" },
  Failed: { type: "error", label: "Failed" },
  InProgress: { type: "in-progress", label: "In progress" },
  NotRun: { type: "stopped", label: "Didn't run" },
};
const TASK_STATUS: Record<TaskStatus, { type: StatusIndicatorProps.Type; label: string }> = {
  PROVISIONING: { type: "pending", label: "Provisioning" },
  RUNNING: { type: "success", label: "Running" },
  STOPPED: { type: "stopped", label: "Stopped" },
};
const Indicator = ({ value }: { value: { type: StatusIndicatorProps.Type; label: string } }) => <StatusIndicator type={value.type}>{value.label}</StatusIndicator>;

export function ContainerCicdAwsConsole() {
  const [sim, setSim] = useLabState<CicdState>(createInitialCicdState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>(
    { name: "ecr-repos" },
    {
      entries: {
        ecr: { name: "ecr-repos" },
        codebuild: { name: "cb-projects" },
        ecs: { name: "ecs-clusters" },
        codepipeline: { name: "cp-pipelines" },
      },
    },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => containerCicdAwsTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  const run = useCallback(
    (result: SimResult, success?: Flash | string, next?: View): string | null => {
      if (!result.ok) {
        return result.error;
      }
      setSim(result.state);
      const message: Flash = typeof success === "string" ? { kind: "success", message: success } : (success ?? null);
      if (next) {
        go(next, message);
      } else {
        setFlash(message);
      }
      return null;
    },
    [go, setFlash, setSim],
  );

  const doRefresh = () => {
    run(refresh(sim, nowIso()));
  };

  /** "Push a commit (simulated)" from the repository page or the pipeline page. */
  const doPush = () => {
    const result = pushCommit(sim, nowIso());
    if (!result.ok) {
      setFlash({ kind: "error", message: result.error });
      return;
    }
    const commit = latestCommit(result.state);
    const started = watchingPipelines(result.state).map((pipeline) => pipeline.name);
    run(result, {
      kind: started.length ? "success" : "info",
      message: started.length
        ? `Pushed ${shortSha(commit.sha)} "${commit.message}" to main. ${started.join(", ")} started a new execution.`
        : `Pushed ${shortSha(commit.sha)} "${commit.message}" to main. No pipeline starts on pushes to this branch yet.`,
    });
  };

  const section = area(view);
  const inSource = view.name === "src-repo";
  let navTitle: string;
  let navGroups: NavGroup[];
  let productLabel: string;
  if (section === "ecr") {
    navTitle = "Elastic Container Registry";
    productLabel = "Elastic Container Registry";
    navGroups = [
      {
        label: "Private registry",
        items: [
          { label: "Repositories", active: true, onSelect: () => go({ name: "ecr-repos" }) },
          { label: "Permissions" },
          { label: "Pull through cache" },
          { label: "Replication" },
          { label: "Scanning" },
        ],
      },
      { label: "Public registry", items: [{ label: "Settings" }] },
      { label: "Related services", items: [{ label: "Amazon ECS", onSelect: () => go({ name: "ecs-clusters" }) }, { label: "Amazon EKS" }] },
    ];
  } else if (section === "ecs") {
    navTitle = "Elastic Container Service";
    productLabel = "Elastic Container Service";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Clusters", active: view.name.startsWith("ecs-cluster") || view.name.startsWith("ecs-service"), onSelect: () => go({ name: "ecs-clusters" }) },
          { label: "Namespaces" },
          { label: "Task definitions", active: view.name.startsWith("ecs-taskdef"), onSelect: () => go({ name: "ecs-taskdefs" }) },
          { label: "Account settings" },
        ],
      },
      { label: "Related services", items: [{ label: "Amazon ECR", onSelect: () => go({ name: "ecr-repos" }) }, { label: "AWS Batch" }] },
    ];
  } else {
    navTitle = "Developer Tools";
    productLabel = section === "codebuild" ? "CodeBuild" : "CodePipeline";
    navGroups = [
      {
        label: "Source • Simulated",
        items: [{ label: "Source repository (simulated)", active: inSource, onSelect: () => go({ name: "src-repo", file: "buildspec.yml" }) }],
      },
      { label: "Artifacts • CodeArtifact", items: [{ label: "Domains" }] },
      {
        label: "Build • CodeBuild",
        items: [
          { label: "Build projects", active: ["cb-projects", "cb-create", "cb-project", "cb-edit-env"].includes(view.name), onSelect: () => go({ name: "cb-projects" }) },
          { label: "Build history", active: ["cb-history", "cb-build"].includes(view.name), onSelect: () => go({ name: "cb-history" }) },
          { label: "Report groups" },
          { label: "Compute fleets" },
        ],
      },
      { label: "Deploy • CodeDeploy", items: [{ label: "Applications" }, { label: "Deployment configurations" }] },
      {
        label: "Pipeline • CodePipeline",
        items: [
          { label: "Pipelines", active: view.name.startsWith("cp-"), onSelect: () => go({ name: "cp-pipelines" }) },
          { label: "Account metrics" },
        ],
      },
    ];
  }

  const notFound = (what: string, back: View) => (
    <Alert type="error" header={`${what} not found`} action={<Button onClick={() => go(back)}>Go back</Button>}>
      It no longer exists.
    </Alert>
  );

  let content: ReactNode = null;
  switch (view.name) {
    case "ecr-repos":
      content = (
        <RepositoriesView
          sim={sim}
          onCreate={() => go({ name: "ecr-create" })}
          onOpen={(repo) => go({ name: "ecr-repo", repo })}
          onEdit={(repo) => go({ name: "ecr-edit", repo })}
          onDelete={(repo) => setDialog({ kind: "delete-repo", repo })}
        />
      );
      break;
    case "ecr-create":
      content = (
        <CreateRepositoryView
          onCancel={() => go({ name: "ecr-repos" })}
          onCreate={(input) =>
            run(createRepository(sim, input, nowIso()), `Successfully created private repository, ${input.name.trim()}.`, { name: "ecr-repos" })
          }
        />
      );
      break;
    case "ecr-repo": {
      const repo = findRepository(sim, view.repo);
      content = repo ? (
        <RepositoryView sim={sim} name={repo.name} onBack={() => go({ name: "ecr-repos" })} onEdit={() => go({ name: "ecr-edit", repo: repo.name })} />
      ) : (
        notFound("Repository", { name: "ecr-repos" })
      );
      break;
    }
    case "ecr-edit": {
      const repo = findRepository(sim, view.repo);
      content = repo ? (
        <EditRepositoryView
          sim={sim}
          name={repo.name}
          onBack={() => go({ name: "ecr-repos" })}
          onSave={(input) => run(updateRepository(sim, repo.name, input), `Successfully updated repository ${repo.name}.`, { name: "ecr-repos" })}
        />
      ) : (
        notFound("Repository", { name: "ecr-repos" })
      );
      break;
    }
    case "cb-projects":
      content = (
        <ProjectsView
          sim={sim}
          onCreate={() => go({ name: "cb-create" })}
          onOpen={(project) => go({ name: "cb-project", project, tab: "history" })}
          onStart={(project) => {
            const result = startBuild(sim, project, nowIso());
            if (result.ok) run(result, "Build started.", { name: "cb-build", id: result.state.builds[0].id });
          }}
          onDelete={(project) => setDialog({ kind: "delete-project", project })}
        />
      );
      break;
    case "cb-create":
      content = (
        <CreateProjectView
          sim={sim}
          onCancel={() => go({ name: "cb-projects" })}
          onValidate={() => run(checkBuildspec(sim))}
          onCreate={(input) =>
            run(createBuildProject(sim, input, nowIso()), `Project ${input.name.trim()} has been created.`, { name: "cb-project", project: input.name.trim(), tab: "history" })
          }
        />
      );
      break;
    case "cb-project": {
      const project = findProject(sim, view.project);
      content = project ? (
        <ProjectView
          sim={sim}
          project={project}
          tab={view.tab}
          onTab={(tab) => state.setView({ ...view, tab })}
          onBack={() => go({ name: "cb-projects" })}
          onStart={() => {
            const result = startBuild(sim, project.name, nowIso());
            if (result.ok) run(result, "Build started.", { name: "cb-build", id: result.state.builds[0].id });
          }}
          onEditEnv={() => go({ name: "cb-edit-env", project: project.name })}
          onOpenBuild={(id) => go({ name: "cb-build", id })}
          onValidate={() => run(checkBuildspec(sim))}
          onDelete={() => setDialog({ kind: "delete-project", project: project.name })}
        />
      ) : (
        notFound("Build project", { name: "cb-projects" })
      );
      break;
    }
    case "cb-edit-env": {
      const project = findProject(sim, view.project);
      content = project ? (
        <EditEnvironmentView
          project={project}
          onBack={() => go({ name: "cb-projects" })}
          onCancel={() => go({ name: "cb-project", project: project.name, tab: "details" })}
          onSave={(input) =>
            run(updateEnvironment(sim, project.name, input), `Project ${project.name} has been updated.`, { name: "cb-project", project: project.name, tab: "details" })
          }
        />
      ) : (
        notFound("Build project", { name: "cb-projects" })
      );
      break;
    }
    case "cb-history":
      content = <BuildHistoryView sim={sim} onOpen={(id) => go({ name: "cb-build", id })} />;
      break;
    case "cb-build": {
      const build = findBuild(sim, view.id);
      content = build ? (
        <BuildView
          build={build}
          onProjects={() => go({ name: "cb-projects" })}
          onProject={() => go({ name: "cb-project", project: build.project, tab: "history" })}
        />
      ) : (
        notFound("Build", { name: "cb-history" })
      );
      break;
    }
    case "ecs-clusters":
      content = <ClustersView sim={sim} onCreate={() => go({ name: "ecs-cluster-create" })} onOpen={(cluster) => go({ name: "ecs-cluster", cluster, tab: "services" })} />;
      break;
    case "ecs-cluster-create":
      content = (
        <CreateClusterView
          onCancel={() => go({ name: "ecs-clusters" })}
          onCreate={(input) =>
            run(createCluster(sim, input, nowIso()), `Cluster ${input.name.trim()} has been created successfully.`, { name: "ecs-cluster", cluster: input.name.trim(), tab: "services" })
          }
        />
      );
      break;
    case "ecs-cluster": {
      const cluster = findCluster(sim, view.cluster);
      content = cluster ? (
        <ClusterView
          sim={sim}
          name={cluster.name}
          tab={view.tab}
          onTab={(tab) => state.setView({ ...view, tab })}
          onClusters={() => go({ name: "ecs-clusters" })}
          onCreateService={() => go({ name: "ecs-service-create", cluster: cluster.name })}
          onOpenService={(service) => go({ name: "ecs-service", cluster: cluster.name, service, tab: "tasks" })}
          onRefresh={doRefresh}
        />
      ) : (
        notFound("Cluster", { name: "ecs-clusters" })
      );
      break;
    }
    case "ecs-service-create": {
      const cluster = findCluster(sim, view.cluster);
      content = cluster ? (
        <CreateServiceView
          sim={sim}
          cluster={cluster.name}
          onClusters={() => go({ name: "ecs-clusters" })}
          onCancel={() => go({ name: "ecs-cluster", cluster: cluster.name, tab: "services" })}
          onCreate={(input) =>
            run(
              createService(sim, input, nowIso()),
              `Service ${input.name.trim()} has been created. Its tasks are provisioning: choose Refresh to see them start.`,
              { name: "ecs-service", cluster: cluster.name, service: input.name.trim(), tab: "tasks" },
            )
          }
        />
      ) : (
        notFound("Cluster", { name: "ecs-clusters" })
      );
      break;
    }
    case "ecs-service": {
      const service = findService(sim, view.cluster, view.service);
      content = service ? (
        <ServiceView
          sim={sim}
          service={service}
          tab={view.tab}
          onTab={(tab) => state.setView({ ...view, tab })}
          onClusters={() => go({ name: "ecs-clusters" })}
          onCluster={() => go({ name: "ecs-cluster", cluster: service.cluster, tab: "services" })}
          onUpdate={() => go({ name: "ecs-service-update", cluster: service.cluster, service: service.name })}
          onRefresh={doRefresh}
        />
      ) : (
        notFound("Service", { name: "ecs-clusters" })
      );
      break;
    }
    case "ecs-service-update": {
      const service = findService(sim, view.cluster, view.service);
      const back: View = { name: "ecs-service", cluster: view.cluster, service: view.service, tab: "deployments" };
      content = service ? (
        <UpdateServiceView
          sim={sim}
          service={service}
          onClusters={() => go({ name: "ecs-clusters" })}
          onCancel={() => go(back)}
          onUpdate={(input) =>
            run(updateService(sim, service.cluster, service.name, input, nowIso()), `Service ${service.name} updated. A new deployment has started: choose Refresh to follow it.`, back)
          }
        />
      ) : (
        notFound("Service", { name: "ecs-clusters" })
      );
      break;
    }
    case "ecs-taskdefs":
      content = <TaskDefinitionsView sim={sim} onCreate={() => go({ name: "ecs-taskdef-create" })} onOpen={(family) => go({ name: "ecs-taskdef", family })} />;
      break;
    case "ecs-taskdef-create":
      content = (
        <CreateTaskDefinitionView
          sim={sim}
          onCancel={() => go({ name: "ecs-taskdefs" })}
          onCreate={(input) => {
            const result = registerTaskDefinition(sim, input, nowIso());
            if (!result.ok) return result.error;
            const td = familyRevisions(result.state, input.family.trim())[0];
            return run(result, `Task definition successfully created. ${tdName(td)} has been successfully created.`, { name: "ecs-taskdef", family: td.family });
          }}
        />
      );
      break;
    case "ecs-taskdef":
      content = familyRevisions(sim, view.family).length ? (
        <TaskDefinitionView sim={sim} family={view.family} onBack={() => go({ name: "ecs-taskdefs" })} onCreate={() => go({ name: "ecs-taskdef-create" })} />
      ) : (
        notFound("Task definition", { name: "ecs-taskdefs" })
      );
      break;
    case "cp-pipelines":
      content = (
        <PipelinesView
          sim={sim}
          onCreate={() => go({ name: "cp-create" })}
          onOpen={(pipeline) => go({ name: "cp-pipeline", pipeline, tab: "pipeline" })}
          onRelease={(pipeline) => run(releaseChange(sim, pipeline, nowIso()), `Release change started for ${pipeline}.`)}
          onDelete={(pipeline) => setDialog({ kind: "delete-pipeline", pipeline })}
        />
      );
      break;
    case "cp-create":
      content = (
        <CreatePipelineView
          sim={sim}
          onCancel={() => go({ name: "cp-pipelines" })}
          onCreate={(input) =>
            run(createPipeline(sim, input, nowIso()), `Congratulations! The pipeline ${input.name.trim()} has been created.`, { name: "cp-pipeline", pipeline: input.name.trim(), tab: "pipeline" })
          }
        />
      );
      break;
    case "cp-pipeline": {
      const pipeline = findPipeline(sim, view.pipeline);
      content = pipeline ? (
        <PipelineView
          sim={sim}
          pipeline={pipeline}
          tab={view.tab}
          onTab={(tab) => state.setView({ ...view, tab })}
          onPipelines={() => go({ name: "cp-pipelines" })}
          onRelease={() => run(releaseChange(sim, pipeline.name, nowIso()), `Release change started for ${pipeline.name}.`)}
          onRefresh={doRefresh}
          onPush={doPush}
          onOpenBuild={(id) => go({ name: "cb-build", id })}
          onOpenRepo={() => go({ name: "src-repo", file: "buildspec.yml" })}
          onOpenService={() => pipeline.deploy && go({ name: "ecs-service", cluster: pipeline.deploy.cluster, service: pipeline.deploy.service, tab: "deployments" })}
        />
      ) : (
        notFound("Pipeline", { name: "cp-pipelines" })
      );
      break;
    }
    case "src-repo":
      content = <SourceRepositoryView sim={sim} file={view.file} onFile={(file) => state.setView({ name: "src-repo", file })} onPush={doPush} />;
      break;
  }

  const close = () => setDialog(null);
  return (
    <AwsConsoleFrame
      labId="container-cicd"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel={productLabel}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => containerCicdAwsResources(sim)}
    >
      {content}
      {dialog?.kind === "delete-repo" && (
        <ConfirmModal
          title={`Delete ${dialog.repo}?`}
          description="Deleting a repository also deletes all the images in it. You can't undo this."
          phrase="delete"
          confirmLabel="Delete"
          onClose={close}
          onConfirm={() => {
            run(deleteRepository(sim, dialog.repo), `Successfully deleted repository ${dialog.repo}.`, { name: "ecr-repos" });
            close();
          }}
        />
      )}
      {dialog?.kind === "delete-project" && (
        <ConfirmModal
          title="Delete build project"
          description={`Deleting ${dialog.project} removes the project and its build history. Pipelines that use it will fail in the Build stage.`}
          phrase="delete"
          confirmLabel="Delete"
          onClose={close}
          onConfirm={() => {
            run(deleteBuildProject(sim, dialog.project), `Project ${dialog.project} has been deleted.`, { name: "cb-projects" });
            close();
          }}
        />
      )}
      {dialog?.kind === "delete-pipeline" && (
        <ConfirmModal
          title={`Delete ${dialog.pipeline}?`}
          description="Deleting a pipeline removes its stages and execution history. The CodeBuild project and ECS service stay."
          phrase="delete"
          confirmLabel="Delete"
          onClose={close}
          onConfirm={() => {
            run(deletePipeline(sim, dialog.pipeline), `Pipeline ${dialog.pipeline} has been deleted.`, { name: "cp-pipelines" });
            close();
          }}
        />
      )}
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Elastic Container Registry                                             */
/* ---------------------------------------------------------------------- */

function RepositoriesView({
  sim,
  onCreate,
  onOpen,
  onEdit,
  onDelete,
}: {
  sim: CicdState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onEdit: (name: string) => void;
  onDelete: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const rows = sim.repositories.filter((repo) => repo.name.includes(query.trim().toLowerCase()));
  const current = selected ? findRepository(sim, selected) : undefined;
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Container Registry" }, { label: "Private registry" }, { label: "Repositories" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="name"
        selectionType="single"
        selectedItems={current ? [current] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems[0]?.name ?? null)}
        ariaLabels={{ selectionGroupLabel: "Repository selection", itemSelectionLabel: (_, repo) => `Select ${repo.name}`, tableLabel: "Private repositories" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.repositories.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled disabledReason={NOT_IN_LAB}>
                  View push commands
                </Button>
                <Button disabled={!current} onClick={() => current && onDelete(current.name)}>
                  Delete
                </Button>
                <ButtonDropdown
                  disabled={!current}
                  items={[
                    { id: "edit", text: "Edit" },
                    { id: "permissions", text: "Permissions", disabled: true, disabledReason: NOT_IN_LAB },
                    { id: "lifecycle", text: "Lifecycle Policies", disabled: true, disabledReason: NOT_IN_LAB },
                  ]}
                  onItemClick={({ detail }) => detail.id === "edit" && current && onEdit(current.name)}
                >
                  Actions
                </ButtonDropdown>
                <Button variant="primary" onClick={onCreate}>
                  Create repository
                </Button>
              </SpaceBetween>
            }
          >
            Private repositories
          </Header>
        }
        filter={
          <TextFilter filteringText={query} onChange={({ detail }) => setQuery(detail.filteringText)} filteringPlaceholder="Find repositories" filteringAriaLabel="Find repositories" />
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Repository name",
            isRowHeader: true,
            cell: (repo) => (
              <Button variant="inline-link" onClick={() => onOpen(repo.name)}>
                {repo.name}
              </Button>
            ),
          },
          {
            id: "uri",
            header: "URI",
            cell: (repo) => (
              <SpaceBetween direction="horizontal" size="xxs" alignItems="center">
                <Copy text={repositoryUri(repo.name)} label="URI" />
                <span>{repositoryUri(repo.name)}</span>
              </SpaceBetween>
            ),
          },
          { id: "created", header: "Created at", cell: (repo) => formatDate(repo.createdAt) },
          { id: "mutability", header: "Tag immutability", cell: (repo) => (repo.tagMutability === "IMMUTABLE" ? "Immutable" : "Mutable") },
          { id: "scan", header: "Scan frequency", cell: (repo) => (repo.scanOnPush ? "Scan on push" : "Manual") },
          { id: "encryption", header: "Encryption type", cell: (repo) => (repo.encryption === "AES256" ? "AES-256" : "AWS KMS") },
        ]}
        empty={
          sim.repositories.length === 0 ? (
            <EmptyState title="No repositories" body="No repositories to display." action={<Button onClick={onCreate}>Create repository</Button>} />
          ) : (
            <EmptyState title="No matches" body={`No repositories match "${query}".`} />
          )
        }
      />
    </ContentLayout>
  );
}

function CreateRepositoryView({ onCancel, onCreate }: { onCancel: () => void; onCreate: (input: CreateRepositoryInput) => string | null }) {
  const [input, setInput] = useState<CreateRepositoryInput>({ name: "", tagMutability: "MUTABLE", scanOnPush: false, encryption: "AES256" });
  const [visibility, setVisibility] = useState("private");
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<CreateRepositoryInput>) => setInput((current) => ({ ...current, ...patch }));
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate(input));
  }
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Container Registry", onClick: onCancel }, { label: "Repositories", onClick: onCancel }, { label: "Create repository" }]} />}
      header={<Header variant="h1">Create repository</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Create" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">General settings</Header>}>
              <SpaceBetween size="l">
                <FormField label="Visibility settings" description="Choose the visibility setting for the repository.">
                  <Tiles
                    ariaLabel="Visibility settings"
                    value={visibility}
                    onChange={({ detail }) => setVisibility(detail.value)}
                    items={[
                      { value: "private", label: "Private", description: "Access is managed by IAM and repository policy permissions." },
                      { value: "public", label: "Public", description: "Publicly visible and accessible for image pulls. Not part of this lab.", disabled: true },
                    ]}
                  />
                </FormField>
                <FormField
                  label="Repository name"
                  description="Provide a concise name. A developer should be able to identify the repository contents by the name."
                  constraintText="2 to 256 characters. Lowercase letters, numbers, hyphens, underscores, periods and forward slashes."
                  errorText={error && /name/i.test(error) ? error : null}
                >
                  <SpaceBetween size="xxs">
                    <Box color="text-body-secondary" fontSize="body-s">
                      {ECR_HOST}/
                    </Box>
                    <Input value={input.name} onChange={({ detail }) => update({ name: detail.value })} placeholder="namespace/repo-name" autoComplete={false} spellcheck={false} ariaLabel="Repository name" />
                  </SpaceBetween>
                </FormField>
                <FormField label="Image tag mutability" description="Immutable tags can't be overwritten by a later push with the same tag.">
                  <RadioGroup
                    ariaLabel="Image tag mutability"
                    value={input.tagMutability}
                    onChange={({ detail }) => update({ tagMutability: detail.value as CreateRepositoryInput["tagMutability"] })}
                    items={[
                      { value: "MUTABLE", label: "Mutable", description: "Image tags can be overwritten." },
                      { value: "IMMUTABLE", label: "Immutable", description: "Image tags can't be overwritten. A push with an existing tag fails." },
                    ]}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" description="Scan on push checks each new image for software vulnerabilities (basic scanning).">Image scan settings</Header>}>
              <Toggle checked={input.scanOnPush} onChange={({ detail }) => update({ scanOnPush: detail.checked })} description="Each image is scanned automatically after it is pushed to this repository.">
                Scan on push
              </Toggle>
            </Container>
            <Container header={<Header variant="h2">Encryption settings</Header>}>
              <FormField label="Encryption configuration" description="The encryption setting can't be changed after the repository is created.">
                <RadioGroup
                  ariaLabel="Encryption configuration"
                  value={input.encryption}
                  onChange={({ detail }) => update({ encryption: detail.value as CreateRepositoryInput["encryption"] })}
                  items={[
                    { value: "AES256", label: "AES-256", description: "Industry standard Advanced Encryption Standard (AES) encryption." },
                    { value: "KMS", label: "AWS KMS", description: "AWS Key Management Service (KMS), with the AWS managed key aws/ecr." },
                  ]}
                />
              </FormField>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function RepositoryView({ sim, name, onBack, onEdit }: { sim: CicdState; name: string; onBack: () => void; onEdit: () => void }) {
  const repo = findRepository(sim, name)!;
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Container Registry", onClick: onBack }, { label: "Repositories", onClick: onBack }, { label: repo.name }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button disabled disabledReason={NOT_IN_LAB}>
                View push commands
              </Button>
              <Button onClick={onEdit}>Edit</Button>
            </SpaceBetween>
          }
        >
          {repo.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">General information</Header>}>
          <Details
            items={[
              { label: "URI", value: <Copy text={repositoryUri(repo.name)} label="URI" /> },
              { label: "Repository URI", value: repositoryUri(repo.name) },
              { label: "ARN", value: repositoryArn(repo.name) },
              { label: "Tag immutability", value: repo.tagMutability === "IMMUTABLE" ? "Immutable" : "Mutable" },
              { label: "Scan on push", value: repo.scanOnPush ? "Enabled" : "Disabled" },
              { label: "Encryption type", value: repo.encryption === "AES256" ? "AES-256" : "AWS KMS" },
            ]}
          />
        </Container>
        <Table
          items={repo.images}
          trackBy="tag"
          ariaLabels={{ tableLabel: "Images" }}
          header={
            <Header counter={`(${repo.images.length})`} description="The team pushed release 1.0.0 from a laptop (simulated). New images come from CodeBuild.">
              Images
            </Header>
          }
          columnDefinitions={[
            { id: "tag", header: "Image tag", isRowHeader: true, cell: (image) => image.tag },
            { id: "type", header: "Artifact type", cell: () => "Image" },
            { id: "pushed", header: "Pushed at", cell: (image) => formatDate(image.pushedAt) },
            { id: "size", header: "Size (MB)", cell: (image) => image.sizeMb.toFixed(2) },
            { id: "uri", header: "Image URI", cell: (image) => <Copy text={`${repositoryUri(repo.name)}:${image.tag}`} label="image URI" /> },
            { id: "digest", header: "Digest", cell: (image) => `${image.digest.slice(0, 19)}…` },
            { id: "pusher", header: "Pushed by", cell: (image) => image.pushedBy },
            {
              id: "scan",
              header: "Vulnerabilities",
              cell: (image) =>
                image.findings ? (
                  <StatusIndicator type={image.findings.critical || image.findings.high ? "warning" : "success"}>
                    {`${image.findings.critical} Critical, ${image.findings.high} High, ${image.findings.medium} Medium, ${image.findings.low} Low`}
                  </StatusIndicator>
                ) : (
                  <StatusIndicator type="stopped">Not scanned</StatusIndicator>
                ),
            },
          ]}
          empty={<EmptyState title="No images" body="No images to display. CodeBuild pushes one when a build succeeds." />}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function EditRepositoryView({ sim, name, onBack, onSave }: { sim: CicdState; name: string; onBack: () => void; onSave: (input: { tagMutability: CreateRepositoryInput["tagMutability"]; scanOnPush: boolean }) => string | null }) {
  const repo = findRepository(sim, name)!;
  const [mutability, setMutability] = useState(repo.tagMutability);
  const [scan, setScan] = useState(repo.scanOnPush);
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSave({ tagMutability: mutability, scanOnPush: scan }));
  }
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Elastic Container Registry", onClick: onBack }, { label: "Repositories", onClick: onBack }, { label: repo.name }, { label: "Edit" }]} />}
      header={<Header variant="h1">Edit repository</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onBack} submitLabel="Save" />}>
          <Container header={<Header variant="h2">General settings</Header>}>
            <SpaceBetween size="l">
              <Details columns={2} items={[{ label: "Repository name", value: repo.name }, { label: "Encryption type", value: repo.encryption === "AES256" ? "AES-256" : "AWS KMS" }]} />
              <FormField label="Image tag mutability">
                <RadioGroup
                  ariaLabel="Image tag mutability"
                  value={mutability}
                  onChange={({ detail }) => setMutability(detail.value as typeof mutability)}
                  items={[
                    { value: "MUTABLE", label: "Mutable", description: "Image tags can be overwritten." },
                    { value: "IMMUTABLE", label: "Immutable", description: "Image tags can't be overwritten. A push with an existing tag fails." },
                  ]}
                />
              </FormField>
              <Toggle checked={scan} onChange={({ detail }) => setScan(detail.checked)} description="Each image is scanned automatically after it is pushed to this repository.">
                Scan on push
              </Toggle>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* CodeBuild                                                              */
/* ---------------------------------------------------------------------- */

const SOURCE_PROVIDERS: SelectProps.Option[] = [
  option("simulated", "Source repository (simulated)"),
  notInLab("codecommit", "AWS CodeCommit"),
  notInLab("s3", "Amazon S3"),
  notInLab("github", "GitHub"),
  notInLab("bitbucket", "Bitbucket"),
  notInLab("gitlab", "GitLab"),
];

function BuildspecCheck({ checked, onValidate }: { checked: boolean; onValidate: () => void }) {
  return (
    <SpaceBetween size="s">
      <ExpandableSection headerText="buildspec.yml in booking-web (main)" defaultExpanded={false}>
        <Textarea value={REPO_FILES.find((file) => file.path === "buildspec.yml")!.content!} readOnly rows={24} ariaLabel="buildspec.yml" />
      </ExpandableSection>
      <Box>
        <Button onClick={onValidate}>Validate buildspec</Button>
      </Box>
      {checked && (
        <Alert type="success" header="buildspec.yml is valid (simulated check)">
          <ul>
            {BUILDSPEC_CHECKS.map((check) => (
              <li key={check.label}>
                <strong>{check.label}.</strong> {check.detail}
              </li>
            ))}
          </ul>
        </Alert>
      )}
    </SpaceBetween>
  );
}

function EnvVarsEditor({ items, onChange }: { items: EnvVar[]; onChange: (items: EnvVar[]) => void }) {
  const update = (index: number, patch: Partial<EnvVar>) => onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  return (
    <AttributeEditor
      items={items}
      addButtonText="Add environment variable"
      removeButtonText="Remove"
      onAddButtonClick={() => onChange([...items, { name: "", value: "" }])}
      onRemoveButtonClick={({ detail }) => onChange(items.filter((_, index) => index !== detail.itemIndex))}
      empty="No environment variables."
      definition={[
        {
          label: "Name",
          control: (item: EnvVar, index: number) => <Input ariaLabel={`Name ${index + 1}`} value={item.name} onChange={({ detail }) => update(index, { name: detail.value })} autoComplete={false} spellcheck={false} />,
        },
        {
          label: "Value",
          control: (item: EnvVar, index: number) => <Input ariaLabel={`Value ${index + 1}`} value={item.value} onChange={({ detail }) => update(index, { value: detail.value })} autoComplete={false} spellcheck={false} />,
        },
        { label: "Type", control: () => <Select ariaLabel="Type" selectedOption={option("PLAINTEXT", "Plaintext")} options={[option("PLAINTEXT", "Plaintext")]} disabled /> },
      ]}
    />
  );
}

const ECR_PERMISSIONS_LABEL = "Add ECR push permissions (AmazonEC2ContainerRegistryPowerUser) to the service role (simulated IAM step)";
const PRIVILEGED_LABEL = "Enable this flag if you want to build Docker images or want your builds to get elevated privileges";

function ProjectsView({
  sim,
  onCreate,
  onOpen,
  onStart,
  onDelete,
}: {
  sim: CicdState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onStart: (name: string) => void;
  onDelete: (name: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const current = selected ? findProject(sim, selected) : undefined;
  const lastBuild = (name: string) => sim.builds.find((build) => build.project === name);
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Developer Tools" }, { label: "CodeBuild" }, { label: "Build projects" }]} />}>
      <Table
        variant="full-page"
        items={sim.projects}
        trackBy="name"
        selectionType="single"
        selectedItems={current ? [current] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems[0]?.name ?? null)}
        ariaLabels={{ selectionGroupLabel: "Project selection", itemSelectionLabel: (_, project) => `Select ${project.name}`, tableLabel: "Build projects" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.projects.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <ButtonDropdown
                  disabled={!current}
                  items={[
                    { id: "start", text: "Start build" },
                    { id: "delete", text: "Delete" },
                  ]}
                  onItemClick={({ detail }) => {
                    if (!current) return;
                    if (detail.id === "start") onStart(current.name);
                    if (detail.id === "delete") onDelete(current.name);
                  }}
                >
                  Actions
                </ButtonDropdown>
                <Button variant="primary" onClick={onCreate}>
                  Create build project
                </Button>
              </SpaceBetween>
            }
          >
            Build projects
          </Header>
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (project) => (
              <Button variant="inline-link" onClick={() => onOpen(project.name)}>
                {project.name}
              </Button>
            ),
          },
          { id: "source", header: "Source provider", cell: () => "Source repository (simulated)" },
          { id: "repo", header: "Repository", cell: (project) => project.sourceRepo },
          {
            id: "status",
            header: "Latest build status",
            cell: (project) => {
              const build = lastBuild(project.name);
              return build ? <Indicator value={BUILD_STATUS[build.status]} /> : "-";
            },
          },
          { id: "description", header: "Description", cell: (project) => project.description || "-" },
        ]}
        empty={<EmptyState title="No build projects" body="You don't have any build projects in this Region." action={<Button onClick={onCreate}>Create build project</Button>} />}
      />
    </ContentLayout>
  );
}

function CreateProjectView({
  sim,
  onCancel,
  onValidate,
  onCreate,
}: {
  sim: CicdState;
  onCancel: () => void;
  onValidate: () => void;
  onCreate: (input: CreateBuildProjectInput) => string | null;
}) {
  const [input, setInput] = useState<CreateBuildProjectInput>({
    name: "",
    description: "",
    sourceRepo: "",
    sourceBranch: "main",
    os: "Amazon Linux",
    privileged: false,
    ecrPermissions: false,
    envVars: [],
    buildspecName: "",
  });
  const [provider, setProvider] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<CreateBuildProjectInput>) => setInput((current) => ({ ...current, ...patch }));
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!provider) {
      setError("Choose a source provider.");
      return;
    }
    setError(onCreate(input));
  }
  const roleName = codebuildRoleName(input.name.trim() || "<project-name>");
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Developer Tools", onClick: onCancel }, { label: "CodeBuild", onClick: onCancel }, { label: "Build projects", onClick: onCancel }, { label: "Create build project" }]} />}
      header={<Header variant="h1">Create build project</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Create build project" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Project configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="Project name" constraintText="A project name must be 2 to 255 characters. It can include the letters A-Z and a-z, the numbers 0-9, and the special characters - and _.">
                  <Input value={input.name} onChange={({ detail }) => update({ name: detail.value })} autoComplete={false} spellcheck={false} />
                </FormField>
                <FormField label="Description - optional">
                  <Input value={input.description} onChange={({ detail }) => update({ description: detail.value })} />
                </FormField>
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2">Source</Header>}>
              <SpaceBetween size="l">
                <FormField label="Source provider">
                  <Select
                    selectedOption={SOURCE_PROVIDERS.find((entry) => entry.value === provider) ?? null}
                    onChange={({ detail }) => setProvider(detail.selectedOption.value ?? null)}
                    options={SOURCE_PROVIDERS}
                    placeholder="Choose a source provider"
                  />
                </FormField>
                {provider && (
                  <>
                    <FormField label="Repository" description="The simulated Git repository that holds the team's code.">
                      <Select
                        selectedOption={input.sourceRepo ? option(input.sourceRepo) : null}
                        onChange={({ detail }) => update({ sourceRepo: detail.selectedOption.value ?? "" })}
                        options={[option(sim.source.name)]}
                        placeholder="Choose a repository"
                      />
                    </FormField>
                    <FormField label="Branch" description="The branch CodeBuild checks out when you start a build here. Pipelines pass their own commit.">
                      <Input value={input.sourceBranch} onChange={({ detail }) => update({ sourceBranch: detail.value })} />
                    </FormField>
                  </>
                )}
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2">Environment</Header>}>
              <SpaceBetween size="l">
                <FormField label="Provisioning model">
                  <RadioGroup
                    value="on-demand"
                    items={[
                      { value: "on-demand", label: "On-demand", description: "Automatically provision build infrastructure in response to new builds." },
                      { value: "fleet", label: "Reserved capacity", description: NOT_IN_LAB, disabled: true },
                    ]}
                  />
                </FormField>
                <FormField label="Environment image">
                  <RadioGroup
                    value="managed"
                    items={[
                      { value: "managed", label: "Managed image", description: "Use an image managed by AWS CodeBuild." },
                      { value: "custom", label: "Custom image", description: NOT_IN_LAB, disabled: true },
                    ]}
                  />
                </FormField>
                <FormField label="Compute">
                  <RadioGroup
                    value="ec2"
                    items={[
                      { value: "ec2", label: "EC2", description: "Optimized for flexibility during action runs. Supports Docker builds." },
                      { value: "lambda", label: "Lambda", description: "Can't build Docker images. Not part of this lab.", disabled: true },
                    ]}
                  />
                </FormField>
                <FormField label="Operating system">
                  <Select
                    selectedOption={option(input.os)}
                    onChange={({ detail }) => update({ os: detail.selectedOption.value as BuildOs })}
                    options={[option("Amazon Linux"), option("Ubuntu"), notInLab("Windows Server 2022")]}
                  />
                </FormField>
                <Details
                  columns={3}
                  items={[
                    { label: "Runtime(s)", value: "Standard" },
                    { label: "Image", value: input.os === "Amazon Linux" ? "aws/codebuild/amazonlinux-x86_64-standard:5.0" : "aws/codebuild/standard:7.0" },
                    { label: "Image version", value: "Always use the latest image for this runtime version" },
                  ]}
                />
                <FormField label="Privileged">
                  <Checkbox checked={input.privileged} onChange={({ detail }) => update({ privileged: detail.checked })}>
                    {PRIVILEGED_LABEL}
                  </Checkbox>
                </FormField>
                <FormField label="Service role">
                  <RadioGroup
                    value="new"
                    items={[
                      { value: "new", label: "New service role", description: "Create a service role in your account" },
                      { value: "existing", label: "Existing service role", description: NOT_IN_LAB, disabled: true },
                    ]}
                  />
                </FormField>
                <FormField label="Role name" description="CodeBuild creates this role with permissions for CloudWatch Logs and the build's source and artifacts.">
                  <Input value={roleName} readOnly ariaLabel="Role name" />
                </FormField>
                <Checkbox checked={input.ecrPermissions} onChange={({ detail }) => update({ ecrPermissions: detail.checked })}>
                  {ECR_PERMISSIONS_LABEL}
                </Checkbox>
                <ExpandableSection headerText="Additional configuration" variant="footer">
                  <SpaceBetween size="l">
                    <Details columns={2} items={[{ label: "Timeout", value: "1 Hours 0 Minutes" }, { label: "Compute", value: "3 GB memory, 2 vCPUs" }]} />
                    <FormField label="Environment variables" description="Build commands read these as $NAME.">
                      <EnvVarsEditor items={input.envVars} onChange={(envVars) => update({ envVars })} />
                    </FormField>
                  </SpaceBetween>
                </ExpandableSection>
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2">Buildspec</Header>}>
              <SpaceBetween size="l">
                <FormField label="Build specifications">
                  <Tiles
                    ariaLabel="Build specifications"
                    value="file"
                    items={[
                      { value: "commands", label: "Insert build commands", description: "Not part of this lab: the repository already has a buildspec.", disabled: true },
                      { value: "file", label: "Use a buildspec file", description: "Store build commands in a YAML-formatted buildspec file" },
                    ]}
                  />
                </FormField>
                <FormField label="Buildspec name - optional" description="By default, CodeBuild looks for a file named buildspec.yml in the source code root directory.">
                  <Input value={input.buildspecName} onChange={({ detail }) => update({ buildspecName: detail.value })} placeholder="buildspec.yml" />
                </FormField>
                <BuildspecCheck checked={sim.buildspecChecked} onValidate={onValidate} />
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2">Artifacts</Header>}>
              <FormField label="Type" description="When this project runs in CodePipeline, the pipeline stores imagedefinitions.json for the deploy stage.">
                <Select selectedOption={option("none", "No artifacts")} options={[option("none", "No artifacts")]} disabled />
              </FormField>
            </Container>
            <Container header={<Header variant="h2">Logs</Header>}>
              <Checkbox checked disabled description="Build logs are uploaded to the log group /aws/codebuild/<project-name>.">
                CloudWatch logs - optional
              </Checkbox>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function BuildsTable({ builds, onOpen, title = "Build history", variant }: { builds: Build[]; onOpen: (id: string) => void; title?: string; variant?: "full-page" }) {
  return (
    <Table
      variant={variant}
      items={builds}
      trackBy="id"
      ariaLabels={{ tableLabel: title }}
      header={
        <Header variant={variant ? "awsui-h1-sticky" : "h2"} counter={`(${builds.length})`}>
          {title}
        </Header>
      }
      columnDefinitions={[
        {
          id: "run",
          header: "Build run",
          isRowHeader: true,
          cell: (build) => (
            <Button variant="inline-link" onClick={() => onOpen(build.id)}>
              {`${build.project}:${build.id.slice(build.project.length + 1, build.project.length + 9)}`}
            </Button>
          ),
        },
        { id: "status", header: "Status", cell: (build) => <Indicator value={BUILD_STATUS[build.status]} /> },
        { id: "number", header: "Build number", cell: (build) => String(build.number) },
        { id: "source", header: "Source version", cell: (build) => `${shortSha(build.commitSha)} (${build.commitMessage})` },
        { id: "submitter", header: "Submitter", cell: (build) => (build.initiator === "learner" ? "sandbox-learner" : build.initiator) },
        { id: "duration", header: "Duration", cell: (build) => `${build.durationSec} seconds` },
        { id: "completed", header: "Completed", cell: (build) => formatDate(build.startedAt) },
      ]}
      empty={<EmptyState title="No builds" body="No builds have run yet." />}
    />
  );
}

function ProjectView({
  sim,
  project,
  tab,
  onTab,
  onBack,
  onStart,
  onEditEnv,
  onOpenBuild,
  onValidate,
  onDelete,
}: {
  sim: CicdState;
  project: BuildProject;
  tab: ProjectTab;
  onTab: (tab: ProjectTab) => void;
  onBack: () => void;
  onStart: () => void;
  onEditEnv: () => void;
  onOpenBuild: (id: string) => void;
  onValidate: () => void;
  onDelete: () => void;
}) {
  const builds = sim.builds.filter((build) => build.project === project.name);
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Developer Tools", onClick: onBack }, { label: "CodeBuild", onClick: onBack }, { label: "Build projects", onClick: onBack }, { label: project.name }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <ButtonDropdown
                items={[
                  { id: "delete", text: "Delete" },
                  { id: "clone", text: "Clone", disabled: true, disabledReason: NOT_IN_LAB },
                ]}
                onItemClick={({ detail }) => detail.id === "delete" && onDelete()}
              >
                Actions
              </ButtonDropdown>
              <ButtonDropdown
                items={[
                  { id: "config", text: "Project configuration", disabled: true, disabledReason: NOT_IN_LAB },
                  { id: "source", text: "Source", disabled: true, disabledReason: NOT_IN_LAB },
                  { id: "environment", text: "Environment" },
                  { id: "buildspec", text: "Buildspec", disabled: true, disabledReason: NOT_IN_LAB },
                  { id: "artifacts", text: "Artifacts", disabled: true, disabledReason: NOT_IN_LAB },
                  { id: "logs", text: "Logs", disabled: true, disabledReason: NOT_IN_LAB },
                ]}
                onItemClick={({ detail }) => detail.id === "environment" && onEditEnv()}
              >
                Edit
              </ButtonDropdown>
              <Button variant="primary" onClick={onStart}>
                Start build
              </Button>
            </SpaceBetween>
          }
        >
          {project.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Configuration</Header>}>
          <Details
            columns={4}
            items={[
              { label: "Source provider", value: "Source repository (simulated)" },
              { label: "Repository", value: `${project.sourceRepo} (${project.sourceBranch})` },
              { label: "Service role", value: project.roleName },
              { label: "Privileged mode", value: project.privileged ? "Enabled" : "Disabled" },
            ]}
          />
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as ProjectTab)}
          ariaLabel="Build project details"
          tabs={[
            { id: "history", label: "Build history", content: <BuildsTable builds={builds} onOpen={onOpenBuild} /> },
            {
              id: "details",
              label: "Project details",
              content: (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Project configuration</Header>}>
                    <Details items={[{ label: "Name", value: project.name }, { label: "ARN", value: projectArn(project.name) }, { label: "Description", value: project.description || "-" }]} />
                  </Container>
                  <Container header={<Header variant="h2" actions={<Button onClick={onEditEnv}>Edit</Button>}>Environment</Header>}>
                    <SpaceBetween size="l">
                      <Details
                        items={[
                          { label: "Image", value: project.image },
                          { label: "Operating system", value: project.os },
                          { label: "Privileged", value: project.privileged ? "True" : "False" },
                          { label: "Service role", value: project.roleName },
                          { label: "ECR push permissions", value: project.ecrPermissions ? "AmazonEC2ContainerRegistryPowerUser attached" : "None" },
                          { label: "Compute", value: "3 GB memory, 2 vCPUs" },
                        ]}
                      />
                      <Table
                        items={project.envVars}
                        trackBy="name"
                        ariaLabels={{ tableLabel: "Environment variables" }}
                        header={<Header variant="h3">Environment variables</Header>}
                        columnDefinitions={[
                          { id: "name", header: "Name", isRowHeader: true, cell: (entry) => entry.name },
                          { id: "value", header: "Value", cell: (entry) => entry.value },
                          { id: "type", header: "Type", cell: () => "Plaintext" },
                        ]}
                        empty={<EmptyState title="No environment variables" body="This project has no environment variables." />}
                      />
                    </SpaceBetween>
                  </Container>
                </SpaceBetween>
              ),
            },
            {
              id: "buildspec",
              label: "Buildspec",
              content: (
                <Container header={<Header variant="h2" description={`CodeBuild uses ${project.buildspecName || "buildspec.yml"} from the ${project.sourceRepo} repository.`}>Buildspec</Header>}>
                  <BuildspecCheck checked={sim.buildspecChecked} onValidate={onValidate} />
                </Container>
              ),
            },
            { id: "triggers", label: "Build triggers", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "metrics", label: "Metrics", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function EditEnvironmentView({
  project,
  onBack,
  onCancel,
  onSave,
}: {
  project: BuildProject;
  onBack: () => void;
  onCancel: () => void;
  onSave: (input: { privileged: boolean; ecrPermissions: boolean; envVars: EnvVar[] }) => string | null;
}) {
  const [privileged, setPrivileged] = useState(project.privileged);
  const [ecr, setEcr] = useState(project.ecrPermissions);
  const [envVars, setEnvVars] = useState(project.envVars);
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSave({ privileged, ecrPermissions: ecr, envVars }));
  }
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Developer Tools", onClick: onBack }, { label: "CodeBuild", onClick: onBack }, { label: "Build projects", onClick: onBack }, { label: project.name, onClick: onCancel }, { label: "Edit environment" }]} />}
      header={<Header variant="h1">Edit Environment</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Update environment" />}>
          <Container header={<Header variant="h2">Environment</Header>}>
            <SpaceBetween size="l">
              <Details columns={2} items={[{ label: "Image", value: project.image }, { label: "Service role", value: project.roleName }]} />
              <FormField label="Privileged">
                <Checkbox checked={privileged} onChange={({ detail }) => setPrivileged(detail.checked)}>
                  {PRIVILEGED_LABEL}
                </Checkbox>
              </FormField>
              <Checkbox checked={ecr} onChange={({ detail }) => setEcr(detail.checked)}>
                {ECR_PERMISSIONS_LABEL}
              </Checkbox>
              <FormField label="Environment variables" description="Build commands read these as $NAME.">
                <EnvVarsEditor items={envVars} onChange={setEnvVars} />
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function BuildHistoryView({ sim, onOpen }: { sim: CicdState; onOpen: (id: string) => void }) {
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Developer Tools" }, { label: "CodeBuild" }, { label: "Build history" }]} />}>
      <BuildsTable builds={sim.builds} onOpen={onOpen} variant="full-page" />
    </ContentLayout>
  );
}

function BuildView({ build, onProjects, onProject }: { build: Build; onProjects: () => void; onProject: () => void }) {
  const [tab, setTab] = useState("logs");
  const short = `${build.project}:${build.id.slice(build.project.length + 1, build.project.length + 9)}`;
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs items={[{ label: "Developer Tools", onClick: onProjects }, { label: "CodeBuild", onClick: onProjects }, { label: "Build projects", onClick: onProjects }, { label: build.project, onClick: onProject }, { label: short }]} />
      }
      header={<Header variant="h1">{short}</Header>}
    >
      <SpaceBetween size="l">
        {build.hint && (
          <Alert type={build.testsFailed ? "warning" : "error"} header={build.testsFailed ? "A unit test failed, so the image wasn't built" : "Why this build failed"}>
            {build.hint}
          </Alert>
        )}
        <Container header={<Header variant="h2">Build status</Header>}>
          <Details
            columns={4}
            items={[
              { label: "Status", value: <Indicator value={BUILD_STATUS[build.status]} /> },
              { label: "Initiator", value: build.initiator === "learner" ? "sandbox-learner" : build.initiator },
              { label: "Build number", value: String(build.number) },
              { label: "Source version", value: `${shortSha(build.commitSha)}: ${build.commitMessage}` },
              { label: "Build ARN", value: `arn:aws:codebuild:us-east-1:123456789012:build/${build.id}` },
              { label: "Started", value: formatDate(build.startedAt) },
              { label: "Duration", value: `${build.durationSec} seconds` },
              { label: "Image pushed", value: build.imageUri ?? "None" },
            ]}
          />
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          ariaLabel="Build details"
          tabs={[
            {
              id: "logs",
              label: "Build logs",
              content: (
                <Container header={<Header variant="h2" description={`Showing the last ${build.logs.length} lines of the build log.`}>Build logs</Header>}>
                  <Textarea value={build.logs.join("\n")} readOnly rows={22} ariaLabel="Build logs" />
                </Container>
              ),
            },
            {
              id: "phases",
              label: "Phase details",
              content: (
                <Table
                  items={build.phases}
                  trackBy="name"
                  ariaLabels={{ tableLabel: "Phase details" }}
                  columnDefinitions={[
                    { id: "name", header: "Name", isRowHeader: true, cell: (phase) => phase.name },
                    {
                      id: "status",
                      header: "Status",
                      cell: (phase) =>
                        phase.status === "NOT_RUN" ? (
                          <StatusIndicator type="stopped">Not run</StatusIndicator>
                        ) : (
                          <Indicator value={BUILD_STATUS[phase.status]} />
                        ),
                    },
                    { id: "duration", header: "Duration", cell: (phase) => (phase.status === "NOT_RUN" ? "-" : `${phase.durationSec} secs`) },
                    { id: "context", header: "Context", cell: (phase) => phase.context ?? "-" },
                  ]}
                />
              ),
            },
            { id: "reports", label: "Reports", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "env", label: "Environment variables", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Elastic Container Service                                              */
/* ---------------------------------------------------------------------- */

const ecsCrumbs = (onClusters: () => void, ...rest: Array<{ label: string; onClick?: () => void }>) => (
  <Crumbs items={[{ label: "Amazon Elastic Container Service", onClick: onClusters }, ...rest]} />
);

function ClustersView({ sim, onCreate, onOpen }: { sim: CicdState; onCreate: () => void; onOpen: (name: string) => void }) {
  return (
    <ContentLayout breadcrumbs={ecsCrumbs(() => undefined, { label: "Clusters" })}>
      <Table
        variant="full-page"
        items={sim.clusters}
        trackBy="name"
        ariaLabels={{ tableLabel: "Clusters" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.clusters.length})`}
            info={info}
            actions={
              <Button variant="primary" onClick={onCreate}>
                Create cluster
              </Button>
            }
          >
            Clusters
          </Header>
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Cluster",
            isRowHeader: true,
            cell: (cluster) => (
              <Button variant="inline-link" onClick={() => onOpen(cluster.name)}>
                {cluster.name}
              </Button>
            ),
          },
          { id: "services", header: "Services", cell: (cluster) => String(clusterServices(sim, cluster.name).length) },
          {
            id: "tasks",
            header: "Tasks",
            cell: (cluster) => {
              const services = clusterServices(sim, cluster.name);
              const pending = services.reduce((sum, service) => sum + pendingCount(service), 0);
              const running = services.reduce((sum, service) => sum + runningCount(service), 0);
              return `${pending} Pending | ${running} Running`;
            },
          },
          { id: "instances", header: "Container instances", cell: () => "0 EC2" },
          { id: "monitoring", header: "CloudWatch monitoring", cell: (cluster) => (cluster.containerInsights ? "Container Insights" : "Default") },
          { id: "provider", header: "Capacity provider strategy", cell: () => "No default found" },
        ]}
        empty={<EmptyState title="No clusters" body="No clusters to display." action={<Button onClick={onCreate}>Create cluster</Button>} />}
      />
    </ContentLayout>
  );
}

function CreateClusterView({ onCancel, onCreate }: { onCancel: () => void; onCreate: (input: { name: string; containerInsights: boolean }) => string | null }) {
  const [name, setName] = useState("");
  const [insights, setInsights] = useState(false);
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ name, containerInsights: insights }));
  }
  return (
    <ContentLayout breadcrumbs={ecsCrumbs(onCancel, { label: "Clusters", onClick: onCancel }, { label: "Create cluster" })} header={<Header variant="h1">Create cluster</Header>}>
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Create" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Cluster configuration</Header>}>
              <FormField label="Cluster name" constraintText="Up to 255 letters (uppercase and lowercase), numbers, hyphens and underscores.">
                <Input value={name} onChange={({ detail }) => setName(detail.value)} autoComplete={false} spellcheck={false} />
              </FormField>
            </Container>
            <Container header={<Header variant="h2" description="Your cluster is automatically configured for AWS Fargate (serverless) with two capacity providers.">Infrastructure</Header>}>
              <SpaceBetween size="s">
                <Checkbox checked disabled description="Pay as you go. Use if you have tiny, batch, or burst workloads or for zero maintenance overhead.">
                  AWS Fargate (serverless)
                </Checkbox>
                <Checkbox checked={false} disabled description="Not part of this lab.">
                  Amazon EC2 instances
                </Checkbox>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Monitoring - optional</Header>}>
              <Toggle checked={insights} onChange={({ detail }) => setInsights(detail.checked)} description="CloudWatch automatically collects metrics for the cluster's tasks and services.">
                Use Container Insights
              </Toggle>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function TasksTable({ tasks, title, onRefresh }: { tasks: EcsService["tasks"]; title: string; onRefresh: () => void }) {
  return (
    <Table
      items={tasks}
      trackBy="id"
      ariaLabels={{ tableLabel: title }}
      header={
        <Header counter={`(${tasks.length})`} actions={<Button iconName="refresh" onClick={onRefresh}>Refresh</Button>}>
          {title}
        </Header>
      }
      columnDefinitions={[
        { id: "id", header: "Task", isRowHeader: true, cell: (task) => task.id },
        { id: "status", header: "Last status", cell: (task) => <Indicator value={TASK_STATUS[task.status]} /> },
        { id: "desired", header: "Desired status", cell: (task) => (task.status === "STOPPED" ? "Stopped" : "Running") },
        { id: "td", header: "Task definition", cell: (task) => task.taskDefinition },
        { id: "az", header: "Availability Zone", cell: (task) => task.az },
        { id: "launch", header: "Launch type", cell: () => "FARGATE" },
        { id: "reason", header: "Stopped reason", cell: (task) => task.stoppedReason ?? "-" },
      ]}
      empty={<EmptyState title="No tasks" body="No tasks to display." />}
    />
  );
}

function ClusterView({
  sim,
  name,
  tab,
  onTab,
  onClusters,
  onCreateService,
  onOpenService,
  onRefresh,
}: {
  sim: CicdState;
  name: string;
  tab: ClusterTab;
  onTab: (tab: ClusterTab) => void;
  onClusters: () => void;
  onCreateService: () => void;
  onOpenService: (name: string) => void;
  onRefresh: () => void;
}) {
  const cluster = findCluster(sim, name)!;
  const services = clusterServices(sim, name);
  const tasks = services.flatMap((service) => service.tasks);
  return (
    <ContentLayout
      breadcrumbs={ecsCrumbs(onClusters, { label: "Clusters", onClick: onClusters }, { label: cluster.name })}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button disabled disabledReason={NOT_IN_LAB}>
                Delete cluster
              </Button>
              <Button disabled disabledReason={NOT_IN_LAB}>
                Update cluster
              </Button>
            </SpaceBetween>
          }
        >
          {cluster.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Cluster overview</Header>}>
          <ColumnLayout columns={4} variant="text-grid">
            <Details columns={1} items={[{ label: "ARN", value: clusterArn(cluster.name) }]} />
            <Details columns={1} items={[{ label: "Status", value: <StatusIndicator type="success">Active</StatusIndicator> }]} />
            <Details columns={1} items={[{ label: "Services", value: `${services.length} Active` }]} />
            <Details
              columns={1}
              items={[{ label: "Tasks", value: `${tasks.filter((task) => task.status === "PROVISIONING").length} Pending | ${tasks.filter((task) => task.status === "RUNNING").length} Running` }]}
            />
          </ColumnLayout>
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as ClusterTab)}
          ariaLabel="Cluster details"
          tabs={[
            {
              id: "services",
              label: "Services",
              content: (
                <Table
                  items={services}
                  trackBy="name"
                  ariaLabels={{ tableLabel: "Services" }}
                  header={
                    <Header
                      counter={`(${services.length})`}
                      actions={
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button iconName="refresh" ariaLabel="Refresh services" onClick={onRefresh} />
                          <Button disabled disabledReason={NOT_IN_LAB}>
                            Delete service
                          </Button>
                          <Button variant="primary" onClick={onCreateService}>
                            Create
                          </Button>
                        </SpaceBetween>
                      }
                    >
                      Services
                    </Header>
                  }
                  columnDefinitions={[
                    {
                      id: "name",
                      header: "Service name",
                      isRowHeader: true,
                      cell: (service) => (
                        <Button variant="inline-link" onClick={() => onOpenService(service.name)}>
                          {service.name}
                        </Button>
                      ),
                    },
                    { id: "status", header: "Status", cell: () => <StatusIndicator type="success">Active</StatusIndicator> },
                    {
                      id: "deployment",
                      header: "Deployments and tasks",
                      cell: (service) => `${runningCount(service)}/${service.desired} Tasks running`,
                    },
                    { id: "td", header: "Task definition", cell: (service) => service.taskDefinition },
                    { id: "launch", header: "Launch type", cell: () => "FARGATE" },
                  ]}
                  empty={<EmptyState title="No services" body="No services to display." action={<Button onClick={onCreateService}>Create service</Button>} />}
                />
              ),
            },
            { id: "tasks", label: "Tasks", content: <TasksTable tasks={tasks} title="Tasks" onRefresh={onRefresh} /> },
            { id: "infrastructure", label: "Infrastructure", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "metrics", label: "Metrics", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "scheduled", label: "Scheduled tasks", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "tags", label: "Tags", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

const SUBNET_OPTIONS = DEFAULT_SUBNETS.map((subnet) => option(subnet.id, subnet.id, { description: `${subnet.az} · default subnet` }));

function DeploymentFailureDetection({
  circuitBreaker,
  rollback,
  onChange,
}: {
  circuitBreaker: boolean;
  rollback: boolean;
  onChange: (value: { circuitBreaker: boolean; rollback: boolean }) => void;
}) {
  return (
    <SpaceBetween size="xs">
      <Header variant="h3" description="Amazon ECS stops a deployment whose tasks keep failing to start.">
        Deployment failure detection
      </Header>
      <SpaceBetween size="xs">
        <Checkbox checked={circuitBreaker} onChange={({ detail }) => onChange({ circuitBreaker: detail.checked, rollback: detail.checked && rollback })}>
          Use the Amazon ECS deployment circuit breaker
        </Checkbox>
        <Checkbox checked={rollback} disabled={!circuitBreaker} onChange={({ detail }) => onChange({ circuitBreaker, rollback: detail.checked })}>
          Rollback on failures
        </Checkbox>
      </SpaceBetween>
    </SpaceBetween>
  );
}

function CreateServiceView({
  sim,
  cluster,
  onClusters,
  onCancel,
  onCreate,
}: {
  sim: CicdState;
  cluster: string;
  onClusters: () => void;
  onCancel: () => void;
  onCreate: (input: CreateServiceInput) => string | null;
}) {
  const [input, setInput] = useState<CreateServiceInput>({
    cluster,
    computeOption: "capacity-provider",
    launchType: "FARGATE",
    taskDefinition: "",
    name: "",
    desired: 1,
    circuitBreaker: false,
    rollback: false,
    minHealthyPercent: 100,
    maxPercent: 200,
    subnets: DEFAULT_SUBNETS.map((subnet) => subnet.id),
    publicIp: true,
  });
  const [family, setFamily] = useState("");
  const [revision, setRevision] = useState("");
  const [desired, setDesired] = useState("1");
  const [minHealthy, setMinHealthy] = useState("100");
  const [max, setMax] = useState("200");
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<CreateServiceInput>) => setInput((current) => ({ ...current, ...patch }));
  const revisions = family ? familyRevisions(sim, family) : [];
  function submit(event: FormEvent) {
    event.preventDefault();
    const latest = revisions[0];
    const td = revision ? `${family}:${revision}` : latest ? tdName(latest) : "";
    setError(
      onCreate({ ...input, taskDefinition: td, desired: Number(desired), minHealthyPercent: Number(minHealthy), maxPercent: Number(max) }),
    );
  }
  return (
    <ContentLayout
      breadcrumbs={ecsCrumbs(onClusters, { label: "Clusters", onClick: onClusters }, { label: cluster, onClick: onCancel }, { label: "Create service" })}
      header={<Header variant="h1">Create service</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Create" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Environment</Header>}>
              <SpaceBetween size="l">
                <FormField label="Existing cluster">
                  <Select selectedOption={option(cluster)} options={[option(cluster)]} disabled />
                </FormField>
                <FormField label="Compute options" description="To ensure task distribution across your compute types, use appropriate compute options.">
                  <RadioGroup
                    ariaLabel="Compute options"
                    value={input.computeOption}
                    onChange={({ detail }) => update({ computeOption: detail.value as CreateServiceInput["computeOption"] })}
                    items={[
                      { value: "capacity-provider", label: "Capacity provider strategy", description: "Specify a launch strategy to distribute your tasks across one or more capacity providers." },
                      { value: "launch-type", label: "Launch type", description: "Launch tasks directly without the use of a capacity provider strategy." },
                    ]}
                  />
                </FormField>
                {input.computeOption === "launch-type" ? (
                  <FormField label="Launch type">
                    <Select
                      selectedOption={option(input.launchType)}
                      onChange={({ detail }) => update({ launchType: detail.selectedOption.value as CreateServiceInput["launchType"] })}
                      options={[option("FARGATE"), option("EC2"), notInLab("EXTERNAL")]}
                    />
                  </FormField>
                ) : (
                  <Details columns={3} items={[{ label: "Capacity provider", value: "FARGATE" }, { label: "Base", value: "0" }, { label: "Weight", value: "1" }]} />
                )}
                <Details columns={2} items={[{ label: "Platform version", value: "LATEST" }]} />
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2">Deployment configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="Application type">
                  <RadioGroup
                    value="service"
                    items={[
                      { value: "service", label: "Service", description: "Launch a group of tasks handling a long-running computing work that can be stopped and restarted." },
                      { value: "task", label: "Task", description: NOT_IN_LAB, disabled: true },
                    ]}
                  />
                </FormField>
                <ColumnLayout columns={2}>
                  <FormField label="Family" description="Select an existing task definition.">
                    <Select
                      selectedOption={family ? option(family) : null}
                      onChange={({ detail }) => {
                        setFamily(detail.selectedOption.value ?? "");
                        setRevision("");
                      }}
                      options={families(sim).map((entry) => option(entry))}
                      placeholder="Choose a task definition family"
                      empty="No task definitions. Create one in Task definitions first."
                    />
                  </FormField>
                  <FormField label="Revision">
                    <Select
                      selectedOption={revision ? option(revision, `${revision}${revisions[0]?.revision === Number(revision) ? " (LATEST)" : ""}`) : revisions[0] ? option(String(revisions[0].revision), `${revisions[0].revision} (LATEST)`) : null}
                      onChange={({ detail }) => setRevision(detail.selectedOption.value ?? "")}
                      options={revisions.map((td, index) => option(String(td.revision), `${td.revision}${index === 0 ? " (LATEST)" : ""}`))}
                      placeholder="Choose a revision"
                      disabled={!family}
                    />
                  </FormField>
                </ColumnLayout>
                <FormField label="Service name" description="Assign a unique name for this service.">
                  <Input value={input.name} onChange={({ detail }) => update({ name: detail.value })} autoComplete={false} spellcheck={false} />
                </FormField>
                <FormField label="Service type">
                  <RadioGroup
                    value="replica"
                    items={[
                      { value: "replica", label: "Replica", description: "Place and maintain a desired number of tasks across your cluster." },
                      { value: "daemon", label: "Daemon", description: "Not available on Fargate.", disabled: true },
                    ]}
                  />
                </FormField>
                <FormField label="Desired tasks" description="Specify the number of tasks to launch.">
                  <Input type="number" value={desired} onChange={({ detail }) => setDesired(detail.value)} />
                </FormField>
                <ExpandableSection headerText="Deployment options" variant="footer">
                  <SpaceBetween size="l">
                    <FormField label="Deployment type">
                      <Select selectedOption={option("rolling", "Rolling update")} options={[option("rolling", "Rolling update"), notInLab("bluegreen", "Blue/green deployment (powered by AWS CodeDeploy)")]} />
                    </FormField>
                    <ColumnLayout columns={2}>
                      <FormField label="Min running tasks %" description="The lower limit on running tasks during a deployment, as a percent of desired tasks.">
                        <Input type="number" value={minHealthy} onChange={({ detail }) => setMinHealthy(detail.value)} />
                      </FormField>
                      <FormField label="Max running tasks %" description="The upper limit on running tasks during a deployment, as a percent of desired tasks.">
                        <Input type="number" value={max} onChange={({ detail }) => setMax(detail.value)} />
                      </FormField>
                    </ColumnLayout>
                    <DeploymentFailureDetection circuitBreaker={input.circuitBreaker} rollback={input.rollback} onChange={update} />
                  </SpaceBetween>
                </ExpandableSection>
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2">Networking</Header>}>
              <SpaceBetween size="l">
                <FormField label="VPC">
                  <Select selectedOption={option(DEFAULT_VPC, `${DEFAULT_VPC} (default)`)} options={[option(DEFAULT_VPC, `${DEFAULT_VPC} (default)`)]} />
                </FormField>
                <FormField label="Subnets" description="Tasks are spread across the subnets you choose.">
                  <Multiselect
                    selectedOptions={SUBNET_OPTIONS.filter((entry) => input.subnets.includes(entry.value!))}
                    onChange={({ detail }) => update({ subnets: detail.selectedOptions.map((entry) => entry.value!) })}
                    options={SUBNET_OPTIONS}
                    placeholder="Choose subnets"
                  />
                </FormField>
                <FormField label="Security group">
                  <Select selectedOption={option(DEFAULT_SECURITY_GROUP, `${DEFAULT_SECURITY_GROUP} (default)`)} options={[option(DEFAULT_SECURITY_GROUP, `${DEFAULT_SECURITY_GROUP} (default)`)]} />
                </FormField>
                <Toggle checked={input.publicIp} onChange={({ detail }) => update({ publicIp: detail.checked })} description="The default VPC's subnets are public, so tasks need a public IP to pull images from ECR.">
                  Public IP
                </Toggle>
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2">Load balancing - optional</Header>}>
              <FormField label="Load balancer type" description="This lab runs the service without a load balancer.">
                <Select selectedOption={option("none", "None")} options={[option("none", "None"), notInLab("alb", "Application Load Balancer"), notInLab("nlb", "Network Load Balancer")]} />
              </FormField>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function ServiceView({
  sim,
  service,
  tab,
  onTab,
  onClusters,
  onCluster,
  onUpdate,
  onRefresh,
}: {
  sim: CicdState;
  service: EcsService;
  tab: ServiceTab;
  onTab: (tab: ServiceTab) => void;
  onClusters: () => void;
  onCluster: () => void;
  onUpdate: () => void;
  onRefresh: () => void;
}) {
  const primary = primaryDeployment(service);
  const td = findTaskDefinition(sim, service.taskDefinition);
  const rollout = primary?.rolloutState === "COMPLETED" ? "success" : primary?.rolloutState === "FAILED" ? "error" : "in-progress";
  return (
    <ContentLayout
      breadcrumbs={ecsCrumbs(onClusters, { label: "Clusters", onClick: onClusters }, { label: service.cluster, onClick: onCluster }, { label: "Services" }, { label: service.name })}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" onClick={onRefresh}>
                Refresh
              </Button>
              <Button disabled disabledReason={NOT_IN_LAB}>
                Delete service
              </Button>
              <Button variant="primary" onClick={onUpdate}>
                Update service
              </Button>
            </SpaceBetween>
          }
        >
          {service.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Service overview</Header>}>
          <Details
            columns={4}
            items={[
              { label: "Status", value: <StatusIndicator type="success">Active</StatusIndicator> },
              { label: "Tasks", value: `${runningCount(service)}/${service.desired} running${pendingCount(service) ? `, ${pendingCount(service)} provisioning` : ""}` },
              { label: "Task definition: revision", value: service.taskDefinition },
              { label: "Image", value: td ? td.container.image : "-" },
              {
                label: "Last deployment",
                value: primary ? <StatusIndicator type={rollout}>{primary.rolloutState === "IN_PROGRESS" ? "In progress" : primary.rolloutState === "COMPLETED" ? "Completed" : "Failed"}</StatusIndicator> : "-",
              },
              { label: "Deployment circuit breaker", value: service.circuitBreaker ? (service.rollback ? "Enabled with rollback" : "Enabled") : "Disabled" },
              { label: "Launch type", value: "FARGATE" },
              { label: "ARN", value: serviceArn(service.cluster, service.name) },
            ]}
          />
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as ServiceTab)}
          ariaLabel="Service details"
          tabs={[
            { id: "health", label: "Health and metrics", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "tasks", label: "Tasks", content: <TasksTable tasks={service.tasks} title="Tasks" onRefresh={onRefresh} /> },
            { id: "logs", label: "Logs", disabled: true, disabledReason: NOT_IN_LAB },
            {
              id: "deployments",
              label: "Deployments",
              content: (
                <Table
                  items={service.deployments}
                  trackBy="id"
                  ariaLabels={{ tableLabel: "Deployments" }}
                  header={
                    <Header counter={`(${service.deployments.length})`} actions={<Button iconName="refresh" onClick={onRefresh}>Refresh</Button>}>
                      Deployments
                    </Header>
                  }
                  columnDefinitions={[
                    { id: "id", header: "Deployment ID", isRowHeader: true, cell: (deployment) => deployment.id },
                    { id: "status", header: "Status", cell: (deployment) => deployment.status },
                    {
                      id: "rollout",
                      header: "Rollout state",
                      cell: (deployment) => (
                        <StatusIndicator type={deployment.rolloutState === "COMPLETED" ? "success" : deployment.rolloutState === "FAILED" ? "error" : "in-progress"}>
                          {deployment.rolloutState === "IN_PROGRESS" ? "In progress" : deployment.rolloutState === "COMPLETED" ? "Completed" : "Failed"}
                        </StatusIndicator>
                      ),
                    },
                    { id: "td", header: "Task definition", cell: (deployment) => deployment.taskDefinition },
                    { id: "desired", header: "Desired tasks", cell: (deployment) => String(deployment.desired) },
                    { id: "reason", header: "Rollout reason", cell: (deployment) => deployment.rolloutReason },
                    { id: "updated", header: "Updated", cell: (deployment) => formatDate(deployment.updatedAt) },
                  ]}
                />
              ),
            },
            {
              id: "events",
              label: "Events",
              content: (
                <Table
                  items={service.events}
                  trackBy="id"
                  ariaLabels={{ tableLabel: "Events" }}
                  header={<Header counter={`(${service.events.length})`}>Events</Header>}
                  columnDefinitions={[
                    { id: "at", header: "Started at", cell: (event) => formatDate(event.at) },
                    { id: "message", header: "Message", cell: (event) => event.message },
                  ]}
                  empty={<EmptyState title="No events" body="No events yet." />}
                />
              ),
            },
            {
              id: "configuration",
              label: "Configuration and networking",
              content: (
                <Container header={<Header variant="h2">Configuration</Header>}>
                  <Details
                    items={[
                      { label: "Desired tasks", value: String(service.desired) },
                      { label: "Deployment type", value: "Rolling update" },
                      { label: "Min running tasks %", value: String(service.minHealthyPercent) },
                      { label: "Max running tasks %", value: String(service.maxPercent) },
                      { label: "Subnets", value: service.subnets.join(", ") },
                      { label: "Security groups", value: service.securityGroup },
                      { label: "Auto-assign public IP", value: service.publicIp ? "Turned on" : "Turned off" },
                      { label: "Task definition ARN", value: taskDefinitionArn(service.taskDefinition) },
                    ]}
                  />
                </Container>
              ),
            },
            { id: "tags", label: "Tags", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function UpdateServiceView({
  sim,
  service,
  onClusters,
  onCancel,
  onUpdate,
}: {
  sim: CicdState;
  service: EcsService;
  onClusters: () => void;
  onCancel: () => void;
  onUpdate: (input: { taskDefinition: string; desired: number; circuitBreaker: boolean; rollback: boolean }) => string | null;
}) {
  const family = service.taskDefinition.split(":")[0];
  const revisions = familyRevisions(sim, family);
  const [revision, setRevision] = useState(service.taskDefinition.split(":")[1]);
  const [desired, setDesired] = useState(String(service.desired));
  const [detection, setDetection] = useState({ circuitBreaker: service.circuitBreaker, rollback: service.rollback });
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onUpdate({ taskDefinition: `${family}:${revision}`, desired: Number(desired), ...detection }));
  }
  return (
    <ContentLayout
      breadcrumbs={ecsCrumbs(onClusters, { label: "Clusters", onClick: onClusters }, { label: service.cluster, onClick: onCancel }, { label: service.name, onClick: onCancel }, { label: "Update service" })}
      header={<Header variant="h1">Update {service.name}</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Update" />}>
          <Container header={<Header variant="h2" description="Updating the service starts a new rolling deployment.">Deployment configuration</Header>}>
            <SpaceBetween size="l">
              <ColumnLayout columns={2}>
                <FormField label="Family">
                  <Select selectedOption={option(family)} options={[option(family)]} disabled />
                </FormField>
                <FormField label="Revision">
                  <Select
                    selectedOption={option(revision, `${revision}${revisions[0]?.revision === Number(revision) ? " (LATEST)" : ""}`)}
                    onChange={({ detail }) => setRevision(detail.selectedOption.value ?? revision)}
                    options={revisions.map((td, index) => option(String(td.revision), `${td.revision}${index === 0 ? " (LATEST)" : ""}`))}
                  />
                </FormField>
              </ColumnLayout>
              <FormField label="Desired tasks">
                <Input type="number" value={desired} onChange={({ detail }) => setDesired(detail.value)} />
              </FormField>
              <DeploymentFailureDetection circuitBreaker={detection.circuitBreaker} rollback={detection.rollback} onChange={setDetection} />
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function TaskDefinitionsView({ sim, onCreate, onOpen }: { sim: CicdState; onCreate: () => void; onOpen: (family: string) => void }) {
  const rows = families(sim).map((family) => familyRevisions(sim, family)[0]);
  return (
    <ContentLayout breadcrumbs={ecsCrumbs(() => undefined, { label: "Task definitions" })}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="family"
        ariaLabels={{ tableLabel: "Task definitions" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${rows.length})`}
            info={info}
            actions={
              <Button variant="primary" onClick={onCreate}>
                Create new task definition
              </Button>
            }
          >
            Task definitions
          </Header>
        }
        columnDefinitions={[
          {
            id: "family",
            header: "Task definition",
            isRowHeader: true,
            cell: (td) => (
              <Button variant="inline-link" onClick={() => onOpen(td.family)}>
                {td.family}
              </Button>
            ),
          },
          { id: "latest", header: "Latest revision", cell: (td) => tdName(td) },
          { id: "status", header: "Status of last revision", cell: () => <StatusIndicator type="success">ACTIVE</StatusIndicator> },
        ]}
        empty={<EmptyState title="No task definitions" body="No task definitions to display." action={<Button onClick={onCreate}>Create new task definition</Button>} />}
      />
    </ContentLayout>
  );
}

const CPU_OPTIONS = Object.keys(FARGATE_SIZES).map((cpu) => option(cpu, cpuLabel(cpu)));

function BrowseImagesModal({ sim, onClose, onSelect }: { sim: CicdState; onClose: () => void; onSelect: (uri: string) => void }) {
  const [repo, setRepo] = useState(sim.repositories[0]?.name ?? "");
  const images = findRepository(sim, repo)?.images ?? [];
  const [tag, setTag] = useState(images[0]?.tag ?? "");
  return (
    <Modal
      visible
      header="Select Amazon ECR image"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!repo || !tag} onClick={() => onSelect(`${repositoryUri(repo)}:${tag}`)}>
              Select image
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="l">
        <FormField label="Repository">
          <Select
            selectedOption={repo ? option(repo) : null}
            onChange={({ detail }) => {
              const name = detail.selectedOption.value ?? "";
              setRepo(name);
              setTag(findRepository(sim, name)?.images[0]?.tag ?? "");
            }}
            options={sim.repositories.map((entry) => option(entry.name))}
            placeholder="Choose a repository"
            empty="No repositories. Create one in Amazon ECR first."
          />
        </FormField>
        <FormField label="Image tag">
          <Select selectedOption={tag ? option(tag) : null} onChange={({ detail }) => setTag(detail.selectedOption.value ?? "")} options={images.map((image) => option(image.tag))} placeholder="Choose an image tag" empty="No images in this repository." />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

function CreateTaskDefinitionView({ sim, onCancel, onCreate }: { sim: CicdState; onCancel: () => void; onCreate: (input: TaskDefinitionInput) => string | null }) {
  const [input, setInput] = useState<TaskDefinitionInput>({ family: "", cpu: "1024", memory: "3072", containerName: "", image: "", port: 80, executionRole: "new" });
  const [port, setPort] = useState("80");
  const [browsing, setBrowsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<TaskDefinitionInput>) => setInput((current) => ({ ...current, ...patch }));
  const memoryOptions = (FARGATE_SIZES[input.cpu] ?? []).map((memory) => option(memory, memoryLabel(memory)));
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ ...input, port: Number(port), executionRole: EXECUTION_ROLE }));
  }
  return (
    <ContentLayout
      breadcrumbs={ecsCrumbs(onCancel, { label: "Task definitions", onClick: onCancel }, { label: "Create new task definition" })}
      header={<Header variant="h1">Create new task definition</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Create" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Task definition configuration</Header>}>
              <FormField label="Task definition family" description="Specify a unique task definition family name. Using an existing family registers a new revision." constraintText="Up to 255 letters (uppercase and lowercase), numbers, hyphens, and underscores are allowed.">
                <Input value={input.family} onChange={({ detail }) => update({ family: detail.value })} autoComplete={false} spellcheck={false} />
              </FormField>
            </Container>
            <Container header={<Header variant="h2">Infrastructure requirements</Header>}>
              <SpaceBetween size="l">
                <FormField label="Launch type" description="Selection of the launch type will change task definition parameters.">
                  <SpaceBetween size="xs">
                    <Checkbox checked disabled>
                      AWS Fargate
                    </Checkbox>
                    <Checkbox checked={false} disabled description="Not part of this lab.">
                      Amazon EC2 instances
                    </Checkbox>
                  </SpaceBetween>
                </FormField>
                <Details columns={2} items={[{ label: "OS, Architecture, Network mode", value: "Linux/X86_64, awsvpc" }]} />
                <ColumnLayout columns={2}>
                  <FormField label="CPU">
                    <Select
                      selectedOption={option(input.cpu, cpuLabel(input.cpu))}
                      onChange={({ detail }) => {
                        const cpu = detail.selectedOption.value ?? input.cpu;
                        update({ cpu, memory: FARGATE_SIZES[cpu].includes(input.memory) ? input.memory : FARGATE_SIZES[cpu][0] });
                      }}
                      options={CPU_OPTIONS}
                    />
                  </FormField>
                  <FormField label="Memory">
                    <Select selectedOption={option(input.memory, memoryLabel(input.memory))} onChange={({ detail }) => update({ memory: detail.selectedOption.value ?? input.memory })} options={memoryOptions} />
                  </FormField>
                </ColumnLayout>
                <FormField label="Task role - optional" description="The app doesn't call other AWS services, so it needs no task role.">
                  <Select selectedOption={option("none", "None")} options={[option("none", "None")]} />
                </FormField>
                <FormField label="Task execution role" description="Lets the ECS agent pull the image from ECR and send logs to CloudWatch on your behalf.">
                  <Select
                    selectedOption={input.executionRole === "new" ? option("new", "Create new role") : option(EXECUTION_ROLE)}
                    onChange={({ detail }) => update({ executionRole: detail.selectedOption.value ?? "new" })}
                    options={[option("new", "Create new role"), option(EXECUTION_ROLE)]}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Container - 1</Header>}>
              <SpaceBetween size="l">
                <ColumnLayout columns={2}>
                  <FormField label="Name">
                    <Input value={input.containerName} onChange={({ detail }) => update({ containerName: detail.value })} autoComplete={false} spellcheck={false} />
                  </FormField>
                  <FormField label="Image URI" secondaryControl={<Button formAction="none" onClick={() => setBrowsing(true)}>Browse ECR images</Button>}>
                    <Input value={input.image} onChange={({ detail }) => update({ image: detail.value })} placeholder="repository-uri/image:tag" autoComplete={false} spellcheck={false} />
                  </FormField>
                </ColumnLayout>
                <Details columns={2} items={[{ label: "Essential container", value: "Yes" }]} />
                <SpaceBetween size="xs">
                  <Header variant="h3" description="Add port mappings to allow the container to access ports on the host to send or receive traffic.">
                    Port mappings
                  </Header>
                  <ColumnLayout columns={3}>
                    <FormField label="Container port">
                      <Input type="number" value={port} onChange={({ detail }) => setPort(detail.value)} />
                    </FormField>
                    <FormField label="Protocol">
                      <Select selectedOption={option("tcp", "TCP")} options={[option("tcp", "TCP"), option("udp", "UDP")]} />
                    </FormField>
                    <FormField label="App protocol">
                      <Select selectedOption={option("http", "HTTP")} options={[option("http", "HTTP"), option("http2", "HTTP2"), option("grpc", "gRPC")]} />
                    </FormField>
                  </ColumnLayout>
                </SpaceBetween>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
      {browsing && (
        <BrowseImagesModal
          sim={sim}
          onClose={() => setBrowsing(false)}
          onSelect={(uri) => {
            update({ image: uri });
            setBrowsing(false);
          }}
        />
      )}
    </ContentLayout>
  );
}

function TaskDefinitionView({ sim, family, onBack, onCreate }: { sim: CicdState; family: string; onBack: () => void; onCreate: () => void }) {
  const revisions = familyRevisions(sim, family);
  return (
    <ContentLayout
      breadcrumbs={ecsCrumbs(onBack, { label: "Task definitions", onClick: onBack }, { label: family })}
      header={
        <Header variant="h1" actions={<Button onClick={onCreate}>Create new revision</Button>}>
          {family}
        </Header>
      }
    >
      <Table
        items={revisions}
        trackBy="revision"
        ariaLabels={{ tableLabel: "Revisions" }}
        header={<Header counter={`(${revisions.length})`}>Revisions</Header>}
        columnDefinitions={[
          { id: "name", header: "Task definition: revision", isRowHeader: true, cell: (td) => tdName(td) },
          { id: "status", header: "Status", cell: () => <StatusIndicator type="success">ACTIVE</StatusIndicator> },
          { id: "container", header: "Container", cell: (td) => `${td.container.name} (port ${td.container.port})` },
          { id: "image", header: "Image", cell: (td) => td.container.image },
          { id: "size", header: "CPU | Memory", cell: (td) => `${cpuLabel(td.cpu)} | ${memoryLabel(td.memory)}` },
          { id: "by", header: "Registered by", cell: (td) => td.registeredBy },
          { id: "created", header: "Created", cell: (td) => formatDate(td.createdAt) },
        ]}
      />
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* CodePipeline and the simulated source repository                       */
/* ---------------------------------------------------------------------- */

const cpCrumbs = (onPipelines: () => void, ...rest: Array<{ label: string; onClick?: () => void }>) => (
  <Crumbs items={[{ label: "Developer Tools", onClick: onPipelines }, { label: "CodePipeline", onClick: onPipelines }, { label: "Pipelines", onClick: onPipelines }, ...rest]} />
);

function PipelinesView({
  sim,
  onCreate,
  onOpen,
  onRelease,
  onDelete,
}: {
  sim: CicdState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onRelease: (name: string) => void;
  onDelete: (name: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const current = selected ? findPipeline(sim, selected) : undefined;
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Developer Tools" }, { label: "CodePipeline" }, { label: "Pipelines" }]} />}>
      <Table
        variant="full-page"
        items={sim.pipelines}
        trackBy="name"
        selectionType="single"
        selectedItems={current ? [current] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems[0]?.name ?? null)}
        ariaLabels={{ selectionGroupLabel: "Pipeline selection", itemSelectionLabel: (_, pipeline) => `Select ${pipeline.name}`, tableLabel: "Pipelines" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.pipelines.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled={!current} onClick={() => current && onRelease(current.name)}>
                  Release change
                </Button>
                <Button disabled={!current} onClick={() => current && onDelete(current.name)}>
                  Delete pipeline
                </Button>
                <Button variant="primary" onClick={onCreate}>
                  Create pipeline
                </Button>
              </SpaceBetween>
            }
          >
            Pipelines
          </Header>
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (pipeline) => (
              <Button variant="inline-link" onClick={() => onOpen(pipeline.name)}>
                {pipeline.name}
              </Button>
            ),
          },
          {
            id: "status",
            header: "Latest execution status",
            cell: (pipeline) => (pipeline.executions[0] ? <Indicator value={EXECUTION_STATUS[pipeline.executions[0].status]} /> : "-"),
          },
          {
            id: "source",
            header: "Latest source revisions",
            cell: (pipeline) => (pipeline.executions[0] ? `Source – ${shortSha(pipeline.executions[0].commitSha)}: ${pipeline.executions[0].commitMessage}` : "-"),
          },
          { id: "started", header: "Latest execution started", cell: (pipeline) => (pipeline.executions[0] ? formatDate(pipeline.executions[0].startedAt) : "-") },
          { id: "type", header: "Pipeline type", cell: () => "V2" },
          { id: "mode", header: "Execution mode", cell: (pipeline) => executionModeLabel(pipeline.executionMode) },
        ]}
        empty={<EmptyState title="No pipelines" body="You don't have any pipelines in this Region." action={<Button onClick={onCreate}>Create pipeline</Button>} />}
      />
    </ContentLayout>
  );
}

const PIPELINE_STEPS = ["Choose creation option", "Choose pipeline settings", "Add source stage", "Add build stage", "Add test stage", "Add deploy stage", "Review"];

function CreatePipelineView({ sim, onCancel, onCreate }: { sim: CicdState; onCancel: () => void; onCreate: (input: CreatePipelineInput) => string | null }) {
  const [step, setStep] = useState(0);
  const [stepError, setStepError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creation, setCreation] = useState("custom");
  const [name, setName] = useState("");
  const [mode, setMode] = useState<ExecutionMode>("SUPERSEDED");
  const [allowRole, setAllowRole] = useState(true);
  const [sourceProvider, setSourceProvider] = useState<string | null>(null);
  const [repo, setRepo] = useState<string | null>(null);
  const [branch, setBranch] = useState<string | null>(null);
  const [trigger, setTrigger] = useState(true);
  const [buildProvider, setBuildProvider] = useState<string | null>(null);
  const [project, setProject] = useState<string | null>(null);
  const [skipBuild, setSkipBuild] = useState(false);
  const [skipTest, setSkipTest] = useState(false);
  const [deployProvider, setDeployProvider] = useState<string | null>(null);
  const [cluster, setCluster] = useState<string | null>(null);
  const [service, setService] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState("");
  const [skipDeploy, setSkipDeploy] = useState(false);

  const validate = (index: number): string | null => {
    switch (index) {
      case 0:
        return creation === "custom" ? null : "Choose Build custom pipeline.";
      case 1: {
        const nameError = name.trim() ? (findPipeline(sim, name.trim()) ? `A pipeline with the name ${name.trim()} already exists in this account.` : null) : "Enter a pipeline name.";
        if (nameError) return nameError;
        if (!/^[A-Za-z0-9.@_-]{1,100}$/.test(name.trim())) return "Pipeline names can have up to 100 letters, numbers, periods (.), at signs (@), hyphens (-) and underscores (_).";
        return allowRole ? null : "Allow AWS CodePipeline to create the service role, or the pipeline can't run its stages.";
      }
      case 2:
        if (!sourceProvider) return "Choose a source provider.";
        if (!repo) return "Choose a repository.";
        return branch ? null : "Choose a branch.";
      case 3:
        if (skipBuild) return null;
        if (!buildProvider) return "Choose a build provider, or choose Skip build stage.";
        return project ? null : "Choose a project.";
      case 4:
        return skipTest ? null : "Choose a test provider, or choose Skip test stage.";
      case 5:
        if (skipDeploy) return skipBuild ? "A pipeline needs at least two stages. You can't skip both the build stage and the deploy stage." : null;
        if (!deployProvider) return "Choose a deploy provider, or choose Skip deploy stage.";
        if (!cluster) return "Choose a cluster.";
        return service ? null : "Choose a service.";
      default:
        return null;
    }
  };
  function navigate(target: number) {
    for (let index = step; index < target; index += 1) {
      const problem = validate(index);
      if (problem) {
        if (index !== step) setStep(index);
        setStepError(problem);
        return;
      }
    }
    setStepError(null);
    setCreateError(null);
    setStep(target);
    window.scrollTo?.({ top: 0 });
  }
  const input: CreatePipelineInput = {
    name,
    executionMode: mode,
    source: { repo: repo ?? "", branch: branch ?? "", triggerOnPush: trigger },
    build: skipBuild || !project ? null : { project },
    deploy: skipDeploy || !cluster || !service ? null : { cluster, service, imageDefinitionsFile: imageFile.trim() || IMAGE_DEFINITIONS },
  };
  function submit() {
    setCreateError(onCreate(input));
  }
  const clusterServicesList = cluster ? clusterServices(sim, cluster) : [];
  const skipButton = (label: string, onSkip: () => void) => (
    <Box>
      <Button
        formAction="none"
        onClick={() => {
          onSkip();
          setStepError(null);
          setStep(step + 1);
        }}
      >
        {label}
      </Button>
    </Box>
  );

  let body: ReactNode;
  switch (step) {
    case 0:
      body = (
        <Container header={<Header variant="h2">Creation options</Header>}>
          <Tiles
            ariaLabel="Creation options"
            value={creation}
            onChange={({ detail }) => setCreation(detail.value)}
            items={[
              { value: "template", label: "Create pipeline from template", description: "Not part of this lab.", disabled: true },
              { value: "custom", label: "Build custom pipeline", description: "Configure each stage of the pipeline yourself." },
            ]}
          />
        </Container>
      );
      break;
    case 1:
      body = (
        <Container header={<Header variant="h2">Pipeline settings</Header>}>
          <SpaceBetween size="l">
            <FormField label="Pipeline name" constraintText="No more than 100 characters">
              <Input value={name} onChange={({ detail }) => setName(detail.value)} autoComplete={false} spellcheck={false} />
            </FormField>
            <Details columns={2} items={[{ label: "Pipeline type", value: "V2" }]} />
            <FormField label="Execution mode" description="Choose how the pipeline handles a new run while another is in progress.">
              <Tiles
                ariaLabel="Execution mode"
                value={mode}
                onChange={({ detail }) => setMode(detail.value as ExecutionMode)}
                items={EXECUTION_MODES.map((entry) => ({
                  value: entry.value,
                  label: entry.label,
                  description: entry.value === "PARALLEL" ? `${entry.description} Not part of this lab.` : entry.description,
                  disabled: entry.value === "PARALLEL",
                }))}
              />
            </FormField>
            <FormField label="Service role">
              <Tiles
                ariaLabel="Service role"
                value="new"
                items={[
                  { value: "new", label: "New service role", description: "Create a service role in your account" },
                  { value: "existing", label: "Existing service role", description: NOT_IN_LAB, disabled: true },
                ]}
              />
            </FormField>
            <FormField label="Role name">
              <Input value={pipelineRoleName(name.trim() || "<pipeline-name>")} readOnly ariaLabel="Role name" />
            </FormField>
            <Checkbox checked={allowRole} onChange={({ detail }) => setAllowRole(detail.checked)}>
              Allow AWS CodePipeline to create a service role so it can be used with this new pipeline
            </Checkbox>
          </SpaceBetween>
        </Container>
      );
      break;
    case 2:
      body = (
        <Container header={<Header variant="h2">Source</Header>}>
          <SpaceBetween size="l">
            <FormField label="Source provider" description="This is where you stored your input artifacts for your pipeline.">
              <Select
                selectedOption={sourceProvider ? option(sourceProvider, "Source repository (simulated)") : null}
                onChange={({ detail }) => setSourceProvider(detail.selectedOption.value ?? null)}
                options={[
                  option("simulated", "Source repository (simulated)"),
                  notInLab("github", "GitHub (via GitHub App)"),
                  notInLab("codecommit", "AWS CodeCommit"),
                  notInLab("ecr", "Amazon ECR"),
                  notInLab("s3", "Amazon S3"),
                  notInLab("bitbucket", "Bitbucket Cloud"),
                  notInLab("gitlab", "GitLab"),
                ]}
                placeholder="Choose a source provider"
              />
            </FormField>
            {sourceProvider && (
              <>
                <FormField label="Repository name">
                  <Select selectedOption={repo ? option(repo) : null} onChange={({ detail }) => setRepo(detail.selectedOption.value ?? null)} options={[option(sim.source.name)]} placeholder="Choose a repository" />
                </FormField>
                <FormField label="Default branch" description="Default branch will be used only when the pipeline execution starts from a different source or is manually started.">
                  <Select selectedOption={branch ? option(branch) : null} onChange={({ detail }) => setBranch(detail.selectedOption.value ?? null)} options={[option(sim.source.branch)]} placeholder="Choose a branch" />
                </FormField>
                <FormField label="Output artifact format">
                  <RadioGroup
                    value="default"
                    items={[
                      { value: "default", label: "CodePipeline default", description: "AWS CodePipeline uses the default zip format for artifacts in the pipeline." },
                      { value: "clone", label: "Full clone", description: NOT_IN_LAB, disabled: true },
                    ]}
                  />
                </FormField>
                <SpaceBetween size="xs">
                  <Header variant="h3" description="Choose what starts the pipeline.">
                    Trigger
                  </Header>
                  <Checkbox checked={trigger} onChange={({ detail }) => setTrigger(detail.checked)}>
                    Start the pipeline on push to the branch
                  </Checkbox>
                </SpaceBetween>
              </>
            )}
          </SpaceBetween>
        </Container>
      );
      break;
    case 3:
      body = (
        <Container header={<Header variant="h2">Build - optional</Header>}>
          <SpaceBetween size="l">
            <FormField label="Build provider">
              <Select
                selectedOption={buildProvider ? option(buildProvider, "AWS CodeBuild") : null}
                onChange={({ detail }) => {
                  setBuildProvider(detail.selectedOption.value ?? null);
                  setSkipBuild(false);
                }}
                options={[notInLab("commands", "Commands"), option("codebuild", "AWS CodeBuild"), notInLab("jenkins", "Add Jenkins")]}
                placeholder="Choose a build provider"
              />
            </FormField>
            {buildProvider && (
              <>
                <FormField label="Region">
                  <Select selectedOption={option("us-east-1", REGION_LABEL)} options={[option("us-east-1", REGION_LABEL)]} disabled />
                </FormField>
                <FormField label="Project name" description="Choose a build project that you have already created in the AWS CodeBuild console.">
                  <Select
                    selectedOption={project ? option(project) : null}
                    onChange={({ detail }) => setProject(detail.selectedOption.value ?? null)}
                    options={sim.projects.map((entry) => option(entry.name))}
                    placeholder="Choose a project"
                    empty="No build projects. Create one in CodeBuild first."
                  />
                </FormField>
                <FormField label="Build type">
                  <RadioGroup
                    value="single"
                    items={[
                      { value: "single", label: "Single build", description: "Triggers a single build." },
                      { value: "batch", label: "Batch build", description: NOT_IN_LAB, disabled: true },
                    ]}
                  />
                </FormField>
              </>
            )}
            {skipButton("Skip build stage", () => setSkipBuild(true))}
          </SpaceBetween>
        </Container>
      );
      break;
    case 4:
      body = (
        <Container header={<Header variant="h2">Test - optional</Header>}>
          <SpaceBetween size="l">
            <FormField label="Test provider" description="This lab runs the unit tests in the build stage, in the buildspec's pre_build phase.">
              <Select selectedOption={null} options={[notInLab("codebuild", "AWS CodeBuild"), notInLab("devicefarm", "AWS Device Farm")]} placeholder="Choose a test provider" />
            </FormField>
            {skipButton("Skip test stage", () => setSkipTest(true))}
          </SpaceBetween>
        </Container>
      );
      break;
    case 5:
      body = (
        <Container header={<Header variant="h2">Deploy - optional</Header>}>
          <SpaceBetween size="l">
            <FormField label="Deploy provider" description="Choose how you deploy to instances.">
              <Select
                selectedOption={deployProvider ? option(deployProvider, "Amazon ECS") : null}
                onChange={({ detail }) => {
                  setDeployProvider(detail.selectedOption.value ?? null);
                  setSkipDeploy(false);
                }}
                options={[
                  option("ecs", "Amazon ECS"),
                  notInLab("ecs-bluegreen", "Amazon ECS (Blue/Green)"),
                  notInLab("codedeploy", "AWS CodeDeploy"),
                  notInLab("cloudformation", "AWS CloudFormation"),
                  notInLab("s3", "Amazon S3"),
                  notInLab("beanstalk", "AWS Elastic Beanstalk"),
                ]}
                placeholder="Choose a deploy provider"
              />
            </FormField>
            {deployProvider && (
              <>
                <FormField label="Region">
                  <Select selectedOption={option("us-east-1", REGION_LABEL)} options={[option("us-east-1", REGION_LABEL)]} disabled />
                </FormField>
                <FormField label="Cluster name" description="Choose a cluster that you have already created in the Amazon ECS console.">
                  <Select
                    selectedOption={cluster ? option(cluster) : null}
                    onChange={({ detail }) => {
                      setCluster(detail.selectedOption.value ?? null);
                      setService(null);
                    }}
                    options={sim.clusters.map((entry) => option(entry.name))}
                    placeholder="Choose a cluster"
                    empty="No clusters. Create one in Amazon ECS first."
                  />
                </FormField>
                <FormField label="Service name" description="Choose a service that you have already created in the Amazon ECS console.">
                  <Select
                    selectedOption={service ? option(service) : null}
                    onChange={({ detail }) => setService(detail.selectedOption.value ?? null)}
                    options={clusterServicesList.map((entry) => option(entry.name))}
                    placeholder="Choose a service"
                    disabled={!cluster}
                    empty="No services in this cluster."
                  />
                </FormField>
                <FormField label="Image definitions file - optional" description="Enter the JSON file that describes your service's container name and the image and tag.">
                  <Input value={imageFile} onChange={({ detail }) => setImageFile(detail.value)} placeholder="imagedefinitions.json" />
                </FormField>
              </>
            )}
            {skipButton("Skip deploy stage", () => setSkipDeploy(true))}
          </SpaceBetween>
        </Container>
      );
      break;
    default:
      body = (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Step 2: Choose pipeline settings</Header>}>
            <Details
              items={[
                { label: "Pipeline name", value: name.trim() },
                { label: "Pipeline type", value: "V2" },
                { label: "Execution mode", value: executionModeLabel(mode) },
                { label: "Service role", value: pipelineRoleName(name.trim()) },
              ]}
            />
          </Container>
          <Container header={<Header variant="h2">Step 3: Add source stage</Header>}>
            <Details items={[{ label: "Source provider", value: "Source repository (simulated)" }, { label: "Repository", value: `${repo} (${branch})` }, { label: "Trigger", value: trigger ? "On push" : "Manual (Release change)" }]} />
          </Container>
          <Container header={<Header variant="h2">Step 4: Add build stage</Header>}>
            {input.build ? <Details items={[{ label: "Build provider", value: "AWS CodeBuild" }, { label: "Project name", value: input.build.project }]} /> : <Box>Build stage skipped</Box>}
          </Container>
          <Container header={<Header variant="h2">Step 5: Add test stage</Header>}>
            <Box>Test stage skipped</Box>
          </Container>
          <Container header={<Header variant="h2">Step 6: Add deploy stage</Header>}>
            {input.deploy ? (
              <Details
                items={[
                  { label: "Deploy provider", value: "Amazon ECS" },
                  { label: "Cluster name", value: input.deploy.cluster },
                  { label: "Service name", value: input.deploy.service },
                  { label: "Image definitions file", value: input.deploy.imageDefinitionsFile },
                ]}
              />
            ) : (
              <Box>Deploy stage skipped</Box>
            )}
          </Container>
        </SpaceBetween>
      );
  }

  return (
    <ContentLayout breadcrumbs={cpCrumbs(onCancel, { label: "Create new pipeline" })}>
      <Wizard
        activeStepIndex={step}
        onNavigate={({ detail }) => navigate(detail.requestedStepIndex)}
        onCancel={onCancel}
        onSubmit={submit}
        i18nStrings={{
          stepNumberLabel: (number) => `Step ${number}`,
          collapsedStepsLabel: (number, count) => `Step ${number} of ${count}`,
          skipToButtonLabel: (target) => `Skip to ${target.title}`,
          navigationAriaLabel: "Steps",
          cancelButton: "Cancel",
          previousButton: "Previous",
          nextButton: "Next",
          submitButton: "Create pipeline",
          optional: "optional",
        }}
        steps={PIPELINE_STEPS.map((title, index) => ({
          title,
          content: index === step ? body : null,
          errorText: index === step ? (stepError ?? (index === PIPELINE_STEPS.length - 1 ? createError : null) ?? undefined) : undefined,
        }))}
      />
    </ContentLayout>
  );
}

function SourcePanel({ sim, onPush, onOpenRepo }: { sim: CicdState; onPush: () => void; onOpenRepo?: () => void }) {
  const commit = latestCommit(sim);
  const next = nextCommitPlan(sim);
  return (
    <Container
      header={
        <Header
          variant="h2"
          description="A simulated Git repository. Pushing a commit starts every pipeline that watches the main branch."
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              {onOpenRepo && <Button onClick={onOpenRepo}>View repository</Button>}
              <Button variant="primary" onClick={onPush}>
                Push a commit (simulated)
              </Button>
            </SpaceBetween>
          }
        >
          Source repository: {sim.source.name} (simulated)
        </Header>
      }
    >
      <Details
        columns={3}
        items={[
          { label: "Branch", value: sim.source.branch },
          { label: "Latest commit", value: `${shortSha(commit.sha)}: ${commit.message}` },
          { label: "Next push", value: `"${next.message}" (changes ${next.changed.join(", ")})` },
        ]}
      />
    </Container>
  );
}

function PipelineView({
  sim,
  pipeline,
  tab,
  onTab,
  onPipelines,
  onRelease,
  onRefresh,
  onPush,
  onOpenBuild,
  onOpenRepo,
  onOpenService,
}: {
  sim: CicdState;
  pipeline: Pipeline;
  tab: PipelineTab;
  onTab: (tab: PipelineTab) => void;
  onPipelines: () => void;
  onRelease: () => void;
  onRefresh: () => void;
  onPush: () => void;
  onOpenBuild: (id: string) => void;
  onOpenRepo: () => void;
  onOpenService: () => void;
}) {
  const execution = pipeline.executions.find((entry) => entry.status !== "Queued" && entry.status !== "Superseded");
  const providers: Record<string, string> = {
    Source: `Source repository (simulated): ${pipeline.source.repo} (${pipeline.source.branch})`,
    Build: `AWS CodeBuild: ${pipeline.build?.project ?? ""}`,
    Deploy: pipeline.deploy ? `Amazon ECS: ${pipeline.deploy.cluster} / ${pipeline.deploy.service}` : "",
  };
  const stages = execution?.stages ?? [];
  return (
    <ContentLayout
      breadcrumbs={cpCrumbs(onPipelines, { label: pipeline.name })}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" onClick={onRefresh}>
                Refresh
              </Button>
              <Button disabled disabledReason={NOT_IN_LAB}>
                Edit
              </Button>
              <Button disabled disabledReason={NOT_IN_LAB}>
                Stop execution
              </Button>
              <Button variant="primary" onClick={onRelease}>
                Release change
              </Button>
            </SpaceBetween>
          }
        >
          {pipeline.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <SourcePanel sim={sim} onPush={onPush} onOpenRepo={onOpenRepo} />
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as PipelineTab)}
          ariaLabel="Pipeline details"
          tabs={[
            {
              id: "pipeline",
              label: "Pipeline",
              content: (
                <SpaceBetween size="l">
                  {execution && (
                    <Box color="text-body-secondary">
                      Execution {execution.id.slice(0, 8)} · <Indicator value={EXECUTION_STATUS[execution.status]} /> · {execution.trigger}
                    </Box>
                  )}
                  {stages.map((stage) => (
                    <section key={stage.name} aria-label={`${stage.name} stage`}>
                    <Container
                      header={
                        <Header variant="h2" description={providers[stage.name]} actions={<Indicator value={STAGE_STATUS[stage.status]} />}>
                          {stage.name}
                        </Header>
                      }
                    >
                      <SpaceBetween size="xs">
                        <Box>{stage.summary || (stage.status === "NotRun" ? "This stage didn't run because an earlier stage failed." : "")}</Box>
                        {stage.buildId && (
                          <Box>
                            <Button variant="inline-link" onClick={() => onOpenBuild(stage.buildId!)}>
                              View build logs
                            </Button>
                          </Box>
                        )}
                        {stage.name === "Deploy" && stage.status !== "NotRun" && (
                          <Box>
                            <Button variant="inline-link" onClick={onOpenService}>
                              View service deployments
                            </Button>
                          </Box>
                        )}
                      </SpaceBetween>
                    </Container>
                    </section>
                  ))}
                  {!execution && <Box>No executions yet.</Box>}
                </SpaceBetween>
              ),
            },
            {
              id: "executions",
              label: "Executions",
              content: (
                <Table
                  items={pipeline.executions}
                  trackBy="id"
                  ariaLabels={{ tableLabel: "Execution history" }}
                  header={<Header counter={`(${pipeline.executions.length})`}>Execution history</Header>}
                  columnDefinitions={[
                    { id: "id", header: "Execution ID", isRowHeader: true, cell: (entry) => entry.id.slice(0, 8) },
                    { id: "status", header: "Status", cell: (entry) => <Indicator value={EXECUTION_STATUS[entry.status]} /> },
                    { id: "source", header: "Source revisions", cell: (entry) => `${shortSha(entry.commitSha)}: ${entry.commitMessage}` },
                    { id: "trigger", header: "Trigger", cell: (entry) => entry.trigger },
                    {
                      id: "stages",
                      header: "Stages",
                      cell: (entry) => entry.stages.map((stage) => `${stage.name}: ${STAGE_STATUS[stage.status].label}`).join(" · "),
                    },
                    { id: "started", header: "Started", cell: (entry) => formatDate(entry.startedAt) },
                  ]}
                  empty={<EmptyState title="No executions" body="This pipeline hasn't run yet." />}
                />
              ),
            },
            { id: "triggers", label: "Triggers", disabled: true, disabledReason: NOT_IN_LAB },
            {
              id: "settings",
              label: "Settings",
              content: (
                <Container header={<Header variant="h2">General</Header>}>
                  <Details
                    items={[
                      { label: "Pipeline name", value: pipeline.name },
                      { label: "Pipeline ARN", value: pipelineArn(pipeline.name) },
                      { label: "Pipeline type", value: "V2" },
                      { label: "Execution mode", value: executionModeLabel(pipeline.executionMode) },
                      { label: "Service role", value: pipeline.roleName },
                      { label: "Trigger", value: pipeline.source.triggerOnPush ? `On push to ${pipeline.source.branch}` : "Manual (Release change)" },
                    ]}
                  />
                </Container>
              ),
            },
            { id: "tags", label: "Tags", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function SourceRepositoryView({ sim, file, onFile, onPush }: { sim: CicdState; file: string; onFile: (file: string) => void; onPush: () => void }) {
  const current = REPO_FILES.find((entry) => entry.path === file && entry.kind === "file");
  const commits = [...sim.source.commits].reverse();
  const lastTouch = (path: string) => commits.find((commit) => commit.changed.some((changed) => changed === path || changed.startsWith(path))) ?? commits[commits.length - 1];
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Developer Tools" }, { label: "Source repository (simulated)" }, { label: sim.source.name }]} />}
      header={
        <Header variant="h1" description="A simulated Git repository with the team's booking app. It stands in for GitHub, GitLab or Bitbucket.">
          {sim.source.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <SourcePanel sim={sim} onPush={onPush} />
        <Table
          items={REPO_FILES}
          trackBy="path"
          ariaLabels={{ tableLabel: "Files" }}
          header={<Header counter={`(${REPO_FILES.length})`}>Files on {sim.source.branch}</Header>}
          columnDefinitions={[
            {
              id: "path",
              header: "Name",
              isRowHeader: true,
              cell: (entry) =>
                entry.kind === "file" ? (
                  <Button variant="inline-link" onClick={() => onFile(entry.path)}>
                    {entry.path}
                  </Button>
                ) : (
                  entry.path
                ),
            },
            { id: "commit", header: "Last commit", cell: (entry) => lastTouch(entry.path).message },
          ]}
        />
        {current && (
          <Container header={<Header variant="h2">{current.path}</Header>}>
            <Textarea value={current.content ?? ""} readOnly rows={Math.min(26, (current.content ?? "").split("\n").length + 1)} ariaLabel={current.path} />
          </Container>
        )}
        <Table
          items={commits}
          trackBy="sha"
          ariaLabels={{ tableLabel: "Commits" }}
          header={<Header counter={`(${commits.length})`}>Commits</Header>}
          columnDefinitions={[
            { id: "sha", header: "Commit", isRowHeader: true, cell: (commit) => shortSha(commit.sha) },
            { id: "message", header: "Message", cell: (commit) => commit.message },
            { id: "author", header: "Author", cell: (commit) => commit.author },
            { id: "at", header: "Committed", cell: (commit) => formatDate(commit.at) },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}
