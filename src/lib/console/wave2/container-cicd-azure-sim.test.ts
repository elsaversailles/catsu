import { hintMatching } from "@/lib/labs/guide-text-matchers";
import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  activeRevision,
  APP_PORT,
  appUrl,
  commitWorkflow,
  connectContinuousDeployment,
  containerCicdAzureResources,
  containerCicdAzureTasks,
  createContainerApp,
  createInitialCicdState,
  createRegistry,
  defaultCdInput,
  defaultCreateAppInput,
  defaultCreateRegistryInput,
  deleteContainerApp,
  disconnectContinuousDeployment,
  findApp,
  findRegistry,
  gateChecks,
  parseWorkflow,
  pushCommit,
  registryRoleAssignments,
  RESOURCE_GROUP,
  revisionHealth,
  setAdminUser,
  signInToGitHub,
  updateIngress,
  updateScale,
  validateCreateApp,
  validateRegistryName,
  type CdInput,
  type CicdState,
  type CreateAppInput,
  type SimResult,
} from "./container-cicd-azure-sim";

const NOW = "2025-03-14T10:00:00.000Z";

function ok(result: SimResult): CicdState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

function errorOf(result: SimResult): string {
  if (result.ok) {
    throw new Error("Expected an error");
  }
  return result.error;
}

const done = (state: CicdState) => containerCicdAzureTasks(state).map((task) => task.done);
const task = (state: CicdState, id: string) => containerCicdAzureTasks(state).find((item) => item.id === id)!;

function withRegistry(): CicdState {
  return ok(createRegistry(createInitialCicdState(), { ...defaultCreateRegistryInput(), resourceGroup: RESOURCE_GROUP, name: "crbookingwebva", sku: "Basic" }, NOW));
}

const goodApp = (change: Partial<CreateAppInput> = {}): CreateAppInput => ({
  ...defaultCreateAppInput(),
  resourceGroup: RESOURCE_GROUP,
  name: "ca-booking-web",
  newEnvironment: { name: "cae-booking", type: "consumption" },
  useQuickstart: false,
  registry: "crbookingwebva",
  image: "booking-web",
  tag: "1.0.0",
  auth: "identity",
  ingressEnabled: true,
  ingressTraffic: "anywhere",
  targetPort: "8080",
  ...change,
});

function withApp(): CicdState {
  const state = ok(createContainerApp(withRegistry(), goodApp(), NOW));
  return ok(updateScale(state, "ca-booking-web", { min: "1", max: "3" }, NOW));
}

const cdInput = (state: CicdState, change: Partial<CdInput> = {}): CdInput => ({
  ...defaultCdInput(state),
  org: "booking-team",
  repo: "booking-web",
  branch: "main",
  ...change,
});

function withCd(change: Partial<CdInput> = {}): CicdState {
  const state = signInToGitHub(withApp());
  return ok(connectContinuousDeployment(state, "ca-booking-web", cdInput(state, change), NOW));
}

const TEST_JOB = [
  "  test:",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - uses: actions/checkout@v4",
  "      - uses: actions/setup-node@v4",
  "        with:",
  "          node-version: 20",
  "      - run: npm ci",
  "      - run: npm test",
  "",
].join("\n");

function gatedText(text: string, { needs = true } = {}): string {
  let next = text.replace("jobs:\n", `jobs:\n${TEST_JOB}`);
  if (needs) {
    next = next.replace("  build-and-deploy:\n    runs-on: ubuntu-latest\n", "  build-and-deploy:\n    needs: test\n    runs-on: ubuntu-latest\n");
  }
  return next;
}

function withGate(): CicdState {
  const state = withCd();
  return ok(commitWorkflow(state, gatedText(state.workflow!.text), "Run the tests before deploying", NOW));
}

describe("container registry", () => {
  it("creates a registry with the seeded image and the admin user off", () => {
    const state = withRegistry();
    const registry = findRegistry(state, "crbookingwebva")!;
    expect(registry.loginServer).toBe("crbookingwebva.azurecr.io");
    expect(registry.adminUserEnabled).toBe(false);
    expect(registry.repositories[0]).toMatchObject({ name: "booking-web", tags: [{ tag: "1.0.0" }] });
    expect(done(state)).toEqual([true, false, false, false, false]);
  });

  it("rejects taken and badly formed names", () => {
    const state = createInitialCicdState();
    expect(validateRegistryName(state, "crbooking")).toMatch(/already in use/);
    expect(validateRegistryName(state, "cr-booking-web")).toMatch(/alpha numeric characters only/);
    expect(validateRegistryName(state, "cr1")).toMatch(/between 5 and 50/);
    expect(validateRegistryName(state, "")).toBe("The value must not be empty.");
    expect(errorOf(createRegistry(state, { ...defaultCreateRegistryInput(), name: "crbookingwebva" }, NOW))).toMatch(/Resource group/);
  });

  it("turns the task off while the admin user is enabled", () => {
    const state = ok(setAdminUser(withRegistry(), "crbookingwebva", true, NOW));
    expect(task(state, "create-registry")).toMatchObject({ done: false, hint: hintMatching(/Access keys/) });
    expect(done(ok(setAdminUser(state, "crbookingwebva", false, NOW)))[0]).toBe(true);
  });
});

describe("container app", () => {
  it("creates the app with a managed identity pull, a new environment and a running revision", () => {
    const state = ok(createContainerApp(withRegistry(), goodApp(), NOW));
    const app = findApp(state, "ca-booking-web")!;
    expect(app.container.image).toBe("crbookingwebva.azurecr.io/booking-web:1.0.0");
    expect(app.revisions).toHaveLength(1);
    expect(appUrl(state, app)).toMatch(/^https:\/\/ca-booking-web\.[a-z]+-[0-9a-f]{8}\.eastus\.azurecontainerapps\.io$/);
    expect(registryRoleAssignments(state, findRegistry(state, "crbookingwebva")!)).toEqual([expect.objectContaining({ role: "AcrPull", principal: "ca-booking-web" })]);
    expect(task(state, "create-container-app")).toMatchObject({ done: false, hint: hintMatching(/min replicas to 1/) });
    expect(done(withApp())).toEqual([true, true, false, false, false]);
  });

  it("blocks admin credentials while the admin user is off", () => {
    const errors = validateCreateApp(withRegistry(), goodApp({ auth: "admin" }));
    expect(errors.auth).toMatch(/admin user is disabled on crbookingwebva/);
    expect(errorOf(createContainerApp(withRegistry(), goodApp({ auth: "admin" }), NOW))).toMatch(/Managed identity/);
  });

  it("validates names, environment and port", () => {
    const errors = validateCreateApp(withRegistry(), goodApp({ name: "CA_booking", newEnvironment: null, targetPort: "70000" }));
    expect(errors.name).toMatch(/lower case alphanumeric/);
    expect(errors.environment).toMatch(/Container Apps environment/);
    expect(errors.targetPort).toMatch(/1 to 65535/);
  });

  it("shows a target port mismatch until ingress uses 8080", () => {
    let state = ok(createContainerApp(withRegistry(), goodApp({ targetPort: "80" }), NOW));
    state = ok(updateScale(state, "ca-booking-web", { min: "1", max: "3" }, NOW));
    const app = findApp(state, "ca-booking-web")!;
    expect(revisionHealth(app, activeRevision(app)!)).toMatchObject({ status: "Failed", message: expect.stringMatching(/TargetPort 80 does not match the listening port 8080/) });
    expect(task(state, "create-container-app")).toMatchObject({ done: false, hint: hintMatching(/TargetPort 80/) });
    state = ok(updateIngress(state, "ca-booking-web", { enabled: true, traffic: "anywhere", targetPort: String(APP_PORT), insecure: false }, NOW));
    expect(done(state)[1]).toBe(true);
  });

  it("flags the quickstart image and internal ingress", () => {
    const quick = ok(createContainerApp(withRegistry(), goodApp({ useQuickstart: true, targetPort: "80" }), NOW));
    expect(plainGuideText(task(quick, "create-container-app").hint ?? "")).toMatch(/quickstart image/);
    const internal = ok(createContainerApp(withRegistry(), goodApp({ ingressTraffic: "environment" }), NOW));
    expect(plainGuideText(task(internal, "create-container-app").hint ?? "")).toMatch(/Accepting traffic from anywhere/);
  });

  it("creates a new revision for scale changes and validates them", () => {
    const state = withApp();
    const app = findApp(state, "ca-booking-web")!;
    expect(app.revisions).toHaveLength(2);
    expect(app.revisions.filter((rev) => rev.active)).toHaveLength(1);
    expect(activeRevision(app)).toMatchObject({ traffic: 100, scale: { min: 1, max: 3 } });
    expect(errorOf(updateScale(state, "ca-booking-web", { min: "4", max: "3" }, NOW))).toMatch(/can't be more than max/);
    expect(errorOf(updateScale(state, "ca-booking-web", { min: "1", max: "0" }, NOW))).toMatch(/Max replicas/);
  });

  it("deletes the app", () => {
    const state = ok(deleteContainerApp(withApp(), "ca-booking-web", NOW));
    expect(state.apps).toHaveLength(0);
  });
});

describe("continuous deployment", () => {
  it("needs a GitHub sign-in", () => {
    const state = withApp();
    expect(errorOf(connectContinuousDeployment(state, "ca-booking-web", cdInput(state), NOW))).toMatch(/Sign in to GitHub/);
  });

  it("writes an OIDC workflow, runs it and deploys a new revision", () => {
    const state = withCd();
    expect(state.workflow!.path).toBe(".github/workflows/ca-booking-web-AutoDeployTrigger.yml");
    expect(state.workflow!.text).toContain("client-id: ${{ secrets.CABOOKINGWEB_AZURE_CLIENT_ID }}");
    expect(state.workflow!.text).toContain("id-token: write");
    expect(state.runs).toHaveLength(1);
    const [run] = state.runs;
    expect(run).toMatchObject({ status: "success", branch: "main" });
    expect(run.jobs.map((job) => job.name)).toEqual(["build-and-deploy"]);
    const app = findApp(state, "ca-booking-web")!;
    expect(activeRevision(app)!.name).toBe(run.deployedRevision);
    expect(findRegistry(state, "crbookingwebva")!.repositories[0].tags).toHaveLength(2);
    expect(done(state)).toEqual([true, true, true, false, false]);
  });

  it("accepts a service principal", () => {
    const state = withCd({ auth: "sp" });
    expect(state.workflow!.text).toContain("creds: ${{ secrets.CABOOKINGWEB_AZURE_CREDENTIALS }}");
    expect(done(state)[2]).toBe(true);
    expect(containerCicdAzureResources(state).find((item) => item.label === "Identity and access")!.value).toMatch(/service principal secret/);
  });

  it("fails the build for a wrong Dockerfile path and explains it", () => {
    const state = withCd({ dockerfile: "./docker/Dockerfile" });
    expect(state.runs[0].status).toBe("failure");
    expect(task(state, "connect-workflow")).toMatchObject({ done: false, hint: hintMatching(/open docker\/Dockerfile: no such file/) });
    const fixed = ok(commitWorkflow(state, state.workflow!.text.replace("./docker/Dockerfile", "./Dockerfile"), "Fix the Dockerfile path", NOW));
    expect(done(fixed)[2]).toBe(true);
  });

  it("asks for main when another branch is chosen", () => {
    const state = withCd({ branch: "develop" });
    expect(plainGuideText(task(state, "connect-workflow").hint ?? "")).toMatch(/team ships from main/);
    const reconnected = ok(disconnectContinuousDeployment(state, "ca-booking-web", NOW));
    expect(reconnected.workflow).toBeNull();
    expect(done(ok(connectContinuousDeployment(reconnected, "ca-booking-web", cdInput(reconnected), NOW)))[2]).toBe(true);
  });
});

describe("workflow file", () => {
  it("parses the generated workflow", () => {
    const parsed = parseWorkflow(withCd().workflow!.text);
    expect(parsed.ok && parsed.workflow).toMatchObject({ branches: ["main"], idTokenWrite: true, jobs: [{ name: "build-and-deploy", needs: [] }] });
  });

  it("gives clear errors for broken structure", () => {
    const text = withCd().workflow!.text;
    expect(errorOf(commitWorkflow(withCd(), text.replace("  build-and-deploy:\n", "  build-and-deploy:\n  needs: test\n"), "x", NOW))).toMatch(/is at the job level/);
    expect(errorOf(commitWorkflow(withCd(), gatedText(text).replace("needs: test", "needs: tests"), "x", NOW))).toMatch(/depends on unknown job 'tests'/);
    expect(errorOf(commitWorkflow(withCd(), text.replace("    runs-on: ubuntu-latest\n", ""), "x", NOW))).toMatch(/has no runs-on/);
    expect(errorOf(commitWorkflow(withCd(), text.replace("      - name: Deploy", "      name: Deploy"), "x", NOW))).toMatch(/must start with "- "/);
    expect(errorOf(commitWorkflow(withCd(), text.replace("    runs-on", "\truns-on"), "x", NOW))).toMatch(/tab characters/);
    expect(errorOf(commitWorkflow(withCd(), text.replace("jobs:", "steps:"), "x", NOW))).toMatch(/no jobs: section/);
    const cycle = gatedText(text).replace("  test:\n    runs-on", "  test:\n    needs: build-and-deploy\n    runs-on");
    expect(errorOf(commitWorkflow(withCd(), cycle, "x", NOW))).toMatch(/cycle/);
  });

  it("checks each part of the test gate", () => {
    const text = withCd().workflow!.text;
    const labels = (value: string) => gateChecks(value).checks.filter((check) => !check.ok).map((check) => check.label);
    expect(labels(gatedText(text))).toEqual([]);
    expect(labels(gatedText(text, { needs: false }))).toEqual(["build-and-deploy has needs: test"]);
    expect(labels(gatedText(text).replace("      - run: npm ci\n", ""))).toEqual(["test installs dependencies (npm ci)"]);
  });

  it("explains a missing needs and a broken test job", () => {
    const state = withCd();
    const parallel = ok(commitWorkflow(state, gatedText(state.workflow!.text, { needs: false }), "Add tests", NOW));
    expect(plainGuideText(task(parallel, "add-tests").hint ?? "")).toMatch(/start at the same time/);
    const noInstall = ok(commitWorkflow(state, gatedText(state.workflow!.text).replace("      - run: npm ci\n", ""), "Add tests", NOW));
    expect(noInstall.runs[1].jobs[0].steps.find((step) => step.status === "failure")!.log).toContain("sh: 1: jest: not found");
    expect(noInstall.runs[1].jobs[1].status).toBe("skipped");
    expect(plainGuideText(task(noInstall, "add-tests").hint ?? "")).toMatch(/npm ci/);
  });

  it("marks the gate done and runs test before build-and-deploy", () => {
    const state = withGate();
    expect(done(state)).toEqual([true, true, true, true, false]);
    const run = state.runs[state.runs.length - 1];
    expect(run.jobs.map((job) => [job.name, job.status])).toEqual([
      ["test", "success"],
      ["build-and-deploy", "success"],
    ]);
  });

  it("fails OIDC login without id-token: write", () => {
    const state = withCd();
    const next = ok(commitWorkflow(state, state.workflow!.text.replace(/ {4}permissions:\n.*\n.*\n/, ""), "Tidy", NOW));
    const failed = next.runs[1].jobs[0].steps.find((step) => step.status === "failure")!;
    expect(failed.name).toBe("Azure Login");
    expect(failed.log[0]).toMatch(/id-token/);
  });
});

describe("shipping a change", () => {
  it("stops a failing test, then ships the fix as a new revision with all traffic", () => {
    let state = withGate();
    const before = activeRevision(findApp(state, "ca-booking-web")!)!.name;
    state = ok(pushCommit(state, "break", NOW));
    const failed = state.runs[state.runs.length - 1];
    expect(failed).toMatchObject({ status: "failure", testsFailed: true, deployedRevision: null });
    expect(failed.jobs.map((job) => job.status)).toEqual(["failure", "skipped"]);
    expect(activeRevision(findApp(state, "ca-booking-web")!)!.name).toBe(before);
    expect(task(state, "ship-change")).toMatchObject({ done: false, hint: hintMatching(/Now push the fix/) });

    state = ok(pushCommit(state, "fix", NOW));
    const shipped = state.runs[state.runs.length - 1];
    expect(shipped.status).toBe("success");
    const current = activeRevision(findApp(state, "ca-booking-web")!)!;
    expect(current).toMatchObject({ name: shipped.deployedRevision, traffic: 100 });
    expect(current.name).not.toBe(before);
    expect(done(state)).toEqual([true, true, true, true, true]);

    const resources = containerCicdAzureResources(state);
    expect(resources).toHaveLength(6);
    const value = (label: string) => resources.find((item) => item.label === label)!.value;
    expect(value("Container registry")).toBe("crbookingwebva.azurecr.io (Basic, admin user disabled)");
    expect(value("Workflow")).toBe(".github/workflows/ca-booking-web-AutoDeployTrigger.yml on push to main: test → build-and-deploy (needs test)");
    expect(value("Latest revision")).toMatch(/^ca-booking-web--[0-9a-f]{7}, image booking-web:[0-9a-f]{7}, 100% traffic$/);
    expect(value("Pipeline result")).toMatch(/failed at the test job and skipped the deploy; run #\d+ shipped the fix/);
  });

  it("ships broken code when the deploy doesn't need the test job", () => {
    let state = withCd();
    state = ok(commitWorkflow(state, gatedText(state.workflow!.text, { needs: false }), "Add tests", NOW));
    state = ok(pushCommit(state, "break", NOW));
    const run = state.runs[state.runs.length - 1];
    expect(run.testsFailed).toBe(true);
    expect(run.deployedRevision).not.toBeNull();
    expect(activeRevision(findApp(state, "ca-booking-web")!)!.failingTests).toBe(true);
    expect(plainGuideText(task(state, "ship-change").hint ?? "")).toMatch(/even though a test failed/);
  });

  it("refuses a fix when nothing is broken", () => {
    expect(errorOf(pushCommit(withGate(), "fix", NOW))).toMatch(/nothing to fix/);
  });
});
