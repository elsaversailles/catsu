import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "../test-helpers";
import { ContainerCicdAwsConsole } from "./container-cicd-aws";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const URI = "123456789012.dkr.ecr.us-east-1.amazonaws.com/booking-web";
const nav = (title: string) => within(screen.getByRole("navigation", { name: `${title} navigation` }));
const dialog = () => within(screen.getByRole("dialog"));
/** Text on screen, skipping the hidden copies Cloudscape keeps for screen reader announcements. */
const shown = (text: RegExp | string) => screen.getAllByText(text, { ignore: "script, style, [hidden]" })[0];
const escape = (text: string) => text.replace(/[*()?.+[\]]/g, "\\$&");

async function openService(user: User, query: string, name: RegExp) {
  const search = screen.getByRole("combobox", { name: "Search services" });
  await user.clear(search);
  await user.type(search, query);
  const match = screen.getAllByRole("option").find((element) => name.test(element.textContent ?? ""));
  if (!match) throw new Error(`No search result matches ${name}`);
  await user.click(match);
}

/** Opens a Cloudscape select by its label and picks an option. */
async function choose(user: User, label: string, choice: string | RegExp, scope: Pick<typeof screen, "getByRole"> = screen) {
  await user.click(scope.getByRole("button", { name: new RegExp(`^${escape(label)}`) }));
  await user.click(scope.getByRole("option", { name: choice }));
}

async function setValue(user: User, field: HTMLElement, value: string) {
  await user.clear(field);
  await user.type(field, value);
}

const logs = () => (screen.getByRole("textbox", { name: "Build logs" }) as HTMLTextAreaElement).value;
const stage = (name: string) => screen.getByRole("region", { name: `${name} stage` });

describe("ContainerCicdAwsConsole", () => {
  it("starts on ECR Repositories when rendered on its own", () => {
    renderConsole(<ContainerCicdAwsConsole />);
    expect(screen.getByRole("heading", { level: 1, name: /Private repositories/ })).toBeInTheDocument();
    expect(nav("Elastic Container Registry").getByRole("link", { name: "Repositories" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Create repository" }).length).toBeGreaterThan(0);
  });

  it("walks through the container CI/CD lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="container-cicd" provider="aws" tour={false} console={ContainerCicdAwsConsole} />);

    // 1. The private ECR repository.
    await openService(user, "ecr", /Elastic Container Registry/);
    await user.click(nav("Elastic Container Registry").getByRole("link", { name: "Repositories" }));
    await user.click(screen.getAllByRole("button", { name: "Create repository" })[0]);
    expect(screen.getByRole("radio", { name: /^Private/ })).toBeChecked();
    await user.type(screen.getByRole("textbox", { name: "Repository name" }), "booking-web");
    await user.click(screen.getByRole("radio", { name: /^Immutable/ }));
    await user.click(screen.getByRole("switch", { name: /Scan on push/ }));
    expect(screen.getByRole("radio", { name: /^AES-256/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(shown("Successfully created private repository, booking-web.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "booking-web" }));
    expect(within(screen.getByRole("table", { name: "Images" })).getByRole("rowheader", { name: "1.0.0" })).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. The build project, first without privileged mode.
    await openService(user, "codebuild", /CodeBuild/);
    await user.click(nav("Developer Tools").getByRole("link", { name: "Build projects" }));
    await user.click(screen.getAllByRole("button", { name: "Create build project" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Project name" }), "booking-web-build");
    await choose(user, "Source provider", "Source repository (simulated)");
    await choose(user, "Repository", "booking-web");
    expect(screen.getByRole("button", { name: /^Operating system/ })).toHaveTextContent("Amazon Linux");
    await user.click(screen.getByRole("checkbox", { name: /Add ECR push permissions/ }));
    await user.click(screen.getByRole("button", { name: "Additional configuration" }));
    await user.click(screen.getByRole("button", { name: "Add environment variable" }));
    await user.type(screen.getByRole("textbox", { name: "Name 1" }), "REPOSITORY_URI");
    await user.type(screen.getByRole("textbox", { name: "Value 1" }), URI);
    expect(screen.getByRole("radio", { name: /^Use a buildspec file/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Create build project" }));
    expect(shown("Project booking-web-build has been created.")).toBeInTheDocument();
    expect(guide().getByText(/Privileged mode is off/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start build" }));
    expect(logs()).toMatch(/Cannot connect to the Docker daemon/);
    expect(shown(/Turn on privileged mode/)).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "booking-web-build" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("menuitem", { name: "Environment" }));
    await user.click(screen.getByRole("checkbox", { name: /build Docker images/ }));
    await user.click(screen.getByRole("button", { name: "Update environment" }));
    expect(shown("Project booking-web-build has been updated.")).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "REPOSITORY_URI" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Buildspec" }));
    await user.click(screen.getByRole("button", { name: "buildspec.yml in booking-web (main)" }));
    expect((screen.getByRole("textbox", { name: "buildspec.yml" }) as HTMLTextAreaElement).value).toMatch(/npm test[\s\S]*docker build/);
    await user.click(screen.getByRole("button", { name: "Validate buildspec" }));
    expect(shown(/Tests run before the image is built/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. The Fargate cluster, task definition and service.
    await openService(user, "elastic container service", /Elastic Container Service/);
    await user.click(nav("Elastic Container Service").getByRole("link", { name: "Clusters" }));
    await user.click(screen.getAllByRole("button", { name: "Create cluster" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Cluster name" }), "booking");
    expect(screen.getByRole("checkbox", { name: /AWS Fargate \(serverless\)/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(shown("Cluster booking has been created successfully.")).toBeInTheDocument();

    await user.click(nav("Elastic Container Service").getByRole("link", { name: "Task definitions" }));
    await user.click(screen.getAllByRole("button", { name: "Create new task definition" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Task definition family" }), "booking-web");
    await choose(user, "CPU", ".25 vCPU");
    await choose(user, "Memory", ".5 GB");
    await user.type(screen.getByRole("textbox", { name: "Name" }), "web");
    await user.click(screen.getByRole("button", { name: "Browse ECR images" }));
    await user.click(dialog().getByRole("button", { name: "Select image" }));
    expect(screen.getByRole("textbox", { name: "Image URI" })).toHaveValue(`${URI}:1.0.0`);
    await setValue(user, screen.getByRole("spinbutton", { name: "Container port" }), "8080");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(shown(/booking-web:1 has been successfully created/)).toBeInTheDocument();

    await user.click(nav("Elastic Container Service").getByRole("link", { name: "Clusters" }));
    await user.click(screen.getByRole("button", { name: "booking" }));
    expect(screen.getByRole("tab", { name: "Services" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("button", { name: "Create" }));
    await user.click(screen.getByRole("radio", { name: /^Launch type/ }));
    expect(screen.getByRole("button", { name: /^Launch type/ })).toHaveTextContent("FARGATE");
    await choose(user, "Family", "booking-web");
    await user.type(screen.getByRole("textbox", { name: "Service name" }), "booking-web-svc");
    await setValue(user, screen.getByRole("spinbutton", { name: "Desired tasks" }), "2");
    await user.click(screen.getByRole("button", { name: "Deployment options" }));
    expect(screen.getByRole("button", { name: /^Deployment type/ })).toHaveTextContent("Rolling update");
    await user.click(screen.getByRole("checkbox", { name: "Use the Amazon ECS deployment circuit breaker" }));
    await user.click(screen.getByRole("checkbox", { name: "Rollback on failures" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(shown(/Service booking-web-svc has been created/)).toBeInTheDocument();
    expect(screen.getByText("0/2 running, 2 provisioning")).toBeInTheDocument();
    expect(completedCount()).toBe(2);
    await user.click(screen.getAllByRole("button", { name: "Refresh" })[0]);
    expect(screen.getByText("2/2 running")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. The pipeline: source, build, skip test, deploy.
    await openService(user, "codepipeline", /CodePipeline/);
    await user.click(nav("Developer Tools").getByRole("link", { name: "Pipelines" }));
    await user.click(screen.getAllByRole("button", { name: "Create pipeline" })[0]);
    expect(screen.getByRole("radio", { name: /^Build custom pipeline/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.type(screen.getByRole("textbox", { name: "Pipeline name" }), "booking-web-pipeline");
    await user.click(screen.getByRole("radio", { name: /^Queued/ }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await choose(user, "Source provider", "Source repository (simulated)");
    await choose(user, "Repository name", "booking-web");
    await choose(user, "Default branch", "main");
    expect(screen.getByRole("checkbox", { name: "Start the pipeline on push to the branch" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await choose(user, "Build provider", "AWS CodeBuild");
    await choose(user, "Project name", "booking-web-build");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(shown("Choose a test provider, or choose Skip test stage.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Skip test stage" }));
    await choose(user, "Deploy provider", "Amazon ECS");
    await choose(user, "Cluster name", "booking");
    await choose(user, "Service name", "booking-web-svc");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Create pipeline" }));
    expect(shown("Congratulations! The pipeline booking-web-pipeline has been created.")).toBeInTheDocument();
    expect(within(stage("Build")).getByText("Succeeded")).toBeInTheDocument();
    expect(within(stage("Deploy")).getByText("In progress")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(within(stage("Deploy")).getByText("Succeeded")).toBeInTheDocument();

    // 5. A commit with a failing test stops in Build; the fix ships.
    await user.click(screen.getByRole("button", { name: "Push a commit (simulated)" }));
    expect(shown(/"Change booking button text" to main. booking-web-pipeline started a new execution./)).toBeInTheDocument();
    expect(within(stage("Build")).getByText("Failed")).toBeInTheDocument();
    expect(within(stage("Deploy")).getByText("Didn't run")).toBeInTheDocument();
    await user.click(within(stage("Build")).getByRole("button", { name: "View build logs" }));
    expect(logs()).toMatch(/1 failing/);
    expect(logs()).not.toMatch(/docker push/);
    await user.click(nav("Developer Tools").getByRole("link", { name: "Pipelines" }));
    await user.click(screen.getByRole("button", { name: "booking-web-pipeline" }));
    expect(completedCount()).toBe(4);
    await user.click(screen.getByRole("button", { name: "Push a commit (simulated)" }));
    expect(shown(/"Fix button test" to main/)).toBeInTheDocument();
    expect(within(stage("Build")).getByText("Succeeded")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(within(stage("Deploy")).getByText("Succeeded")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Executions" }));
    expect(screen.getByRole("table", { name: "Execution history" })).toHaveTextContent("Fix button test");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => expect(savedProjects()).toHaveLength(1));
    const project = savedProjects()[0];
    expect(project.labId).toBe("container-cicd");
    expect(project.provider).toBe("aws");
    const resources = Object.fromEntries(project.resources.map((row) => [row.label, row.value]));
    expect(resources["ECR repository"]).toBe(`${URI} (private, immutable tags, scan on push on, AES-256)`);
    expect(resources["Build project"]).toBe("booking-web-build (Amazon Linux, privileged mode on, ECR push permissions)");
    expect(resources["ECS service"]).toBe("booking-web-svc in cluster booking (Fargate, 2 desired tasks, circuit breaker with rollback)");
    expect(resources["Pipeline"]).toMatch(/^booking-web-pipeline: Source \(booking-web, main\), Build \(booking-web-build\), Deploy/);
    expect(resources["Deployed image"]).toMatch(/^booking-web:[0-9a-f]{7} \(task definition booking-web:3\)$/);
    expect(resources["Failed then fixed"]).toMatch(/Change booking button text" failed npm test/);
    expect(project.writeUp?.sections.map((section) => section.taskId)).toEqual(["create-repository", "create-build", "create-service", "create-pipeline", "ship-change"]);
  }, 180_000);
});
