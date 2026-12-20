
import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  checkBuildspec,
  containerCicdAwsResources,
  containerCicdAwsTasks,
  createBuildProject,
  createCluster,
  createInitialCicdState,
  createPipeline,
  createRepository,
  createService,
  findService,
  IMAGE_DEFINITIONS,
  labPipeline,
  labRepository,
  labService,
  latestCommit,
  nextCommitPlan,
  primaryDeployment,
  pushCommit,
  refresh,
  registerTaskDefinition,
  releaseChange,
  repositoryUri,
  runningCount,
  SEED_TAG,
  shortSha,
  startBuild,
  updateEnvironment,
  updateRepository,
  updateService,
  type CicdState,
  type CreateBuildProjectInput,
  type CreatePipelineInput,
  type CreateServiceInput,
  type SimResult,
} from "./container-cicd-aws-sim";

const NOW = "2025-03-01T10:00:00.000Z";
const URI = repositoryUri("booking-web");

function must(result: SimResult): CicdState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
function error(result: SimResult): string {
  if (result.ok) throw new Error("Expected the action to fail");
  return result.error;
}
const done = (state: CicdState) => Object.fromEntries(containerCicdAwsTasks(state).map((task) => [task.id, task.done]));

const project = (patch: Partial<CreateBuildProjectInput> = {}): CreateBuildProjectInput => ({
  name: "booking-web-build",
  description: "",
  sourceRepo: "booking-web",
  sourceBranch: "main",
  os: "Amazon Linux",
  privileged: true,
  ecrPermissions: true,
  envVars: [{ name: "REPOSITORY_URI", value: URI }],
  buildspecName: "",
  ...patch,
});
const serviceInput = (patch: Partial<CreateServiceInput> = {}): CreateServiceInput => ({
  cluster: "booking",
  computeOption: "launch-type",
  launchType: "FARGATE",
  taskDefinition: "booking-web:1",
  name: "booking-web-svc",
  desired: 2,
  circuitBreaker: true,
  rollback: true,
  minHealthyPercent: 100,
  maxPercent: 200,
  subnets: ["subnet-0a1b2c3d4e5f60001", "subnet-0a1b2c3d4e5f60002"],
  publicIp: true,
  ...patch,
});
const pipelineInput = (patch: Partial<CreatePipelineInput> = {}): CreatePipelineInput => ({
  name: "booking-web-pipeline",
  executionMode: "QUEUED",
  source: { repo: "booking-web", branch: "main", triggerOnPush: true },
  build: { project: "booking-web-build" },
  deploy: { cluster: "booking", service: "booking-web-svc", imageDefinitionsFile: IMAGE_DEFINITIONS },
  ...patch,
});

function withRepo(state = createInitialCicdState()) {
  return must(createRepository(state, { name: "booking-web", tagMutability: "IMMUTABLE", scanOnPush: true, encryption: "AES256" }, NOW));
}
function withProject() {
  return must(checkBuildspec(must(createBuildProject(withRepo(), project(), NOW))));
}
function withService() {
  let state = must(createCluster(withProject(), { name: "booking", containerInsights: false }, NOW));
  state = must(
    registerTaskDefinition(state, { family: "booking-web", cpu: "256", memory: "512", containerName: "web", image: `${URI}:${SEED_TAG}`, port: 8080, executionRole: "ecsTaskExecutionRole" }, NOW),
  );
  return must(refresh(must(createService(state, serviceInput(), NOW)), NOW));
}
function withPipeline() {
  return must(refresh(must(createPipeline(withService(), pipelineInput(), NOW)), NOW));
}

describe("ECR repositories", () => {
  it("creates the private repository with the seeded 1.0.0 image", () => {
    const state = withRepo();
    const repo = labRepository(state)!;
    expect(repo.images.map((image) => image.tag)).toEqual([SEED_TAG]);
    expect(repo.images[0].scanned).toBe(true);
    expect(done(state)["create-repository"]).toBe(true);
  });

  it("rejects bad and duplicate names", () => {
    const state = withRepo();
    expect(error(createRepository(state, { name: "Booking Web", tagMutability: "IMMUTABLE", scanOnPush: true, encryption: "AES256" }, NOW))).toMatch(/lowercase/);
    expect(error(createRepository(state, { name: "booking-web", tagMutability: "IMMUTABLE", scanOnPush: true, encryption: "AES256" }, NOW))).toMatch(/already exists/);
  });

  it("only counts immutable tags with scan on push, and editing fixes it", () => {
    let state = must(createRepository(createInitialCicdState(), { name: "booking-web", tagMutability: "MUTABLE", scanOnPush: false, encryption: "AES256" }, NOW));
    expect(plainGuideText(containerCicdAwsTasks(state)[0].hint ?? "")).toMatch(/Immutable/);
    state = must(updateRepository(state, "booking-web", { tagMutability: "IMMUTABLE", scanOnPush: false }));
    expect(plainGuideText(containerCicdAwsTasks(state)[0].hint ?? "")).toMatch(/Scan on push/);
    state = must(updateRepository(state, "booking-web", { tagMutability: "IMMUTABLE", scanOnPush: true }));
    expect(done(state)["create-repository"]).toBe(true);
  });
});

describe("CodeBuild", () => {
  it("builds, tests and pushes the commit's image", () => {
    const state = must(startBuild(withProject(), "booking-web-build", NOW));
    const build = state.builds[0];
    expect(build.status).toBe("SUCCEEDED");
    expect(build.logs.join("\n")).toMatch(/2 passing/);
    const tag = shortSha(latestCommit(state).sha);
    expect(build.imageUri).toBe(`${URI}:${tag}`);
    expect(labRepository(state)!.images[0].tag).toBe(tag);
  });

  it("fails without privileged mode with the Docker daemon error", () => {
    const state = must(startBuild(must(createBuildProject(withRepo(), project({ privileged: false }), NOW)), "booking-web-build", NOW));
    const build = state.builds[0];
    expect(build.status).toBe("FAILED");
    expect(build.logs.join("\n")).toMatch(/Cannot connect to the Docker daemon/);
    expect(build.phases.find((phase) => phase.status === "FAILED")?.name).toBe("PRE_BUILD");
    expect(done(must(checkBuildspec(state)))["create-build"]).toBe(false);
  });

  it("fails without ECR permissions with AccessDeniedException", () => {
    const state = must(startBuild(must(createBuildProject(withRepo(), project({ ecrPermissions: false }), NOW)), "booking-web-build", NOW));
    expect(state.builds[0].logs.join("\n")).toMatch(/not authorized to perform: ecr:GetAuthorizationToken/);
  });

  it("explains a missing REPOSITORY_URI and a missing repository", () => {
    let state = must(startBuild(must(createBuildProject(withRepo(), project({ envVars: [] }), NOW)), "booking-web-build", NOW));
    expect(plainGuideText(state.builds[0].hint ?? "")).toMatch(/no REPOSITORY_URI/);
    state = must(startBuild(must(createBuildProject(createInitialCicdState(), project(), NOW)), "booking-web-build", NOW));
    expect(state.builds[0].logs.join("\n")).toMatch(/name unknown: The repository with name 'booking-web' does not exist/);
  });

  it("refuses to overwrite an immutable tag", () => {
    let state = must(startBuild(withProject(), "booking-web-build", NOW));
    state = must(startBuild(state, "booking-web-build", NOW));
    expect(state.builds[0].status).toBe("FAILED");
    expect(state.builds[0].logs.join("\n")).toMatch(/cannot be overwritten because the repository is immutable/);
  });

  it("needs privileged mode, ECR access, REPOSITORY_URI and a buildspec check", () => {
    let state = must(createBuildProject(withRepo(), project({ privileged: false, ecrPermissions: false, envVars: [] }), NOW));
    expect(plainGuideText(containerCicdAwsTasks(state)[1].hint ?? "")).toMatch(/Privileged mode/);
    state = must(updateEnvironment(state, "booking-web-build", { privileged: true, ecrPermissions: false, envVars: [] }));
    expect(plainGuideText(containerCicdAwsTasks(state)[1].hint ?? "")).toMatch(/ECR push permissions/);
    state = must(updateEnvironment(state, "booking-web-build", { privileged: true, ecrPermissions: true, envVars: [{ name: "REPOSITORY_URI", value: URI }] }));
    expect(plainGuideText(containerCicdAwsTasks(state)[1].hint ?? "")).toMatch(/Validate buildspec/);
    expect(done(must(checkBuildspec(state)))["create-build"]).toBe(true);
    expect(error(updateEnvironment(state, "booking-web-build", { privileged: true, ecrPermissions: true, envVars: [{ name: "CODEBUILD_X", value: "1" }] }))).toMatch(/reserved/);
  });
});

describe("ECS", () => {
  it("rejects Fargate sizes that don't exist and EC2 on a Fargate cluster", () => {
    const state = must(createCluster(withProject(), { name: "booking", containerInsights: false }, NOW));
    expect(
      error(registerTaskDefinition(state, { family: "booking-web", cpu: "256", memory: "4096", containerName: "web", image: `${URI}:1.0.0`, port: 8080, executionRole: "ecsTaskExecutionRole" }, NOW)),
    ).toMatch(/Invalid CPU or memory/);
    const registered = must(
      registerTaskDefinition(state, { family: "booking-web", cpu: "256", memory: "512", containerName: "web", image: `${URI}:1.0.0`, port: 8080, executionRole: "ecsTaskExecutionRole" }, NOW),
    );
    expect(error(createService(registered, serviceInput({ launchType: "EC2" }), NOW))).toMatch(/No Container Instances/);
  });

  it("starts tasks on Refresh and finishes the service task", () => {
    let state = must(createCluster(withProject(), { name: "booking", containerInsights: false }, NOW));
    state = must(
      registerTaskDefinition(state, { family: "booking-web", cpu: "256", memory: "512", containerName: "web", image: `${URI}:1.0.0`, port: 8080, executionRole: "ecsTaskExecutionRole" }, NOW),
    );
    state = must(createService(state, serviceInput(), NOW));
    expect(labService(state)!.tasks.map((task) => task.status)).toEqual(["PROVISIONING", "PROVISIONING"]);
    expect(done(state)["create-service"]).toBe(false);
    state = must(refresh(state, NOW));
    expect(runningCount(labService(state)!)).toBe(2);
    expect(done(state)["create-service"]).toBe(true);
  });

  it("stops tasks whose image tag isn't in ECR, and the circuit breaker rolls back", () => {
    let state = withService();
    state = must(
      registerTaskDefinition(state, { family: "booking-web", cpu: "256", memory: "512", containerName: "web", image: `${URI}:9.9.9`, port: 8080, executionRole: "ecsTaskExecutionRole" }, NOW),
    );
    state = must(updateService(state, "booking", "booking-web-svc", { taskDefinition: "booking-web:2", desired: 2, circuitBreaker: true, rollback: true }, NOW));
    state = must(refresh(state, NOW));
    const service = labService(state)!;
    expect(service.events.map((event) => event.message).join("\n")).toMatch(/CannotPullContainerError/);
    expect(service.taskDefinition).toBe("booking-web:1");
    expect(primaryDeployment(service)?.taskDefinition).toBe("booking-web:1");
    expect(runningCount(service)).toBe(2);
  });

  it("asks for the circuit breaker with rollback", () => {
    let state = withService();
    state = must(updateService(state, "booking", "booking-web-svc", { taskDefinition: "booking-web:1", desired: 2, circuitBreaker: false, rollback: false }, NOW));
    expect(plainGuideText(containerCicdAwsTasks(state)[2].hint ?? "")).toMatch(/circuit breaker/);
  });
});

describe("CodePipeline", () => {
  it("runs the first execution on creation and deploys the commit on Refresh", () => {
    let state = must(createPipeline(withService(), pipelineInput(), NOW));
    const execution = labPipeline(state)!.executions[0];
    expect(execution.trigger).toBe("CreatePipeline");
    expect(execution.stages.map((stage) => [stage.name, stage.status])).toEqual([
      ["Source", "Succeeded"],
      ["Build", "Succeeded"],
      ["Deploy", "InProgress"],
    ]);
    expect(done(state)["create-pipeline"]).toBe(true);
    state = must(refresh(state, NOW));
    expect(labPipeline(state)!.executions[0].status).toBe("Succeeded");
    expect(labService(state)!.taskDefinition).toBe("booking-web:2");
  });

  it("rejects pipelines without the build and deploy stages", () => {
    expect(error(createPipeline(withService(), pipelineInput({ build: null, deploy: null }), NOW))).toMatch(/at least two stages/);
  });

  it("fails the deploy stage when the image definitions file name is wrong", () => {
    const state = must(createPipeline(withService(), pipelineInput({ deploy: { cluster: "booking", service: "booking-web-svc", imageDefinitionsFile: "images.json" } }), NOW));
    const deploy = labPipeline(state)!.executions[0].stages[2];
    expect(deploy.status).toBe("Failed");
    expect(deploy.summary).toMatch(/images.json does not exist/);
    expect(done(state)["create-pipeline"]).toBe(false);
  });

  it("stops a failing test in Build, then ships the fix", () => {
    let state = withPipeline();
    expect(nextCommitPlan(state).message).toBe("Change booking button text");
    state = must(pushCommit(state, NOW));
    const failed = labPipeline(state)!.executions[0];
    expect(failed.status).toBe("Failed");
    expect(failed.stages.map((stage) => stage.status)).toEqual(["Succeeded", "Failed", "NotRun"]);
    expect(state.builds[0].logs.join("\n")).toMatch(/1 failing/);
    expect(state.builds[0].imageUri).toBeNull();
    expect(labRepository(state)!.images.some((image) => image.tag === shortSha(latestCommit(state).sha))).toBe(false);
    expect(labService(state)!.taskDefinition).toBe("booking-web:2");
    expect(done(state)["ship-change"]).toBe(false);

    state = must(pushCommit(state, NOW));
    const fix = latestCommit(state);
    expect(fix.message).toBe("Fix button test");
    expect(labPipeline(state)!.executions[0].stages[2].status).toBe("InProgress");
    expect(done(state)["ship-change"]).toBe(false);
    state = must(refresh(state, NOW));
    const service = findService(state, "booking", "booking-web-svc")!;
    expect(service.taskDefinition).toBe("booking-web:3");
    expect(runningCount(service)).toBe(2);
    expect(done(state)).toEqual({ "create-repository": true, "create-build": true, "create-service": true, "create-pipeline": true, "ship-change": true });

    const resources = Object.fromEntries(containerCicdAwsResources(state).map((row) => [row.label, row.value]));
    expect(resources["Deployed image"]).toBe(`booking-web:${shortSha(fix.sha)} (task definition booking-web:3)`);
    expect(resources["Failed then fixed"]).toMatch(/Change booking button text" failed npm test/);
    expect(resources["Failed then fixed"]).toMatch(/Fix button test" passed/);
    expect(containerCicdAwsResources(state)).toHaveLength(6);
  });

  it("queues a release while a deploy is in progress", () => {
    let state = must(createPipeline(withService(), pipelineInput(), NOW));
    state = must(releaseChange(state, "booking-web-pipeline", NOW));
    expect(labPipeline(state)!.executions.map((execution) => execution.status)).toEqual(["Queued", "InProgress"]);
    state = must(refresh(state, NOW));
    // The queued run builds the same commit again: immutable tags refuse the push.
    const [second, first] = labPipeline(state)!.executions;
    expect(first.status).toBe("Succeeded");
    expect(second.status).toBe("Failed");
    expect(second.stages[1].summary).toMatch(/POST_BUILD/);
  });

  it("only triggers on push when the trigger is on", () => {
    let state = must(createPipeline(withService(), pipelineInput({ source: { repo: "booking-web", branch: "main", triggerOnPush: false } }), NOW));
    state = must(refresh(state, NOW));
    state = must(pushCommit(state, NOW));
    expect(labPipeline(state)!.executions).toHaveLength(1);
    expect(plainGuideText(containerCicdAwsTasks(state)[3].hint ?? "")).toMatch(/push trigger/);
  });
});
