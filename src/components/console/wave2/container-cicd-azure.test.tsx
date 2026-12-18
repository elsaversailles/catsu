import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ContainerCicdAzureConsole } from "./container-cicd-azure";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "../test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const dialog = () => within(screen.getByRole("dialog"));
const WORKFLOW = ".github/workflows/ca-booking-web-AutoDeployTrigger.yml";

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

async function openService(user: User, service: "Container registries" | "Container Apps") {
  await user.click(nav().getByRole("button", { name: "Home" }));
  await user.click(nav().getByRole("button", { name: service }));
}

async function replaceWorkflow(user: User, text: string) {
  const editor = screen.getByLabelText(WORKFLOW);
  await user.clear(editor);
  await user.click(editor);
  await user.paste(text);
}

describe("ContainerCicdAzureConsole", () => {
  it("walks through the container CI/CD lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<ContainerCicdAzureConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Container registries" })).toBeInTheDocument();

    // 1. Container registry with the admin user off.
    expect(screen.getByRole("button", { name: "Create" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation failed. Required information is missing or not valid.")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Basics" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-container-cicd");
    await user.type(screen.getByLabelText("Registry name"), "crbooking");
    expect(screen.getByText(/The registry crbooking is already in use/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Registry name"), "-web");
    expect(screen.getByText(/alpha numeric characters only/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Registry name"));
    await user.type(screen.getByLabelText("Registry name"), "crbookingwebva");
    expect(screen.getByText("Login server: crbookingwebva.azurecr.io")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Pricing plan"), "Basic");
    await user.click(screen.getByRole("tab", { name: "Networking" }));
    expect(screen.getByText(/Connectivity configuration needs the Premium pricing plan/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Your deployment is complete")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    expect(screen.getByRole("heading", { level: 1, name: "crbookingwebva" })).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Access keys" }));
    const adminUser = within(screen.getByRole("radiogroup", { name: "Admin user" }));
    expect(adminUser.getByRole("radio", { name: "Disabled" })).toHaveAttribute("aria-checked", "true");
    await user.click(adminUser.getByRole("radio", { name: "Enabled" }));
    expect(screen.getByText("Username")).toBeInTheDocument();
    expect(guide().getByText(/The admin user is enabled on crbookingwebva/)).toBeInTheDocument();
    await user.click(adminUser.getByRole("radio", { name: "Disabled" }));
    await user.click(nav().getByRole("button", { name: "Repositories" }));
    await user.click(screen.getByRole("button", { name: "booking-web" }));
    expect(within(screen.getByRole("table", { name: "Tags in booking-web" })).getByText("1.0.0")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. Container app pulling from ACR with a managed identity.
    await openService(user, "Container Apps");
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-container-cicd");
    await user.type(screen.getByLabelText("Container app name"), "ca-booking-web");
    await user.click(screen.getByRole("button", { name: "Create new" }));
    await user.type(dialog().getByLabelText("Environment name"), "cae-booking");
    expect(dialog().getByRole("radio", { name: /^Consumption only/ })).toBeChecked();
    await user.click(dialog().getByRole("button", { name: "Create" }));
    expect(screen.getByLabelText("Container Apps environment")).toHaveValue("__new__");
    await user.click(screen.getByRole("tab", { name: "Container" }));
    await user.click(screen.getByRole("checkbox", { name: /^Use quickstart image/ }));
    await user.selectOptions(screen.getByLabelText("Registry"), "crbookingwebva");
    await user.selectOptions(screen.getByLabelText("Image"), "booking-web");
    await user.selectOptions(screen.getByLabelText("Image tag"), "1.0.0");
    await user.click(screen.getByRole("radio", { name: /^Admin credentials/ }));
    expect(screen.getByText(/admin user is disabled on crbookingwebva/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /^Managed identity/ }));
    expect(screen.getByText(/AcrPull role on crbookingwebva is assigned/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Bindings" })).toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("tab", { name: "Ingress" }));
    await user.click(screen.getByRole("radio", { name: /^Accepting traffic from anywhere/ }));
    expect(screen.getByLabelText("Target port")).toHaveValue("80");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("cae-booking")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    expect(screen.getByRole("heading", { level: 1, name: "ca-booking-web" })).toBeInTheDocument();
    expect(screen.getByText(/^https:\/\/ca-booking-web\.[a-z]+-[0-9a-f]{8}\.eastus\.azurecontainerapps\.io$/)).toBeInTheDocument();
    expect(guide().getByText(/Revision ca-booking-web--[0-9a-f]{7} is failing: The TargetPort 80 does not match the listening port 8080/)).toBeInTheDocument();
    expect(screen.getAllByText(/The TargetPort 80 does not match the listening port 8080/)).toHaveLength(2);
    await user.click(nav().getByRole("button", { name: "Revisions and replicas" }));
    expect(within(screen.getByRole("table", { name: "Active revisions" })).getByText("Failed")).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Ingress" }));
    await user.clear(screen.getByLabelText("Target port"));
    await user.type(screen.getByLabelText("Target port"), "8080");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Saved the ingress settings of ca-booking-web.")).toBeInTheDocument();
    expect(guide().getByText(/scales from 0 to 10 replicas/)).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Scale" }));
    await user.clear(screen.getByLabelText("Min replicas"));
    await user.type(screen.getByLabelText("Min replicas"), "4");
    await user.clear(screen.getByLabelText("Max replicas"));
    await user.type(screen.getByLabelText("Max replicas"), "3");
    await user.click(screen.getByRole("button", { name: "Save as a new revision" }));
    expect(screen.getByText("Min replicas (4) can't be more than max replicas (3).")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Min replicas"));
    await user.type(screen.getByLabelText("Min replicas"), "1");
    await user.click(screen.getByRole("button", { name: "Save as a new revision" }));
    expect(screen.getByText(/Created revision ca-booking-web--[0-9a-f]{7} with min 1 and max 3 replicas/)).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Identity" }));
    expect(within(screen.getByRole("table", { name: "Azure role assignments" })).getByText("AcrPull")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. Continuous deployment with OpenID Connect.
    await user.click(nav().getByRole("button", { name: "Continuous deployment" }));
    await user.click(screen.getByRole("button", { name: "Start continuous deployment" }));
    expect(screen.getByText(/Sign in to GitHub \(simulated\) so Azure can add/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign in with GitHub (simulated)" }));
    await user.selectOptions(screen.getByLabelText("Organization"), "booking-team");
    await user.selectOptions(screen.getByLabelText("Repository"), "booking-web");
    await user.selectOptions(screen.getByLabelText("Branch"), "main");
    expect(screen.getByLabelText("Dockerfile location")).toHaveValue("./Dockerfile");
    expect(screen.getByLabelText("Registry")).toHaveValue("crbookingwebva");
    expect(screen.getByRole("radio", { name: /^User-assigned identity/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Start continuous deployment" }));
    expect(screen.getByText(/Workflow run #1 succeeded and deployed revision ca-booking-web--[0-9a-f]{7} with 100% of traffic/)).toBeInTheDocument();
    expect(screen.getByText("repo:booking-team/booking-web:ref:refs/heads/main")).toBeInTheDocument();
    const runDetail = within(screen.getByRole("region", { name: "Run #1" }));
    expect(runDetail.getByText(/Login successful/)).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Workflow file" }));
    expect(screen.getByLabelText("Workflow file")).toHaveTextContent("client-id: ${{ secrets.CABOOKINGWEB_AZURE_CLIENT_ID }}");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. A test job that gates the deploy.
    await user.click(screen.getByRole("button", { name: "Edit workflow" }));
    const original = (screen.getByLabelText(WORKFLOW) as HTMLTextAreaElement).value;
    await replaceWorkflow(user, original.replace("jobs:\n", `jobs:\n${TEST_JOB}`).replace("  build-and-deploy:\n", "  build-and-deploy:\n  needs: test\n"));
    await user.click(screen.getByRole("button", { name: "Commit changes (simulated)" }));
    expect(screen.getAllByText(/'needs: test' is at the job level/)[0]).toBeInTheDocument();
    const gated = original.replace("jobs:\n", `jobs:\n${TEST_JOB}`).replace("  build-and-deploy:\n", "  build-and-deploy:\n    needs: test\n");
    await replaceWorkflow(user, gated);
    const checklist = within(screen.getByRole("list", { name: "Test gate checklist" }));
    expect(checklist.getAllByText("(done)")).toHaveLength(6);
    await user.click(screen.getByRole("button", { name: "Commit changes (simulated)" }));
    expect(screen.getByText(/Committed [0-9a-f]{7} "Update ca-booking-web-AutoDeployTrigger.yml" to main. Workflow run #2 succeeded/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Ship a change: the failing test stops the deploy, then the fix ships.
    await user.click(screen.getByRole("button", { name: "Push a commit (simulated)" }));
    expect(dialog().getByRole("radio", { name: /^Add the booking date picker/ })).toBeChecked();
    await user.click(dialog().getByRole("button", { name: "Push to main" }));
    expect(screen.getByText(/Workflow run #3 failed at "Run npm test" in test\. build-and-deploy was skipped\./)).toBeInTheDocument();
    const failedRun = within(screen.getByRole("region", { name: "Run #3" }));
    expect(failedRun.getByText(/1 failed, 11 passed, 12 total/)).toBeInTheDocument();
    expect(failedRun.getByText(/Skipped: needs test/)).toBeInTheDocument();
    expect(guide().getByText(/Now push the fix/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Push a commit (simulated)" }));
    expect(dialog().getByRole("radio", { name: /^Fix the date picker time zone bug/ })).toBeChecked();
    await user.click(dialog().getByRole("button", { name: "Push to main" }));
    expect(screen.getByText(/Workflow run #4 succeeded and deployed revision/)).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Revisions and replicas" }));
    const active = within(screen.getByRole("table", { name: "Active revisions" }));
    expect(active.getAllByRole("row")).toHaveLength(2);
    expect(active.getByText("100%")).toBeInTheDocument();
    expect(active.getByText("Workflow run #4")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Inactive revisions" }));
    expect(within(screen.getByRole("table", { name: "Inactive revisions" })).getAllByRole("row")).toHaveLength(5);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "container-cicd-azure", labId: "container-cicd", labNumber: 10, provider: "azure", serviceName: "Azure Container Apps" });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
      const value = (label: string) => project.resources.find((item) => item.label === label)?.value;
      expect(value("Container registry")).toBe("crbookingwebva.azurecr.io (Basic, admin user disabled)");
      expect(value("Container app")).toMatch(/^ca-booking-web in cae-booking \(Consumption only\), external ingress on port 8080, 1 to 3 replicas: https:\/\/ca-booking-web\./);
      expect(value("Identity and access")).toMatch(/managed identity \(AcrPull\); the workflow signs in with OpenID Connect/);
      expect(value("Workflow")).toBe(`${WORKFLOW} on push to main: test → build-and-deploy (needs test)`);
      expect(value("Latest revision")).toMatch(/^ca-booking-web--[0-9a-f]{7}, image booking-web:[0-9a-f]{7}, 100% traffic$/);
      expect(value("Pipeline result")).toBe(`Run #3 failed at the test job and skipped the deploy; run #4 shipped the fix as ${value("Latest revision")!.split(",")[0]}`);
    });
  });
});
