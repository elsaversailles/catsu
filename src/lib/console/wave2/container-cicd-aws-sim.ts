import { dyn } from "../../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Amazon ECR, AWS CodeBuild, Amazon
 * ECS on Fargate and AWS CodePipeline that the container CI/CD lab uses.
 * A learner creates a private booking-web repository, a CodeBuild project
 * that tests and builds the team's Docker app, a Fargate service that runs
 * it, and a pipeline that ties them together. Pushing a commit to the
 * simulated source repository runs the pipeline: a failing unit test stops
 * the build before an image is pushed, and the fix rolls out to ECS.
 *
 * Builds run the repository's real buildspec against the project's real
 * settings, so privileged mode, the service role's ECR permissions and the
 * REPOSITORY_URI variable each fail the way they would on AWS.
 * Rollouts move forward only when the learner chooses Refresh, so every
 * result is deterministic.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const REGION = "us-east-1";
export const REGION_LABEL = "US East (N. Virginia)";
export const ECR_HOST = `${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com`;

export const LAB_REPO = "booking-web";
export const LAB_BRANCH = "main";
export const LAB_PROJECT = "booking-web-build";
export const LAB_CLUSTER = "booking";
export const LAB_FAMILY = "booking-web";
export const LAB_CONTAINER = "web";
export const LAB_PORT = 8080;
export const LAB_SERVICE = "booking-web-svc";
export const LAB_PIPELINE = "booking-web-pipeline";
export const SEED_TAG = "1.0.0";
export const IMAGE_DEFINITIONS = "imagedefinitions.json";
export const BUILD_IMAGE = "aws/codebuild/amazonlinux-x86_64-standard:5.0";
export const UBUNTU_IMAGE = "aws/codebuild/standard:7.0";
export const EXECUTION_ROLE = "ecsTaskExecutionRole";
const SEED_TIME = "2025-01-06T09:00:00.000Z";

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

export interface RepoFile {
  path: string;
  kind: "file" | "folder";
  content?: string;
}

export interface Commit {
  sha: string;
  message: string;
  author: string;
  at: string;
  /** Whether `npm test` passes on this commit. */
  testsPass: boolean;
  changed: string[];
}

export interface SourceRepo {
  name: string;
  branch: string;
  /** Oldest first. */
  commits: Commit[];
}

export type TagMutability = "MUTABLE" | "IMMUTABLE";
export type Encryption = "AES256" | "KMS";

export interface ScanFindings {
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface EcrImage {
  tag: string;
  digest: string;
  pushedAt: string;
  sizeMb: number;
  scanned: boolean;
  findings: ScanFindings | null;
  pushedBy: string;
}

export interface EcrRepository {
  name: string;
  tagMutability: TagMutability;
  scanOnPush: boolean;
  encryption: Encryption;
  images: EcrImage[];
  createdAt: string;
}

export interface EnvVar {
  name: string;
  value: string;
}

export type BuildOs = "Amazon Linux" | "Ubuntu";

export interface BuildProject {
  name: string;
  description: string;
  sourceRepo: string;
  sourceBranch: string;
  os: BuildOs;
  image: string;
  privileged: boolean;
  roleName: string;
  /** The service role allows ecr:GetAuthorizationToken and the image push actions. */
  ecrPermissions: boolean;
  envVars: EnvVar[];
  /** Empty means the default, buildspec.yml in the source root. */
  buildspecName: string;
  createdAt: string;
}

export type PhaseName =
  | "SUBMITTED"
  | "QUEUED"
  | "PROVISIONING"
  | "DOWNLOAD_SOURCE"
  | "INSTALL"
  | "PRE_BUILD"
  | "BUILD"
  | "POST_BUILD"
  | "UPLOAD_ARTIFACTS"
  | "FINALIZING"
  | "COMPLETED";
export const PHASES: PhaseName[] = [
  "SUBMITTED",
  "QUEUED",
  "PROVISIONING",
  "DOWNLOAD_SOURCE",
  "INSTALL",
  "PRE_BUILD",
  "BUILD",
  "POST_BUILD",
  "UPLOAD_ARTIFACTS",
  "FINALIZING",
  "COMPLETED",
];

export interface BuildPhase {
  name: PhaseName;
  status: "SUCCEEDED" | "FAILED" | "NOT_RUN";
  durationSec: number;
  context: string | null;
}

export interface Build {
  id: string;
  number: number;
  project: string;
  commitSha: string;
  commitMessage: string;
  initiator: string;
  status: "SUCCEEDED" | "FAILED";
  phases: BuildPhase[];
  logs: string[];
  /** Plain-language explanation of a failure, shown above the logs. */
  hint: string | null;
  /** True when the build stopped because a unit test failed. */
  testsFailed: boolean;
  imageUri: string | null;
  startedAt: string;
  durationSec: number;
}

export interface Cluster {
  name: string;
  containerInsights: boolean;
  createdAt: string;
}

export interface ContainerDef {
  name: string;
  image: string;
  port: number;
}

export interface TaskDefinition {
  family: string;
  revision: number;
  cpu: string;
  memory: string;
  container: ContainerDef;
  executionRole: string;
  registeredBy: string;
  createdAt: string;
}

export type TaskStatus = "PROVISIONING" | "RUNNING" | "STOPPED";

export interface EcsTask {
  id: string;
  taskDefinition: string;
  deploymentId: string;
  status: TaskStatus;
  stoppedReason: string | null;
  az: string;
  startedAt: string;
}

export interface EcsDeployment {
  id: string;
  taskDefinition: string;
  status: "PRIMARY" | "ACTIVE" | "INACTIVE";
  rolloutState: "IN_PROGRESS" | "COMPLETED" | "FAILED";
  rolloutReason: string;
  desired: number;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceEvent {
  id: number;
  at: string;
  message: string;
}

export type ComputeOption = "launch-type" | "capacity-provider";
export type LaunchType = "FARGATE" | "EC2";

export interface EcsService {
  name: string;
  cluster: string;
  computeOption: ComputeOption;
  launchType: LaunchType;
  taskDefinition: string;
  desired: number;
  circuitBreaker: boolean;
  rollback: boolean;
  minHealthyPercent: number;
  maxPercent: number;
  subnets: string[];
  securityGroup: string;
  publicIp: boolean;
  deployments: EcsDeployment[];
  tasks: EcsTask[];
  /** Newest first, like the Events tab. */
  events: ServiceEvent[];
  createdAt: string;
}

export type ExecutionMode = "SUPERSEDED" | "QUEUED" | "PARALLEL";
export const EXECUTION_MODES: Array<{ value: ExecutionMode; label: string; description: string }> = [
  { value: "SUPERSEDED", label: "Superseded", description: "A more recent execution can overtake an older one. This is the default." },
  { value: "QUEUED", label: "Queued", description: "Executions are processed one by one in the order that they are queued." },
  { value: "PARALLEL", label: "Parallel", description: "Executions don't wait for other runs to complete before starting or finishing." },
];
export const executionModeLabel = (mode: ExecutionMode) => EXECUTION_MODES.find((entry) => entry.value === mode)?.label ?? mode;

export interface PipelineSource {
  repo: string;
  branch: string;
  triggerOnPush: boolean;
}

export interface PipelineDeploy {
  cluster: string;
  service: string;
  imageDefinitionsFile: string;
}

export interface Pipeline {
  name: string;
  executionMode: ExecutionMode;
  roleName: string;
  source: PipelineSource;
  build: { project: string } | null;
  deploy: PipelineDeploy | null;
  /** Newest first. */
  executions: Execution[];
  createdAt: string;
}

export type StageName = "Source" | "Build" | "Deploy";
export type StageStatus = "Succeeded" | "Failed" | "InProgress" | "NotRun";

export interface StageRun {
  name: StageName;
  action: string;
  status: StageStatus;
  summary: string;
  buildId?: string;
  ecsDeploymentId?: string;
}

export type ExecutionStatus = "InProgress" | "Succeeded" | "Failed" | "Queued" | "Superseded";

export interface Execution {
  id: string;
  status: ExecutionStatus;
  trigger: string;
  commitSha: string;
  commitMessage: string;
  startedAt: string;
  stages: StageRun[];
}

export interface CicdState {
  source: SourceRepo;
  repositories: EcrRepository[];
  projects: BuildProject[];
  builds: Build[];
  /** The learner ran "Validate buildspec" and saw that tests run before docker build. */
  buildspecChecked: boolean;
  clusters: Cluster[];
  taskDefinitions: TaskDefinition[];
  services: EcsService[];
  pipelines: Pipeline[];
  seq: number;
}

export type SimResult = { ok: true; state: CicdState } | { ok: false; error: string };
const ok = (state: CicdState): SimResult => ({ ok: true, state });
const fail = (error: string): SimResult => ({ ok: false, error });

/* ---------------------------------------------------------------------- */
/* Deterministic ids                                                      */
/* ---------------------------------------------------------------------- */

function hashChars(seed: string, length: number, alphabet: string): string {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619) >>> 0;
  }
  let out = "";
  for (let index = 0; out.length < length; index += 1) {
    hash = Math.imul(hash ^ (index + 0x9e), 16777619) >>> 0;
    hash = (hash ^ (hash >>> 13)) >>> 0;
    out += alphabet[hash % alphabet.length];
  }
  return out;
}
export const hashHex = (seed: string, length: number) => hashChars(seed, length, "0123456789abcdef");
const hashDigits = (seed: string, length: number) => hashChars(seed, length, "0123456789");
const uuid = (seed: string) => {
  const hex = hashHex(seed, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

export const shortSha = (sha: string) => sha.slice(0, 7);
export const repositoryUri = (name: string) => `${ECR_HOST}/${name}`;
export const repositoryArn = (name: string) => `arn:aws:ecr:${REGION}:${ACCOUNT_ID}:repository/${name}`;
export const projectArn = (name: string) => `arn:aws:codebuild:${REGION}:${ACCOUNT_ID}:project/${name}`;
export const codebuildRoleName = (project: string) => `codebuild-${project}-service-role`;
export const pipelineRoleName = (pipeline: string) => `AWSCodePipelineServiceRole-${REGION}-${pipeline}`;
export const clusterArn = (name: string) => `arn:aws:ecs:${REGION}:${ACCOUNT_ID}:cluster/${name}`;
export const serviceArn = (cluster: string, name: string) => `arn:aws:ecs:${REGION}:${ACCOUNT_ID}:service/${cluster}/${name}`;
export const taskDefinitionArn = (td: string) => `arn:aws:ecs:${REGION}:${ACCOUNT_ID}:task-definition/${td}`;
export const tdName = (td: Pick<TaskDefinition, "family" | "revision">) => `${td.family}:${td.revision}`;
export const pipelineArn = (name: string) => `arn:aws:codepipeline:${REGION}:${ACCOUNT_ID}:${name}`;

export const DEFAULT_VPC = "vpc-0d1e2f3a4b5c6d7e8";
export const DEFAULT_SECURITY_GROUP = "sg-0123456789abcdef0";
export const DEFAULT_SUBNETS = [
  { id: "subnet-0a1b2c3d4e5f60001", az: "us-east-1a" },
  { id: "subnet-0a1b2c3d4e5f60002", az: "us-east-1b" },
  { id: "subnet-0a1b2c3d4e5f60003", az: "us-east-1c" },
];

/* ---------------------------------------------------------------------- */
/* The simulated source repository                                        */
/* ---------------------------------------------------------------------- */

export const BUILDSPEC = `version: 0.2

phases:
  pre_build:
    commands:
      - echo Installing dependencies and running unit tests
      - npm ci
      - npm test
      - echo Logging in to Amazon ECR
      - aws ecr get-login-password --region $AWS_DEFAULT_REGION | docker login --username AWS --password-stdin \${REPOSITORY_URI%%/*}
      - IMAGE_TAG=$(echo $CODEBUILD_RESOLVED_SOURCE_VERSION | cut -c 1-7)
  build:
    commands:
      - echo Building the Docker image
      - docker build -t $REPOSITORY_URI:$IMAGE_TAG .
  post_build:
    commands:
      - echo Pushing the Docker image
      - docker push $REPOSITORY_URI:$IMAGE_TAG
      - printf '[{"name":"web","imageUri":"%s"}]' $REPOSITORY_URI:$IMAGE_TAG > imagedefinitions.json

artifacts:
  files:
    - imagedefinitions.json
`;

export const DOCKERFILE = `FROM public.ecr.aws/docker/library/node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
ENV PORT=8080
EXPOSE 8080
USER node
CMD ["node", "src/server.js"]
`;

export const PACKAGE_JSON = `{
  "name": "booking-web",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "start": "node src/server.js",
    "test": "mocha tests"
  },
  "dependencies": {
    "express": "^4.21.2"
  },
  "devDependencies": {
    "mocha": "^10.8.2"
  }
}
`;

export const REPO_FILES: RepoFile[] = [
  { path: "src/", kind: "folder" },
  { path: "tests/", kind: "folder" },
  { path: "Dockerfile", kind: "file", content: DOCKERFILE },
  { path: "buildspec.yml", kind: "file", content: BUILDSPEC },
  { path: "package.json", kind: "file", content: PACKAGE_JSON },
];

/** The commits a learner pushes, in order. Later pushes reuse the last, passing shape. */
const COMMIT_PLAN: Array<Pick<Commit, "message" | "testsPass" | "changed">> = [
  { message: "Change booking button text", testsPass: false, changed: ["src/booking-button.js"] },
  { message: "Fix button test", testsPass: true, changed: ["tests/booking-button.test.js"] },
];

/** What the next "Push a commit (simulated)" will push. */
export function nextCommitPlan(state: CicdState): Pick<Commit, "message" | "testsPass" | "changed"> {
  const pushed = state.source.commits.length - 1;
  return COMMIT_PLAN[pushed] ?? { message: `Update booking page copy (${pushed - COMMIT_PLAN.length + 1})`, testsPass: true, changed: ["src/booking-page.js"] };
}

export const latestCommit = (state: CicdState) => state.source.commits[state.source.commits.length - 1];
export const findCommit = (state: CicdState, sha: string) => state.source.commits.find((commit) => commit.sha === sha);
/** The button text on a commit, for the test output. */
const buttonText = (state: CicdState, sha: string) => (state.source.commits.findIndex((commit) => commit.sha === sha) >= 1 ? "Reserve a table" : "Book now");

/* ---------------------------------------------------------------------- */
/* Initial state and lookups                                              */
/* ---------------------------------------------------------------------- */

export function createInitialCicdState(): CicdState {
  return {
    source: {
      name: LAB_REPO,
      branch: LAB_BRANCH,
      commits: [
        {
          sha: hashHex("booking-web:initial", 40),
          message: "Initial booking app",
          author: "Dana Reyes",
          at: SEED_TIME,
          testsPass: true,
          changed: ["Dockerfile", "buildspec.yml", "package.json", "src/", "tests/"],
        },
      ],
    },
    repositories: [],
    projects: [],
    builds: [],
    buildspecChecked: false,
    clusters: [],
    taskDefinitions: [],
    services: [],
    pipelines: [],
    seq: 0,
  };
}

export const findRepository = (state: CicdState, name: string) => state.repositories.find((repo) => repo.name === name);
export const findProject = (state: CicdState, name: string) => state.projects.find((project) => project.name === name);
export const findBuild = (state: CicdState, id: string) => state.builds.find((build) => build.id === id);
export const findCluster = (state: CicdState, name: string) => state.clusters.find((cluster) => cluster.name === name);
export const findService = (state: CicdState, cluster: string, name: string) => state.services.find((service) => service.cluster === cluster && service.name === name);
export const clusterServices = (state: CicdState, cluster: string) => state.services.filter((service) => service.cluster === cluster);
export const findPipeline = (state: CicdState, name: string) => state.pipelines.find((pipeline) => pipeline.name === name);
export function findTaskDefinition(state: CicdState, name: string): TaskDefinition | undefined {
  const [family, revision] = name.split(":");
  return state.taskDefinitions.find((td) => td.family === family && td.revision === Number(revision));
}
export const familyRevisions = (state: CicdState, family: string) =>
  state.taskDefinitions.filter((td) => td.family === family).sort((a, b) => b.revision - a.revision);
export const families = (state: CicdState) => [...new Set(state.taskDefinitions.map((td) => td.family))];
export const envValue = (project: BuildProject, name: string) => project.envVars.find((entry) => entry.name === name)?.value;
export const primaryDeployment = (service: EcsService) => service.deployments.find((deployment) => deployment.status === "PRIMARY");
export const runningCount = (service: EcsService) => service.tasks.filter((task) => task.status === "RUNNING").length;
export const pendingCount = (service: EcsService) => service.tasks.filter((task) => task.status === "PROVISIONING").length;
export const imageTagOf = (image: string) => (image.includes(":") ? image.slice(image.lastIndexOf(":") + 1) : "latest");

/* ---------------------------------------------------------------------- */
/* ECR                                                                    */
/* ---------------------------------------------------------------------- */

export interface CreateRepositoryInput {
  name: string;
  tagMutability: TagMutability;
  scanOnPush: boolean;
  encryption: Encryption;
}

const REPO_NAME = /^(?:[a-z0-9]+(?:[._-][a-z0-9]+)*\/)*[a-z0-9]+(?:[._-][a-z0-9]+)*$/;

export function validateRepositoryName(state: CicdState, raw: string): string | null {
  const name = raw.trim();
  if (!name) return "Enter a repository name.";
  if (name.length < 2 || name.length > 256) return "The repository name must be between 2 and 256 characters.";
  if (!REPO_NAME.test(name)) {
    return "The repository name can only contain lowercase letters, numbers, hyphens (-), underscores (_), periods (.) and forward slashes (/), and must start with a letter or number.";
  }
  if (findRepository(state, name)) return `A repository with name '${name}' already exists in the registry with id '${ACCOUNT_ID}'.`;
  return null;
}

const findings = (seed: string): ScanFindings => ({ critical: 0, high: 0, medium: 1 + (hashDigits(seed, 1).charCodeAt(0) % 2), low: 3 + (hashDigits(`${seed}l`, 1).charCodeAt(0) % 3) });
const imageSize = (seed: string) => 48 + Number(hashDigits(seed, 3)) / 100;

function newImage(repo: EcrRepository, tag: string, now: string, pushedBy: string): EcrImage {
  const seed = `${repo.name}:${tag}:${now}`;
  return {
    tag,
    digest: `sha256:${hashHex(seed, 64)}`,
    pushedAt: now,
    sizeMb: imageSize(seed),
    scanned: repo.scanOnPush,
    findings: repo.scanOnPush ? findings(seed) : null,
    pushedBy,
  };
}

export function createRepository(state: CicdState, input: CreateRepositoryInput, now: string): SimResult {
  const error = validateRepositoryName(state, input.name);
  if (error) return fail(error);
  const repo: EcrRepository = {
    name: input.name.trim(),
    tagMutability: input.tagMutability,
    scanOnPush: input.scanOnPush,
    encryption: input.encryption,
    images: [],
    createdAt: now,
  };
  // The team already pushed release 1.0.0 from a laptop, so there is an image to run first.
  if (repo.name === LAB_REPO) {
    repo.images = [newImage(repo, SEED_TAG, now, "Dana Reyes (pushed from a laptop, simulated)")];
  }
  return ok({ ...state, repositories: [...state.repositories, repo] });
}

export function updateRepository(state: CicdState, name: string, input: { tagMutability: TagMutability; scanOnPush: boolean }): SimResult {
  if (!findRepository(state, name)) return fail(`The repository with name '${name}' does not exist in the registry with id '${ACCOUNT_ID}'.`);
  return ok({ ...state, repositories: state.repositories.map((repo) => (repo.name === name ? { ...repo, ...input } : repo)) });
}

export function deleteRepository(state: CicdState, name: string): SimResult {
  if (!findRepository(state, name)) return fail(`The repository with name '${name}' does not exist in the registry with id '${ACCOUNT_ID}'.`);
  return ok({ ...state, repositories: state.repositories.filter((repo) => repo.name !== name) });
}

/* ---------------------------------------------------------------------- */
/* CodeBuild                                                              */
/* ---------------------------------------------------------------------- */

export interface CreateBuildProjectInput {
  name: string;
  description: string;
  sourceRepo: string;
  sourceBranch: string;
  os: BuildOs;
  privileged: boolean;
  ecrPermissions: boolean;
  envVars: EnvVar[];
  buildspecName: string;
}

export function validateProjectName(state: CicdState, raw: string): string | null {
  const name = raw.trim();
  if (!name) return "Enter a project name.";
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,254}$/.test(name)) {
    return "The project name must be 2 to 255 characters, start with a letter or number, and contain only letters, numbers, hyphens (-) and underscores (_).";
  }
  if (findProject(state, name)) return `Project already exists: ${projectArn(name)}`;
  return null;
}

function validateEnvVars(vars: EnvVar[]): string | null {
  const names = new Set<string>();
  for (const entry of vars) {
    const name = entry.name.trim();
    if (!name) return "Every environment variable needs a name.";
    if (name.startsWith("CODEBUILD_")) return `Environment variable names starting with CODEBUILD_ are reserved for CodeBuild: ${name}.`;
    if (names.has(name)) return `The environment variable ${name} is defined more than once.`;
    names.add(name);
  }
  return null;
}

const cleanVars = (vars: EnvVar[]) => vars.map((entry) => ({ name: entry.name.trim(), value: entry.value.trim() }));

export function createBuildProject(state: CicdState, input: CreateBuildProjectInput, now: string): SimResult {
  const nameError = validateProjectName(state, input.name);
  if (nameError) return fail(nameError);
  if (!input.sourceRepo) return fail("Choose the source repository for this project.");
  if (!input.sourceBranch.trim()) return fail("Enter the branch to build.");
  const varError = validateEnvVars(input.envVars);
  if (varError) return fail(varError);
  const name = input.name.trim();
  const project: BuildProject = {
    name,
    description: input.description.trim(),
    sourceRepo: input.sourceRepo,
    sourceBranch: input.sourceBranch.trim(),
    os: input.os,
    image: input.os === "Amazon Linux" ? BUILD_IMAGE : UBUNTU_IMAGE,
    privileged: input.privileged,
    roleName: codebuildRoleName(name),
    ecrPermissions: input.ecrPermissions,
    envVars: cleanVars(input.envVars),
    buildspecName: input.buildspecName.trim(),
    createdAt: now,
  };
  return ok({ ...state, projects: [...state.projects, project] });
}

export function updateEnvironment(state: CicdState, name: string, input: { privileged: boolean; ecrPermissions: boolean; envVars: EnvVar[] }): SimResult {
  if (!findProject(state, name)) return fail(`Project cannot be found: ${projectArn(name)}`);
  const varError = validateEnvVars(input.envVars);
  if (varError) return fail(varError);
  return ok({
    ...state,
    projects: state.projects.map((project) =>
      project.name === name ? { ...project, privileged: input.privileged, ecrPermissions: input.ecrPermissions, envVars: cleanVars(input.envVars) } : project,
    ),
  });
}

export function deleteBuildProject(state: CicdState, name: string): SimResult {
  if (!findProject(state, name)) return fail(`Project cannot be found: ${projectArn(name)}`);
  return ok({ ...state, projects: state.projects.filter((project) => project.name !== name) });
}

/** What "Validate buildspec" reports about the repository's buildspec.yml. */
export const BUILDSPEC_CHECKS: Array<{ label: string; detail: string }> = [
  { label: "Tests run before the image is built", detail: "pre_build runs npm ci and npm test. build runs docker build. A failing test stops the build before any image exists." },
  { label: "The image is tagged with the commit", detail: "IMAGE_TAG is the first 7 characters of CODEBUILD_RESOLVED_SOURCE_VERSION, so every commit gets its own tag." },
  { label: "The image is pushed to REPOSITORY_URI", detail: "post_build pushes to $REPOSITORY_URI:$IMAGE_TAG. Set REPOSITORY_URI on the project to your ECR repository URI." },
  { label: "imagedefinitions.json is the build artifact", detail: 'It names the container "web" and the new image URI. The ECS deploy action reads this file.' },
];

export function checkBuildspec(state: CicdState): SimResult {
  return ok({ ...state, buildspecChecked: true });
}

interface BuildOutcome {
  state: CicdState;
  build: Build;
}

/** Runs one build of `commit` with the project's settings. Builds finish at once, with real-looking logs. */
function executeBuild(state: CicdState, project: BuildProject, commit: Commit, initiator: string, now: string): BuildOutcome {
  const number = state.builds.filter((build) => build.project === project.name).length + 1;
  const id = `${project.name}:${uuid(`${project.name}:${number}:${commit.sha}`)}`;
  const srcDir = `/codebuild/output/src${hashDigits(id, 9)}/src`;
  const short = shortSha(commit.sha);
  const repoUri = envValue(project, "REPOSITORY_URI") ?? "";
  const imageUri = `${repoUri}:${short}`;
  const roleSession = `arn:aws:sts::${ACCOUNT_ID}:assumed-role/${project.roleName}/AWSCodeBuild-${hashHex(id, 8)}`;
  const logs: string[] = [
    `[Container] ${initiator === "learner" ? "Build started by sandbox-learner" : `Build started by ${initiator}`}`,
    "[Container] Running on CodeBuild On-demand",
    "[Container] Waiting for agent ping",
    "[Container] Waiting for DOWNLOAD_SOURCE",
    `[Container] Phase is DOWNLOAD_SOURCE`,
    `[Container] CODEBUILD_SRC_DIR=${srcDir}`,
    `[Container] Source: ${project.sourceRepo} (${project.sourceBranch}) at ${commit.sha}`,
  ];
  // A holder object, because the failure is recorded from inside failAt.
  const outcome: { phase: PhaseName | null; context: string | null; hint: string | null } = { phase: null, context: null, hint: null };
  let testsFailed = false;
  let pushedState = state;

  const failAt = (phase: PhaseName, code: string, message: string, explain: string) => {
    outcome.phase = phase;
    outcome.context = `${code}: ${message}`;
    outcome.hint = explain;
    logs.push(`[Container] Phase complete: ${phase} State: FAILED`, `[Container] Phase context status code: ${code} Message: ${message}`);
  };

  const buildspec = project.buildspecName || "buildspec.yml";
  if (buildspec !== "buildspec.yml") {
    logs.push(`[Container] YAML location is ${srcDir}/${buildspec}`);
    failAt(
      "DOWNLOAD_SOURCE",
      "YAML_FILE_ERROR",
      `stat ${srcDir}/${buildspec}: no such file or directory`,
      `CodeBuild looked for ${buildspec}, but the repository's file is buildspec.yml. Leave the buildspec name empty to use the default.`,
    );
  } else {
    logs.push(`[Container] YAML location is ${srcDir}/buildspec.yml`, "[Container] Processing environment variables", "[Container] Phase complete: DOWNLOAD_SOURCE State: SUCCEEDED");
    logs.push("[Container] Entering phase INSTALL", "[Container] Phase complete: INSTALL State: SUCCEEDED");
    logs.push(
      "[Container] Entering phase PRE_BUILD",
      "[Container] Running command echo Installing dependencies and running unit tests",
      "Installing dependencies and running unit tests",
      "[Container] Running command npm ci",
      "added 214 packages, and audited 215 packages in 6s",
      "found 0 vulnerabilities",
      "[Container] Running command npm test",
      "",
      "> booking-web@1.0.0 test",
      "> mocha tests",
      "",
      "  BookingButton",
      "    ✔ renders the booking form",
    );
    if (!commit.testsPass) {
      testsFailed = true;
      logs.push(
        "    1) shows the button text",
        "",
        "  1 passing (41ms)",
        "  1 failing",
        "",
        "  1) BookingButton",
        "       shows the button text:",
        "",
        `      AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:`,
        `      '${buttonText(state, commit.sha)}' !== 'Book now'`,
        "      at Context.<anonymous> (tests/booking-button.test.js:14:12)",
        "",
        "[Container] Command did not exit successfully npm test exit status 1",
      );
      failAt(
        "PRE_BUILD",
        "COMMAND_EXECUTION_ERROR",
        "Error while executing command: npm test. Reason: exit status 1",
        "A unit test failed, so CodeBuild stopped in pre_build. docker build never ran and no image was pushed. Fix the test and push again.",
      );
    } else {
      logs.push("    ✔ shows the button text", "", "  2 passing (38ms)", "");
      logs.push(
        "[Container] Running command echo Logging in to Amazon ECR",
        "Logging in to Amazon ECR",
        "[Container] Running command aws ecr get-login-password --region $AWS_DEFAULT_REGION | docker login --username AWS --password-stdin ${REPOSITORY_URI%%/*}",
      );
      const host = repoUri.split("/")[0];
      if (!project.privileged) {
        logs.push("Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?");
        failAt(
          "PRE_BUILD",
          "COMMAND_EXECUTION_ERROR",
          "Error while executing command: aws ecr get-login-password --region $AWS_DEFAULT_REGION | docker login --username AWS --password-stdin ${REPOSITORY_URI%%/*}. Reason: exit status 1",
          "The build container has no Docker daemon. Turn on privileged mode in the project's environment so CodeBuild can run docker commands.",
        );
      } else if (!project.ecrPermissions) {
        logs.push(
          `An error occurred (AccessDeniedException) when calling the GetAuthorizationToken operation: User: ${roleSession} is not authorized to perform: ecr:GetAuthorizationToken on resource: * because no identity-based policy allows the ecr:GetAuthorizationToken action`,
          "Error: Cannot perform an interactive login from a non TTY device",
        );
        failAt(
          "PRE_BUILD",
          "COMMAND_EXECUTION_ERROR",
          "Error while executing command: aws ecr get-login-password --region $AWS_DEFAULT_REGION | docker login --username AWS --password-stdin ${REPOSITORY_URI%%/*}. Reason: exit status 1",
          `The service role ${project.roleName} can't sign in to ECR. Give it ECR push permissions (AmazonEC2ContainerRegistryPowerUser) in the project's environment settings.`,
        );
      } else if (host !== ECR_HOST) {
        logs.push(
          repoUri
            ? `Error response from daemon: Get "https://${host}/v2/": dial tcp: lookup ${host}: no such host`
            : 'Error response from daemon: Get "https://registry-1.docker.io/v2/": unauthorized: incorrect username or password',
        );
        failAt(
          "PRE_BUILD",
          "COMMAND_EXECUTION_ERROR",
          "Error while executing command: aws ecr get-login-password --region $AWS_DEFAULT_REGION | docker login --username AWS --password-stdin ${REPOSITORY_URI%%/*}. Reason: exit status 1",
          repoUri
            ? `REPOSITORY_URI is "${repoUri}", which isn't an ECR repository URI. Set it to ${repositoryUri(LAB_REPO)}.`
            : `The project has no REPOSITORY_URI environment variable, so docker login has no registry. Add REPOSITORY_URI = ${repositoryUri(LAB_REPO)}.`,
        );
      } else {
        logs.push(
          "WARNING! Your password will be stored unencrypted in /root/.docker/config.json.",
          "Login Succeeded",
          "[Container] Running command IMAGE_TAG=$(echo $CODEBUILD_RESOLVED_SOURCE_VERSION | cut -c 1-7)",
          "[Container] Phase complete: PRE_BUILD State: SUCCEEDED",
          "[Container] Entering phase BUILD",
          "[Container] Running command echo Building the Docker image",
          "Building the Docker image",
          "[Container] Running command docker build -t $REPOSITORY_URI:$IMAGE_TAG .",
          "#1 [internal] load build definition from Dockerfile",
          "#2 [internal] load metadata for public.ecr.aws/docker/library/node:22-alpine",
          "#5 [2/5] WORKDIR /app",
          "#6 [3/5] COPY package*.json ./",
          "#7 [4/5] RUN npm ci --omit=dev",
          "#8 [5/5] COPY src ./src",
          `#9 naming to ${imageUri} done`,
          "[Container] Phase complete: BUILD State: SUCCEEDED",
          "[Container] Entering phase POST_BUILD",
          "[Container] Running command echo Pushing the Docker image",
          "Pushing the Docker image",
          "[Container] Running command docker push $REPOSITORY_URI:$IMAGE_TAG",
          `The push refers to repository [${repoUri}]`,
        );
        const repoName = repoUri.slice(ECR_HOST.length + 1);
        const repo = findRepository(state, repoName);
        const existing = repo?.images.find((image) => image.tag === short);
        if (!repo) {
          logs.push(`name unknown: The repository with name '${repoName}' does not exist in the registry with id '${ACCOUNT_ID}'`);
          failAt(
            "POST_BUILD",
            "COMMAND_EXECUTION_ERROR",
            "Error while executing command: docker push $REPOSITORY_URI:$IMAGE_TAG. Reason: exit status 1",
            `There is no ECR repository named ${repoName || "(empty)"}. Create it in ECR, or fix REPOSITORY_URI.`,
          );
        } else if (existing && repo.tagMutability === "IMMUTABLE") {
          logs.push(`tag invalid: The image tag '${short}' already exists in the '${repo.name}' repository and cannot be overwritten because the repository is immutable.`);
          failAt(
            "POST_BUILD",
            "COMMAND_EXECUTION_ERROR",
            "Error while executing command: docker push $REPOSITORY_URI:$IMAGE_TAG. Reason: exit status 1",
            `This commit's image (${short}) is already in ECR, and immutable tags can't be overwritten. That protects what's running. Push a new commit to build a new tag.`,
          );
        } else {
          const image = newImage(repo, short, now, `${project.roleName} (CodeBuild)`);
          logs.push(`${short}: digest: ${image.digest} size: 1789`);
          logs.push(
            `[Container] Running command printf '[{"name":"web","imageUri":"%s"}]' $REPOSITORY_URI:$IMAGE_TAG > imagedefinitions.json`,
            "[Container] Phase complete: POST_BUILD State: SUCCEEDED",
            "[Container] Entering phase UPLOAD_ARTIFACTS",
            "[Container] Expanding base directory path: .",
            "[Container] Assembling file list",
            "[Container] Expanding imagedefinitions.json",
            "[Container] Found 1 file(s)",
            "[Container] Phase complete: UPLOAD_ARTIFACTS State: SUCCEEDED",
          );
          pushedState = {
            ...state,
            repositories: state.repositories.map((entry) =>
              entry.name === repo.name ? { ...entry, images: [image, ...entry.images.filter((old) => old.tag !== short)] } : entry,
            ),
          };
        }
      }
    }
  }
  const failed = outcome.phase;
  const failedIndex = failed ? PHASES.indexOf(failed) : -1;
  const phases: BuildPhase[] = PHASES.map((name, index) => {
    const always = name === "FINALIZING" || name === "COMPLETED";
    const status: BuildPhase["status"] = failedIndex < 0 || index < failedIndex || always ? "SUCCEEDED" : index === failedIndex ? "FAILED" : "NOT_RUN";
    const durations: Partial<Record<PhaseName, number>> = { PROVISIONING: 4, DOWNLOAD_SOURCE: 2, PRE_BUILD: 14, BUILD: 38, POST_BUILD: 9, FINALIZING: 2 };
    return { name, status, durationSec: status === "NOT_RUN" ? 0 : durations[name] ?? 0, context: index === failedIndex ? outcome.context : null };
  });
  logs.push("[Container] Phase complete: FINALIZING State: SUCCEEDED");
  const build: Build = {
    id,
    number,
    project: project.name,
    commitSha: commit.sha,
    commitMessage: commit.message,
    initiator,
    status: failed ? "FAILED" : "SUCCEEDED",
    phases,
    logs,
    hint: outcome.hint,
    testsFailed,
    imageUri: failed ? null : imageUri,
    startedAt: now,
    durationSec: phases.reduce((sum, phase) => sum + phase.durationSec, 0),
  };
  return { state: { ...pushedState, builds: [build, ...pushedState.builds] }, build };
}

/** "Start build" in CodeBuild: builds the latest commit on the project's branch. */
export function startBuild(state: CicdState, projectName: string, now: string): SimResult {
  const project = findProject(state, projectName);
  if (!project) return fail(`Project cannot be found: ${projectArn(projectName)}`);
  return ok(executeBuild(state, project, latestCommit(state), "learner", now).state);
}

/* ---------------------------------------------------------------------- */
/* ECS: clusters, task definitions and services                           */
/* ---------------------------------------------------------------------- */

const ECS_NAME = /^[A-Za-z0-9_-]{1,255}$/;

export function createCluster(state: CicdState, input: { name: string; containerInsights: boolean }, now: string): SimResult {
  const name = input.name.trim();
  if (!name) return fail("Enter a cluster name.");
  if (!ECS_NAME.test(name)) return fail("Cluster names can have up to 255 letters (uppercase and lowercase), numbers, hyphens (-) and underscores (_).");
  if (findCluster(state, name)) return fail(`A cluster named ${name} already exists. Cluster names must be unique in the Region.`);
  return ok({ ...state, clusters: [...state.clusters, { name, containerInsights: input.containerInsights, createdAt: now }] });
}

/** Fargate's supported CPU and memory pairs, in CPU units and MiB. */
export const FARGATE_SIZES: Record<string, string[]> = {
  "256": ["512", "1024", "2048"],
  "512": ["1024", "2048", "3072", "4096"],
  "1024": ["2048", "3072", "4096", "5120", "6144", "7168", "8192"],
  "2048": ["4096", "5120", "6144", "7168", "8192", "16384"],
  "4096": ["8192", "16384", "30720"],
};
export const cpuLabel = (cpu: string) => `${Number(cpu) / 1024} vCPU`.replace(/^0\./, ".");
export const memoryLabel = (memory: string) => `${Number(memory) / 1024} GB`.replace(/^0\./, ".");

export interface TaskDefinitionInput {
  family: string;
  cpu: string;
  memory: string;
  containerName: string;
  image: string;
  port: number;
  executionRole: string;
}

export function registerTaskDefinition(state: CicdState, input: TaskDefinitionInput, now: string, registeredBy = "sandbox-learner"): SimResult {
  const family = input.family.trim();
  if (!family) return fail("Enter a task definition family name.");
  if (!ECS_NAME.test(family)) return fail("The task definition family can have up to 255 letters (uppercase and lowercase), numbers, hyphens (-) and underscores (_).");
  const allowed = FARGATE_SIZES[input.cpu];
  if (!allowed || !allowed.includes(input.memory)) {
    return fail(
      `Invalid CPU or memory value specified. For ${cpuLabel(input.cpu)}, Fargate supports ${(allowed ?? []).map(memoryLabel).join(", ")} of memory.`,
    );
  }
  const containerName = input.containerName.trim();
  if (!containerName) return fail("Enter a container name.");
  if (!/^[A-Za-z0-9_-]{1,255}$/.test(containerName)) return fail("Container names can have up to 255 letters, numbers, hyphens (-) and underscores (_).");
  const image = input.image.trim();
  if (!image) return fail("Enter an image URI for the container.");
  if (/\s/.test(image)) return fail("The image URI can't contain spaces.");
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) return fail("The container port must be a whole number from 1 to 65535.");
  const revision = (familyRevisions(state, family)[0]?.revision ?? 0) + 1;
  const td: TaskDefinition = {
    family,
    revision,
    cpu: input.cpu,
    memory: input.memory,
    container: { name: containerName, image, port: input.port },
    executionRole: input.executionRole,
    registeredBy,
    createdAt: now,
  };
  return ok({ ...state, taskDefinitions: [...state.taskDefinitions, td] });
}

/** Whether Fargate can pull `image`. Images in this account's ECR must exist; public images always pull. */
export function pullError(state: CicdState, image: string): string | null {
  if (!image.startsWith(`${ECR_HOST}/`)) return null;
  const rest = image.slice(ECR_HOST.length + 1);
  const repoName = rest.includes(":") ? rest.slice(0, rest.lastIndexOf(":")) : rest;
  const tag = imageTagOf(image);
  const repo = findRepository(state, repoName);
  if (repo && repo.images.some((entry) => entry.tag === tag)) return null;
  return `CannotPullContainerError: pull image manifest has been retried 7 time(s): failed to resolve ref ${ECR_HOST}/${repoName}:${tag}: ${ECR_HOST}/${repoName}:${tag}: not found`;
}

export interface CreateServiceInput {
  cluster: string;
  computeOption: ComputeOption;
  launchType: LaunchType;
  taskDefinition: string;
  name: string;
  desired: number;
  circuitBreaker: boolean;
  rollback: boolean;
  minHealthyPercent: number;
  maxPercent: number;
  subnets: string[];
  publicIp: boolean;
}

function newTasks(state: CicdState, service: string, deploymentId: string, td: string, count: number, now: string): { tasks: EcsTask[]; seq: number } {
  const tasks: EcsTask[] = [];
  let seq = state.seq;
  for (let index = 0; index < count; index += 1) {
    seq += 1;
    tasks.push({
      id: hashHex(`${service}:task:${seq}`, 32),
      taskDefinition: td,
      deploymentId,
      status: "PROVISIONING",
      stoppedReason: null,
      az: DEFAULT_SUBNETS[(seq - 1) % 2].az,
      startedAt: now,
    });
  }
  return { tasks, seq };
}

const deploymentId = (service: string, seq: number) => `ecs-svc/${hashDigits(`${service}:deployment:${seq}`, 19)}`;

function addEvents(service: EcsService, seq: number, now: string, messages: string[]): { events: ServiceEvent[]; seq: number } {
  let next = seq;
  const added = messages.map((message) => {
    next += 1;
    return { id: next, at: now, message };
  });
  return { events: [...added.reverse(), ...service.events], seq: next };
}

const startedMessage = (service: string, tasks: EcsTask[]) => `(service ${service}) has started ${tasks.length} tasks: ${tasks.map((task) => `(task ${task.id})`).join(" ")}.`;

export function createService(state: CicdState, input: CreateServiceInput, now: string): SimResult {
  const cluster = findCluster(state, input.cluster);
  if (!cluster) return fail(`Cluster not found: ${input.cluster}`);
  const name = input.name.trim();
  if (!name) return fail("Enter a service name.");
  if (!ECS_NAME.test(name)) return fail("Service names can have up to 255 letters (uppercase and lowercase), numbers, hyphens (-) and underscores (_).");
  if (findService(state, cluster.name, name)) return fail(`Creation of service was not idempotent. A service named ${name} already exists in cluster ${cluster.name}.`);
  const td = findTaskDefinition(state, input.taskDefinition);
  if (!td) return fail("Choose a task definition family and revision.");
  if (input.computeOption === "launch-type" && input.launchType === "EC2") {
    return fail(`No Container Instances were found in your cluster. Cluster ${cluster.name} only has AWS Fargate infrastructure, so choose the FARGATE launch type.`);
  }
  if (!Number.isInteger(input.desired) || input.desired < 0 || input.desired > 100) return fail("Desired tasks must be a whole number from 0 to 100.");
  if (input.subnets.length === 0) return fail("At least one subnet must be provided for a service that uses the awsvpc network mode.");
  if (input.minHealthyPercent < 0 || input.minHealthyPercent > 100) return fail("Min running tasks must be from 0 to 100 percent.");
  if (input.maxPercent < 100 || input.maxPercent > 200) return fail("Max running tasks must be from 100 to 200 percent.");
  const seq = state.seq + 1;
  const deployment: EcsDeployment = {
    id: deploymentId(name, seq),
    taskDefinition: tdName(td),
    status: "PRIMARY",
    rolloutState: "IN_PROGRESS",
    rolloutReason: "ECS deployment in progress.",
    desired: input.desired,
    createdAt: now,
    updatedAt: now,
  };
  const started = newTasks({ ...state, seq }, name, deployment.id, tdName(td), input.desired, now);
  const service: EcsService = {
    name,
    cluster: cluster.name,
    computeOption: input.computeOption,
    launchType: "FARGATE",
    taskDefinition: tdName(td),
    desired: input.desired,
    circuitBreaker: input.circuitBreaker,
    rollback: input.circuitBreaker && input.rollback,
    minHealthyPercent: input.minHealthyPercent,
    maxPercent: input.maxPercent,
    subnets: input.subnets,
    securityGroup: DEFAULT_SECURITY_GROUP,
    publicIp: input.publicIp,
    deployments: [deployment],
    tasks: started.tasks,
    events: [],
    createdAt: now,
  };
  const events = addEvents(service, started.seq, now, started.tasks.length ? [startedMessage(name, started.tasks)] : []);
  return ok({ ...state, seq: events.seq, services: [...state.services, { ...service, events: events.events }] });
}

/** Starts a rolling deployment of `td` on a service. */
function deployRevision(state: CicdState, service: EcsService, td: string, desired: number, now: string): { state: CicdState; deploymentId: string } {
  const seq = state.seq + 1;
  const deployment: EcsDeployment = {
    id: deploymentId(service.name, seq),
    taskDefinition: td,
    status: "PRIMARY",
    rolloutState: "IN_PROGRESS",
    rolloutReason: "ECS deployment in progress.",
    desired,
    createdAt: now,
    updatedAt: now,
  };
  const started = newTasks({ ...state, seq }, service.name, deployment.id, td, desired, now);
  const deployments = [deployment, ...service.deployments.map((entry) => (entry.status === "PRIMARY" ? { ...entry, status: "ACTIVE" as const } : entry))];
  const next: EcsService = { ...service, taskDefinition: td, desired, deployments, tasks: [...started.tasks, ...service.tasks] };
  const events = addEvents(next, started.seq, now, started.tasks.length ? [startedMessage(service.name, started.tasks)] : []);
  return {
    state: { ...state, seq: events.seq, services: state.services.map((entry) => (entry === service ? { ...next, events: events.events } : entry)) },
    deploymentId: deployment.id,
  };
}

export interface UpdateServiceInput {
  taskDefinition: string;
  desired: number;
  circuitBreaker: boolean;
  rollback: boolean;
}

export function updateService(state: CicdState, cluster: string, name: string, input: UpdateServiceInput, now: string): SimResult {
  const service = findService(state, cluster, name);
  if (!service) return fail(`Service not found: ${name}`);
  if (!findTaskDefinition(state, input.taskDefinition)) return fail("Choose a task definition revision.");
  if (!Number.isInteger(input.desired) || input.desired < 0 || input.desired > 100) return fail("Desired tasks must be a whole number from 0 to 100.");
  const configured: EcsService = { ...service, circuitBreaker: input.circuitBreaker, rollback: input.circuitBreaker && input.rollback };
  const withConfig = { ...state, services: state.services.map((entry) => (entry === service ? configured : entry)) };
  return ok(deployRevision(withConfig, configured, input.taskDefinition, input.desired, now).state);
}

/** One step of every rollout: new tasks start (or fail to pull), and finished deployments replace the old tasks. */
function advanceService(state: CicdState, service: EcsService, now: string): { service: EcsService; seq: number } {
  const primary = primaryDeployment(service);
  if (!primary || primary.rolloutState !== "IN_PROGRESS") return { service, seq: state.seq };
  const td = findTaskDefinition(state, primary.taskDefinition);
  const pull = td ? pullError(state, td.container.image) : "Task definition not found.";
  let seq = state.seq;
  const messages: string[] = [];
  let tasks = service.tasks.map((task) =>
    task.deploymentId === primary.id && task.status === "PROVISIONING"
      ? { ...task, status: pull ? ("STOPPED" as const) : ("RUNNING" as const), stoppedReason: pull }
      : task,
  );
  let deployments = service.deployments;
  let taskDefinition = service.taskDefinition;
  const short = (id: string) => id.replace("ecs-svc/", "");
  if (!pull) {
    tasks = tasks.map((task) =>
      task.deploymentId !== primary.id && task.status !== "STOPPED"
        ? { ...task, status: "STOPPED" as const, stoppedReason: `Scaling activity initiated by (deployment ${primary.id})` }
        : task,
    );
    const stopped = service.tasks.filter((task) => task.deploymentId !== primary.id && task.status !== "STOPPED");
    if (stopped.length) messages.push(`(service ${service.name}) has stopped ${stopped.length} running tasks: ${stopped.map((task) => `(task ${task.id})`).join(" ")}.`);
    deployments = deployments.map((entry) =>
      entry.id === primary.id
        ? { ...entry, rolloutState: "COMPLETED" as const, rolloutReason: "ECS deployment completed.", updatedAt: now }
        : entry.status === "INACTIVE"
          ? entry
          : { ...entry, status: "INACTIVE" as const, updatedAt: now },
    );
    messages.push(`(service ${service.name}) (deployment ${short(primary.id)}) deployment completed.`, `(service ${service.name}) has reached a steady state.`);
  } else {
    const failedTasks = tasks.filter((task) => task.deploymentId === primary.id && task.stoppedReason === pull && service.tasks.find((old) => old.id === task.id)?.status === "PROVISIONING");
    messages.push(`(service ${service.name}) stopped ${failedTasks.length} pending tasks: task failed to start. ${pull}`);
    if (service.circuitBreaker) {
      const previous = deployments.find((entry) => entry.status === "ACTIVE" && entry.rolloutState === "COMPLETED");
      deployments = deployments.map((entry) =>
        entry.id === primary.id
          ? { ...entry, status: service.rollback && previous ? ("INACTIVE" as const) : entry.status, rolloutState: "FAILED" as const, rolloutReason: "ECS deployment circuit breaker: tasks failed to start.", updatedAt: now }
          : entry,
      );
      messages.push(`(service ${service.name}) (deployment ${short(primary.id)}) deployment failed: tasks failed to start.`);
      if (service.rollback && previous) {
        deployments = deployments.map((entry) => (entry.id === previous.id ? { ...entry, status: "PRIMARY" as const, updatedAt: now } : entry));
        taskDefinition = previous.taskDefinition;
        messages.push(`(service ${service.name}) (deployment ${short(primary.id)}) rolling back to deployment ${short(previous.id)}.`, `(service ${service.name}) has reached a steady state.`);
      }
    } else {
      const retry = newTasks({ ...state, seq }, service.name, primary.id, primary.taskDefinition, primary.desired, now);
      seq = retry.seq;
      tasks = [...retry.tasks, ...tasks];
      messages.push(startedMessage(service.name, retry.tasks));
    }
  }
  // Keep the task list short: drop stopped tasks beyond the most recent ten.
  const live = tasks.filter((task) => task.status !== "STOPPED");
  const stoppedTasks = tasks.filter((task) => task.status === "STOPPED").slice(0, 10);
  const next: EcsService = { ...service, tasks: [...live, ...stoppedTasks], deployments, taskDefinition };
  const events = addEvents(next, seq, now, messages);
  return { service: { ...next, events: events.events }, seq: events.seq };
}

/* ---------------------------------------------------------------------- */
/* CodePipeline                                                           */
/* ---------------------------------------------------------------------- */

export interface CreatePipelineInput {
  name: string;
  executionMode: ExecutionMode;
  source: PipelineSource;
  build: { project: string } | null;
  deploy: PipelineDeploy | null;
}

export function validatePipelineName(state: CicdState, raw: string): string | null {
  const name = raw.trim();
  if (!name) return "Enter a pipeline name.";
  if (!/^[A-Za-z0-9.@_-]{1,100}$/.test(name)) return "Pipeline names can have up to 100 letters, numbers, periods (.), at signs (@), hyphens (-) and underscores (_).";
  if (findPipeline(state, name)) return `A pipeline with the name ${name} already exists in this account.`;
  return null;
}

const STAGE_ACTIONS: Record<StageName, string> = { Source: "Source", Build: "Build", Deploy: "Deploy" };

function pendingStages(pipeline: Pipeline): StageRun[] {
  const stages: StageRun[] = [{ name: "Source", action: STAGE_ACTIONS.Source, status: "NotRun", summary: "" }];
  if (pipeline.build) stages.push({ name: "Build", action: STAGE_ACTIONS.Build, status: "NotRun", summary: "" });
  if (pipeline.deploy) stages.push({ name: "Deploy", action: STAGE_ACTIONS.Deploy, status: "NotRun", summary: "" });
  return stages;
}

const replacePipeline = (state: CicdState, pipeline: Pipeline): CicdState => ({
  ...state,
  pipelines: state.pipelines.map((entry) => (entry.name === pipeline.name ? pipeline : entry)),
});

/** Runs an execution's stages. Builds finish at once; an ECS deploy stays in progress until the rollout finishes on Refresh. */
function runExecution(state: CicdState, pipelineName: string, executionId: string, now: string): CicdState {
  let current = state;
  const pipeline = findPipeline(current, pipelineName)!;
  const execution = pipeline.executions.find((entry) => entry.id === executionId)!;
  const stages = pendingStages(pipeline);
  const set = (name: StageName, patch: Partial<StageRun>) => {
    const index = stages.findIndex((stage) => stage.name === name);
    stages[index] = { ...stages[index], ...patch };
  };
  let status: ExecutionStatus = "InProgress";
  const commit = findCommit(current, execution.commitSha);
  if (!commit) {
    set("Source", { status: "Failed", summary: `The commit ${shortSha(execution.commitSha)} can't be found on ${pipeline.source.branch}.` });
    status = "Failed";
  } else {
    set("Source", { status: "Succeeded", summary: `${shortSha(commit.sha)}: ${commit.message}` });
  }
  let imageUri: string | null = null;
  if (status === "InProgress" && pipeline.build && commit) {
    const project = findProject(current, pipeline.build.project);
    if (!project) {
      set("Build", { status: "Failed", summary: `Project cannot be found: ${projectArn(pipeline.build.project)}` });
      status = "Failed";
    } else {
      const outcome = executeBuild(current, project, commit, `codepipeline/${pipeline.name}`, now);
      current = outcome.state;
      const failedPhase = outcome.build.phases.find((phase) => phase.status === "FAILED");
      if (outcome.build.status === "FAILED") {
        set("Build", {
          status: "Failed",
          buildId: outcome.build.id,
          summary: `Build terminated with state: FAILED. Phase: ${failedPhase?.name}, ${failedPhase?.context ?? ""}`,
        });
        status = "Failed";
      } else {
        imageUri = outcome.build.imageUri;
        set("Build", { status: "Succeeded", buildId: outcome.build.id, summary: `Pushed ${outcome.build.imageUri}` });
      }
    }
  }
  let ecsDeployment: string | undefined;
  if (status === "InProgress" && pipeline.deploy) {
    const deploy = pipeline.deploy;
    const service = findService(current, deploy.cluster, deploy.service);
    const td = service ? findTaskDefinition(current, service.taskDefinition) : undefined;
    if (!pipeline.build || !imageUri) {
      set("Deploy", { status: "Failed", summary: "Exception while trying to read the image artifact file from the artifact: SourceArtifact. Add a build stage that writes imagedefinitions.json." });
      status = "Failed";
    } else if (deploy.imageDefinitionsFile !== IMAGE_DEFINITIONS) {
      set("Deploy", { status: "Failed", summary: `Invalid action configuration: The image definition file ${deploy.imageDefinitionsFile} does not exist in the artifact BuildArtifact.` });
      status = "Failed";
    } else if (!service || !td) {
      set("Deploy", { status: "Failed", summary: `The Amazon ECS service ${deploy.service} does not exist in cluster ${deploy.cluster}.` });
      status = "Failed";
    } else if (td.container.name !== LAB_CONTAINER) {
      set("Deploy", {
        status: "Failed",
        summary: `Invalid action configuration: The AWS ECS container ${LAB_CONTAINER} does not exist in the task definition ${tdName(td)}. imagedefinitions.json names the container "web".`,
      });
      status = "Failed";
    } else {
      const registered = registerTaskDefinition(
        current,
        { family: td.family, cpu: td.cpu, memory: td.memory, containerName: td.container.name, image: imageUri, port: td.container.port, executionRole: td.executionRole },
        now,
        `codepipeline/${pipeline.name}`,
      );
      if (registered.ok) {
        current = registered.state;
        const revision = familyRevisions(current, td.family)[0];
        const started = deployRevision(current, findService(current, deploy.cluster, deploy.service)!, tdName(revision), service.desired, now);
        current = started.state;
        ecsDeployment = started.deploymentId;
        set("Deploy", { status: "InProgress", ecsDeploymentId: ecsDeployment, summary: `Deploying task definition ${tdName(revision)} to ${deploy.service}. Choose Refresh to follow the rollout.` });
      } else {
        set("Deploy", { status: "Failed", summary: registered.error });
        status = "Failed";
      }
    }
  }
  if (status === "InProgress" && !ecsDeployment) status = "Succeeded";
  const latest = findPipeline(current, pipelineName)!;
  return replacePipeline(current, {
    ...latest,
    executions: latest.executions.map((entry) => (entry.id === executionId ? { ...entry, status, stages } : entry)),
  });
}

/** Starts an execution, or queues it behind the one in progress. */
function startExecution(state: CicdState, pipelineName: string, commit: Commit, trigger: string, now: string): CicdState {
  const pipeline = findPipeline(state, pipelineName)!;
  const seq = state.seq + 1;
  const execution: Execution = {
    id: uuid(`${pipelineName}:execution:${seq}`),
    status: "Queued",
    trigger,
    commitSha: commit.sha,
    commitMessage: commit.message,
    startedAt: now,
    stages: pendingStages(pipeline),
  };
  const busy = pipeline.executions.some((entry) => entry.status === "InProgress");
  const older = pipeline.executions.map((entry) =>
    busy && pipeline.executionMode === "SUPERSEDED" && entry.status === "Queued" ? { ...entry, status: "Superseded" as const } : entry,
  );
  const next = replacePipeline({ ...state, seq }, { ...pipeline, executions: [execution, ...older] });
  return busy ? next : runExecution(next, pipelineName, execution.id, now);
}

export function createPipeline(state: CicdState, input: CreatePipelineInput, now: string): SimResult {
  const nameError = validatePipelineName(state, input.name);
  if (nameError) return fail(nameError);
  if (input.executionMode === "PARALLEL") return fail("Parallel mode isn't part of this lab. Choose Superseded or Queued.");
  if (input.source.repo !== state.source.name) return fail("Choose the source repository.");
  if (!input.source.branch.trim()) return fail("Enter a branch name.");
  if (!input.build && !input.deploy) return fail("A pipeline needs at least two stages. You can't skip both the build stage and the deploy stage.");
  if (input.build && !findProject(state, input.build.project)) return fail("Choose a CodeBuild project, or create one in CodeBuild first.");
  if (input.deploy) {
    if (!findCluster(state, input.deploy.cluster)) return fail("Choose an ECS cluster.");
    if (!findService(state, input.deploy.cluster, input.deploy.service)) return fail("Choose an ECS service in the cluster.");
  }
  const name = input.name.trim();
  const pipeline: Pipeline = {
    name,
    executionMode: input.executionMode,
    roleName: pipelineRoleName(name),
    source: { ...input.source, branch: input.source.branch.trim() },
    build: input.build,
    deploy: input.deploy ? { ...input.deploy, imageDefinitionsFile: input.deploy.imageDefinitionsFile.trim() || IMAGE_DEFINITIONS } : null,
    executions: [],
    createdAt: now,
  };
  const created = { ...state, pipelines: [...state.pipelines, pipeline] };
  return ok(startExecution(created, name, latestCommit(created), "CreatePipeline", now));
}

export function releaseChange(state: CicdState, pipelineName: string, now: string): SimResult {
  if (!findPipeline(state, pipelineName)) return fail(`The pipeline ${pipelineName} doesn't exist.`);
  return ok(startExecution(state, pipelineName, latestCommit(state), "StartPipelineExecution - Release change", now));
}

export function deletePipeline(state: CicdState, name: string): SimResult {
  if (!findPipeline(state, name)) return fail(`The pipeline ${name} doesn't exist.`);
  return ok({ ...state, pipelines: state.pipelines.filter((pipeline) => pipeline.name !== name) });
}

/** "Push a commit (simulated)": adds the next planned commit to main and triggers pipelines that watch it. */
export function pushCommit(state: CicdState, now: string): SimResult {
  const plan = nextCommitPlan(state);
  const index = state.source.commits.length;
  const commit: Commit = { ...plan, sha: hashHex(`booking-web:commit:${index}:${plan.message}`, 40), author: "Dana Reyes", at: now };
  let next: CicdState = { ...state, source: { ...state.source, commits: [...state.source.commits, commit] } };
  for (const pipeline of next.pipelines) {
    if (pipeline.source.triggerOnPush && pipeline.source.repo === next.source.name && pipeline.source.branch === next.source.branch) {
      next = startExecution(next, pipeline.name, commit, `Webhook - push to ${next.source.branch} (${shortSha(commit.sha)})`, now);
    }
  }
  return ok(next);
}

/** Pipelines that a push to main starts. */
export const watchingPipelines = (state: CicdState) =>
  state.pipelines.filter((pipeline) => pipeline.source.triggerOnPush && pipeline.source.repo === state.source.name && pipeline.source.branch === state.source.branch);

/**
 * "Refresh": advances every ECS rollout one step, then moves pipeline deploys
 * that were waiting on those rollouts, then starts queued executions.
 */
export function refresh(state: CicdState, now: string): SimResult {
  let current = state;
  for (const service of state.services) {
    const advanced = advanceService(current, findService(current, service.cluster, service.name)!, now);
    current = { ...current, seq: advanced.seq, services: current.services.map((entry) => (entry.cluster === service.cluster && entry.name === service.name ? advanced.service : entry)) };
  }
  for (const pipeline of current.pipelines) {
    let latest = findPipeline(current, pipeline.name)!;
    const executions = latest.executions.map((execution) => {
      const deploy = execution.stages.find((stage) => stage.name === "Deploy");
      if (execution.status !== "InProgress" || deploy?.status !== "InProgress" || !latest.deploy) return execution;
      const service = findService(current, latest.deploy.cluster, latest.deploy.service);
      const deployment = service?.deployments.find((entry) => entry.id === deploy.ecsDeploymentId);
      if (!service || !deployment) {
        return { ...execution, status: "Failed" as const, stages: execution.stages.map((stage) => (stage === deploy ? { ...stage, status: "Failed" as const, summary: "The ECS service was deleted during the deployment." } : stage)) };
      }
      if (deployment.rolloutState === "COMPLETED") {
        return {
          ...execution,
          status: "Succeeded" as const,
          stages: execution.stages.map((stage) => (stage === deploy ? { ...stage, status: "Succeeded" as const, summary: `Deployed ${deployment.taskDefinition} to ${service.name}. ${runningCount(service)} tasks running.` } : stage)),
        };
      }
      if (deployment.rolloutState === "FAILED") {
        return {
          ...execution,
          status: "Failed" as const,
          stages: execution.stages.map((stage) =>
            stage === deploy
              ? { ...stage, status: "Failed" as const, summary: `The ECS deployment circuit breaker stopped the rollout of ${deployment.taskDefinition} because tasks failed to start. The service kept ${service.taskDefinition}.` }
              : stage,
          ),
        };
      }
      return execution;
    });
    latest = { ...latest, executions };
    current = replacePipeline(current, latest);
    if (!latest.executions.some((entry) => entry.status === "InProgress")) {
      const queued = [...latest.executions].reverse().find((entry) => entry.status === "Queued");
      if (queued) current = runExecution(current, latest.name, queued.id, now);
    }
  }
  return ok(current);
}

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

export const labRepository = (state: CicdState) => findRepository(state, LAB_REPO);
export const labProject = (state: CicdState) => findProject(state, LAB_PROJECT);
export const labService = (state: CicdState) => findService(state, LAB_CLUSTER, LAB_SERVICE);
export const labPipeline = (state: CicdState) => findPipeline(state, LAB_PIPELINE);

function repositoryHint(state: CicdState): string | null {
  const repo = labRepository(state);
  if (!repo) return state.repositories.length ? `Name the repository exactly ${dyn(LAB_REPO)}.` : "In ECR, open Repositories and choose Create repository.";
  if (repo.tagMutability !== "IMMUTABLE") return "Tags are mutable, so a push could overwrite a tag that's running. Edit the repository and set Image tag mutability to Immutable.";
  if (!repo.scanOnPush) return "Scan on push is off. Edit the repository and turn on Scan on push so every new image is checked for vulnerabilities.";
  return null;
}

function buildHint(state: CicdState): string | null {
  const project = labProject(state);
  if (!project) return state.projects.length ? `Name the build project exactly ${dyn(LAB_PROJECT)}.` : "In CodeBuild, open Build projects and choose Create build project.";
  if (project.sourceRepo !== LAB_REPO || project.sourceBranch !== LAB_BRANCH) return `The project should build ${dyn(LAB_REPO)} on branch ${dyn(LAB_BRANCH)}.`;
  if (!project.privileged) return "Privileged mode is off, so docker commands fail with \"Cannot connect to the Docker daemon\". Edit the environment and turn it on.";
  if (!project.ecrPermissions) return `The service role can't push to ECR. Edit the environment and add ECR push permissions to ${dyn(project.roleName)}.`;
  const uri = envValue(project, "REPOSITORY_URI");
  if (!uri) return `Add the environment variable REPOSITORY_URI = ${dyn(repositoryUri(LAB_REPO))}. The buildspec pushes the image there.`;
  if (uri !== repositoryUri(LAB_REPO)) return `REPOSITORY_URI should be the repository URI ${dyn(repositoryUri(LAB_REPO))}, without a tag.`;
  if (project.buildspecName && project.buildspecName !== "buildspec.yml") return "Leave the buildspec name empty so CodeBuild uses buildspec.yml from the repository.";
  if (!state.buildspecChecked) return "Open the project's Buildspec tab and choose Validate buildspec to confirm the tests run before docker build.";
  return null;
}

function serviceProblems(state: CicdState): string | null {
  if (!findCluster(state, LAB_CLUSTER)) return state.clusters.length ? `Name the cluster exactly ${LAB_CLUSTER}.` : "In ECS, open Clusters and choose Create cluster. Name it booking and keep AWS Fargate.";
  const service = labService(state);
  if (!service) {
    if (!familyRevisions(state, LAB_FAMILY).length) {
      return `Create the task definition ${LAB_FAMILY} (Fargate, .25 vCPU, .5 GB) with container ${LAB_CONTAINER}, image ${repositoryUri(LAB_REPO)}:${SEED_TAG} and port ${LAB_PORT}.`;
    }
    return `Open the booking cluster, then on the Services tab choose Create. Name the service ${LAB_SERVICE}.`;
  }
  const td = findTaskDefinition(state, service.taskDefinition);
  if (!td || td.family !== LAB_FAMILY) return `The service should run the ${LAB_FAMILY} task definition.`;
  if (td.container.name !== LAB_CONTAINER) return `Name the container ${LAB_CONTAINER}. The buildspec writes that name into imagedefinitions.json. Create a new revision and update the service.`;
  if (!td.container.image.startsWith(`${repositoryUri(LAB_REPO)}:`)) return `The container image should come from your ECR repository, like ${repositoryUri(LAB_REPO)}:${SEED_TAG}.`;
  if (td.container.port !== LAB_PORT) return `The app listens on port ${LAB_PORT}. Create a new revision with container port ${LAB_PORT} and update the service.`;
  if (service.desired !== 2) return "Set Desired tasks to 2 so one task can keep serving while the other is replaced.";
  if (!service.circuitBreaker || !service.rollback) return "Turn on the deployment circuit breaker with rollback on failures (Update service).";
  const primary = primaryDeployment(service);
  if (runningCount(service) < service.desired) {
    const stopped = service.tasks.find((task) => task.deploymentId === primary?.id && task.stoppedReason);
    if (stopped && primary?.rolloutState !== "IN_PROGRESS") return `Tasks failed to start: ${stopped.stoppedReason}. Check the image URI and tag in the task definition.`;
    return "The tasks are starting. Choose Refresh on the service until 2 tasks are running.";
  }
  return null;
}

function pipelineHint(state: CicdState): string | null {
  const pipeline = labPipeline(state);
  if (!pipeline) return state.pipelines.length ? `Name the pipeline exactly ${dyn(LAB_PIPELINE)}.` : "In CodePipeline, open Pipelines and choose Create pipeline.";
  if (pipeline.source.repo !== LAB_REPO || pipeline.source.branch !== LAB_BRANCH) return `The source stage should use ${dyn(LAB_REPO)} on branch ${dyn(LAB_BRANCH)}.`;
  if (!pipeline.source.triggerOnPush) return "The pipeline doesn't start on push. Create it again with the push trigger turned on.";
  if (pipeline.build?.project !== LAB_PROJECT) return `The build stage should use the CodeBuild project ${dyn(LAB_PROJECT)}.`;
  if (!pipeline.deploy || pipeline.deploy.cluster !== LAB_CLUSTER || pipeline.deploy.service !== LAB_SERVICE) return `The deploy stage should use Amazon ECS, cluster ${dyn(LAB_CLUSTER)} and service ${dyn(LAB_SERVICE)}.`;
  if (pipeline.deploy.imageDefinitionsFile !== IMAGE_DEFINITIONS) return `The image definitions file should be ${dyn(IMAGE_DEFINITIONS)}, the artifact the buildspec writes.`;
  return null;
}

/** The failing push the pipeline caught, and the later commit it shipped. */
export function shipProgress(state: CicdState): { failed: Execution | null; shipped: Execution | null } {
  const pipeline = labPipeline(state);
  if (!pipeline) return { failed: null, shipped: null };
  const ordered = [...pipeline.executions].reverse();
  const index = (sha: string) => state.source.commits.findIndex((commit) => commit.sha === sha);
  const failedIndex = ordered.findIndex((execution) => {
    const build = execution.stages.find((stage) => stage.name === "Build");
    const commit = findCommit(state, execution.commitSha);
    return execution.status === "Failed" && build?.status === "Failed" && commit && !commit.testsPass;
  });
  if (failedIndex < 0) return { failed: null, shipped: null };
  const failed = ordered[failedIndex];
  const service = labService(state);
  const primary = service ? primaryDeployment(service) : undefined;
  const td = primary ? findTaskDefinition(state, primary.taskDefinition) : undefined;
  const shipped =
    ordered
      .slice(failedIndex + 1)
      .reverse()
      .find(
        (execution) =>
          execution.status === "Succeeded" &&
          index(execution.commitSha) > index(failed.commitSha) &&
          td !== undefined &&
          primary?.rolloutState === "COMPLETED" &&
          imageTagOf(td.container.image) === shortSha(execution.commitSha) &&
          service !== undefined &&
          runningCount(service) >= service.desired,
      ) ?? null;
  return { failed, shipped };
}

function shipHint(state: CicdState, pipelineDone: boolean): string | null {
  if (!pipelineDone) return "Finish the pipeline first.";
  const { failed, shipped } = shipProgress(state);
  if (!failed) return "Open Source repository (simulated) or the pipeline page and choose Push a commit (simulated). Watch the Build stage.";
  if (shipped) return null;
  const pipeline = labPipeline(state)!;
  const inProgress = pipeline.executions.find((entry) => entry.status === "InProgress" || entry.status === "Queued");
  if (inProgress) return "The fix is deploying. Choose Refresh on the pipeline until the Deploy stage succeeds.";
  return "The failing test stopped the build. Push the fix with Push a commit (simulated), then choose Refresh until Deploy succeeds.";
}

export function containerCicdAwsTasks(state: CicdState): LabTask[] {
  const repoHint = repositoryHint(state);
  const projectHint = buildHint(state);
  const svcHint = serviceProblems(state);
  const pipeHint = pipelineHint(state);
  const pipelineDone = pipeHint === null;
  const shipping = shipHint(state, pipelineDone);
  return [
    {
      id: "create-repository",
      title: "Create the ECR repository",
      detail: `In Elastic Container Registry, create a private repository named ${LAB_REPO}. Set Image tag mutability to Immutable, turn on Scan on push, and keep AES-256 encryption. The team's release ${SEED_TAG} image appears in it.`,
      done: repoHint === null,
      hint: repoHint,
    },
    {
      id: "create-build",
      title: "Create the build project",
      detail: `In CodeBuild, create ${LAB_PROJECT} from the ${LAB_REPO} repository (branch ${LAB_BRANCH}) on an Amazon Linux managed image. Turn on privileged mode for Docker, give the new service role ECR push permissions, add REPOSITORY_URI = ${repositoryUri(LAB_REPO)}, and use the buildspec file. Then validate the buildspec: npm test runs in pre_build, before docker build.`,
      done: projectHint === null,
      hint: projectHint,
    },
    {
      id: "create-service",
      title: "Create the ECS service",
      detail: `In Elastic Container Service, create the Fargate cluster ${LAB_CLUSTER} and the task definition ${LAB_FAMILY} (.25 vCPU, .5 GB, container ${LAB_CONTAINER}, image ${LAB_REPO}:${SEED_TAG}, port ${LAB_PORT}). In the cluster's Services tab, create ${LAB_SERVICE} with 2 desired tasks, a rolling update and the circuit breaker with rollback. Choose Refresh until both tasks run.`,
      done: svcHint === null,
      hint: svcHint,
    },
    {
      id: "create-pipeline",
      title: "Create the pipeline",
      detail: `In CodePipeline, build a custom pipeline named ${LAB_PIPELINE}: source ${LAB_REPO} (${LAB_BRANCH}, start on push), build with ${LAB_PROJECT}, skip the test stage, and deploy to Amazon ECS (${LAB_CLUSTER} / ${LAB_SERVICE}) with ${IMAGE_DEFINITIONS}. The first run starts right away.`,
      done: pipelineDone,
      hint: pipeHint,
    },
    {
      id: "ship-change",
      title: "Ship a change through the pipeline",
      detail:
        "Choose Push a commit (simulated) to push \"Change booking button text\". Its unit test fails, so the build stops and nothing ships. Push again to send \"Fix button test\", then choose Refresh until Deploy succeeds and ECS runs the new image.",
      done: shipping === null,
      hint: shipping,
    },
  ];
}

export function containerCicdAwsResources(state: CicdState): ProjectResource[] {
  const repo = labRepository(state);
  const project = labProject(state);
  const service = labService(state);
  const pipeline = labPipeline(state);
  const td = service ? findTaskDefinition(state, service.taskDefinition) : undefined;
  const { failed, shipped } = shipProgress(state);
  const stages = pipeline
    ? [
        `Source (${pipeline.source.repo}, ${pipeline.source.branch})`,
        pipeline.build ? `Build (${pipeline.build.project})` : null,
        pipeline.deploy ? `Deploy (Amazon ECS ${pipeline.deploy.cluster}/${pipeline.deploy.service})` : null,
      ]
        .filter(Boolean)
        .join(", ")
    : "";
  return [
    {
      label: "ECR repository",
      value: repo
        ? `${repositoryUri(repo.name)} (private, ${repo.tagMutability === "IMMUTABLE" ? "immutable tags" : "mutable tags"}, scan on push ${repo.scanOnPush ? "on" : "off"}, ${repo.encryption === "AES256" ? "AES-256" : "AWS KMS"})`
        : "Not created",
    },
    {
      label: "Build project",
      value: project
        ? `${project.name} (${project.os}, privileged mode ${project.privileged ? "on" : "off"}, ${project.ecrPermissions ? "ECR push permissions" : "no ECR permissions"})`
        : "Not created",
    },
    {
      label: "ECS service",
      value: service ? `${service.name} in cluster ${service.cluster} (Fargate, ${service.desired} desired tasks, circuit breaker ${service.circuitBreaker ? (service.rollback ? "with rollback" : "without rollback") : "off"})` : "Not created",
    },
    { label: "Pipeline", value: pipeline ? `${pipeline.name}: ${stages}` : "Not created" },
    { label: "Deployed image", value: td ? `${LAB_REPO}:${imageTagOf(td.container.image)} (task definition ${tdName(td)})` : "Not deployed" },
    {
      label: "Failed then fixed",
      value: failed
        ? `${shortSha(failed.commitSha)} "${failed.commitMessage}" failed npm test (1 failing), so no image was built or deployed.${shipped ? ` ${shortSha(shipped.commitSha)} "${shipped.commitMessage}" passed and rolled out to ECS.` : ""}`
        : "No failed build yet",
    },
  ];
}
