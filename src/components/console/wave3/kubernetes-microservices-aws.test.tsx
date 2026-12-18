import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import { answerQuestions, completedCount, finishLab, renderConsole, savedProjects, type User } from "../test-helpers";
import { KubernetesMicroservicesAwsConsole } from "./kubernetes-microservices-aws";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = (title: string) => within(screen.getByRole("navigation", { name: `${title} navigation` }));
const dialog = () => within(screen.getByRole("dialog"));
const shown = (text: RegExp | string) => screen.getAllByText(text, { ignore: "script, style, [hidden]" })[0];
const escape = (text: string) => text.replace(/[*()?.+^[\]{}|]/g, "\\$&");

async function openService(user: User, query: string, name: RegExp) {
  const search = screen.getByRole("combobox", { name: "Search services" });
  await user.clear(search);
  await user.type(search, query);
  const match = screen.getAllByRole("option").find((element) => name.test(element.textContent ?? ""));
  if (!match) throw new Error(`No search result matches ${name}`);
  await user.click(match);
}

async function choose(user: User, label: string, choice: string | RegExp, scope: Pick<typeof screen, "getByRole"> = screen) {
  await user.click(scope.getByRole("button", { name: new RegExp(`^${escape(label)}`) }));
  await user.click(scope.getByRole("option", { name: choice }));
}

async function createRepository(user: User, name: string) {
  await user.click(screen.getAllByRole("button", { name: "Create repository" })[0]);
  await user.type(screen.getByRole("textbox", { name: "Repository name" }), name);
  expect(screen.getByRole("checkbox", { name: "Scan on push" })).toBeChecked();
  await user.click(screen.getByRole("button", { name: "Create repository" }));
  expect(shown(`Successfully created private repository, ${name}.`)).toBeInTheDocument();
}

describe("KubernetesMicroservicesAwsConsole", () => {
  it("starts on EKS Clusters when rendered on its own", () => {
    renderConsole(<KubernetesMicroservicesAwsConsole />);
    expect(screen.getByRole("heading", { level: 1, name: /^Clusters/ })).toBeInTheDocument();
    expect(nav("Elastic Kubernetes Service").getByRole("link", { name: "Clusters" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Create cluster" }).length).toBeGreaterThan(0);
  });

  it("walks through the microservices migration, canary rollback and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="kubernetes-microservices" provider="aws" tour={false} console={KubernetesMicroservicesAwsConsole} />);

    // 1. The EKS cluster.
    await openService(user, "eks", /Amazon Elastic Kubernetes Service/);
    await user.click(nav("Elastic Kubernetes Service").getByRole("link", { name: "Clusters" }));
    await user.click(screen.getAllByRole("button", { name: "Create cluster" })[0]);
    expect(screen.getByRole("heading", { level: 1, name: "Create cluster" })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Name" }), "shop");
    expect(screen.getByRole("button", { name: /^Kubernetes version/ })).toHaveTextContent("1.32");
    expect(screen.getByRole("radio", { name: /eksClusterRole/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /shop-private-a/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /shop-private-b/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Public and private/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "API" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Audit" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Create cluster" }));
    expect(shown(/Cluster shop is being created/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "shop" })).toBeInTheDocument();
    expect(shown("Creating")).toBeInTheDocument();
    expect(completedCount()).toBe(0);
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(shown("Cluster shop is now Active.")).toBeInTheDocument();
    expect(shown("Active")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply manifest" })).toBeEnabled();
    expect(screen.getByText(/oidc\.eks\.us-east-1\.amazonaws\.com/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. ECR images and the Kubernetes workloads.
    await openService(user, "ecr", /Elastic Container Registry/);
    await user.click(nav("Elastic Container Registry").getByRole("link", { name: "Repositories" }));
    await createRepository(user, "catalog");
    await user.click(screen.getAllByRole("button", { name: "Build & push (simulated)" })[0]);
    expect(within(screen.getByRole("table", { name: "Images" })).getByRole("rowheader", { name: "v1" })).toBeInTheDocument();
    await user.click(nav("Elastic Container Registry").getByRole("link", { name: "Repositories" }));
    await createRepository(user, "checkout");
    await user.click(screen.getAllByRole("button", { name: "Build & push (simulated)" })[0]);
    expect(within(screen.getByRole("table", { name: "Images" })).getByRole("rowheader", { name: "v3-broken" })).toBeInTheDocument();

    await openService(user, "eks", /Amazon Elastic Kubernetes Service/);
    await user.click(nav("Elastic Kubernetes Service").getByRole("link", { name: "Workloads" }));
    await user.click(screen.getAllByRole("button", { name: "Apply manifest" })[0]);
    await user.click(dialog().getByRole("button", { name: "Insert manifest template" }));
    expect((dialog().getByRole("textbox", { name: "Manifest (YAML)" }) as HTMLTextAreaElement).value).toContain("catalog:v1");
    await user.click(dialog().getByRole("button", { name: "Apply" }));
    expect(shown(/Manifest applied/)).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "catalog" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "checkout" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Services" }));
    expect(within(screen.getByRole("table", { name: "Services" })).getByRole("rowheader", { name: "catalog" })).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. App Mesh and the ingress path.
    await user.click(nav("Elastic Kubernetes Service").getByRole("link", { name: "Meshes" }));
    await user.click(screen.getAllByRole("button", { name: "Create mesh" })[0]);
    await user.click(dialog().getByRole("button", { name: "Create" }));
    expect(shown(/Mesh shop-mesh has been created/)).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Create virtual node" })[0]);
    await user.type(dialog().getByRole("textbox", { name: "Name" }), "catalog-vn");
    await user.type(dialog().getByRole("textbox", { name: /Service discovery DNS name/ }), "catalog.shop.svc.cluster.local");
    await user.click(dialog().getByRole("button", { name: "Create virtual node" }));
    expect(shown(/Virtual node catalog-vn has been created/)).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Create virtual node" })[0]);
    await user.type(dialog().getByRole("textbox", { name: "Name" }), "checkout-vn");
    await user.type(dialog().getByRole("textbox", { name: /Service discovery DNS name/ }), "checkout.shop.svc.cluster.local");
    await user.click(dialog().getByRole("checkbox", { name: /^catalog\.shop\.svc\.cluster\.local/ }));
    await user.click(dialog().getByRole("button", { name: "Create virtual node" }));
    expect(shown(/Virtual node checkout-vn has been created/)).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Create virtual service" })[0]);
    await user.type(dialog().getByRole("textbox", { name: "Virtual service name" }), "catalog.shop.svc.cluster.local");
    await user.type(dialog().getByRole("textbox", { name: "Provider name" }), "catalog-vn");
    await user.click(dialog().getByRole("button", { name: "Create virtual service" }));
    expect(shown(/Virtual service catalog.shop.svc.cluster.local has been created/)).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Create virtual service" })[0]);
    await user.type(dialog().getByRole("textbox", { name: "Virtual service name" }), "checkout.shop.svc.cluster.local");
    await user.click(dialog().getByRole("radio", { name: /^Virtual router/ }));
    await user.type(dialog().getByRole("textbox", { name: "Provider name" }), "checkout-router");
    await user.click(dialog().getByRole("button", { name: "Create virtual service" }));
    expect(shown(/Virtual service checkout.shop.svc.cluster.local has been created/)).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Create virtual router" })[0]);
    await user.click(dialog().getByRole("button", { name: "Create virtual router" }));
    expect(shown(/Virtual router checkout-router has been created/)).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Create virtual gateway" })[0]);
    await user.click(dialog().getByRole("button", { name: "Create virtual gateway" }));
    expect(shown(/Virtual gateway ingress-gw has been created/)).toBeInTheDocument();
    expect(screen.getAllByText(/\.us-east-1\.elb\.amazonaws\.com/).length).toBeGreaterThan(0);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. Network policies, the HPA and the simulated tests.
    await user.click(nav("Elastic Kubernetes Service").getByRole("link", { name: "Network policies" }));
    await user.click(screen.getAllByRole("button", { name: "Apply policy" })[0]);
    await user.click(dialog().getByRole("button", { name: "Apply" }));
    expect(shown("Applied default-deny-ingress.")).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Apply policy" })[0]);
    await choose(user, "Policy template", /Gateway namespace to checkout:8080/, dialog());
    await user.click(dialog().getByRole("button", { name: "Apply" }));
    expect(shown("Applied allow-gateway-to-checkout.")).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Apply policy" })[0]);
    await choose(user, "Policy template", /Checkout pods to catalog:8080/, dialog());
    await user.click(dialog().getByRole("button", { name: "Apply" }));
    expect(shown("Applied allow-checkout-to-catalog.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Create HPA" }));
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(shown("The checkout Horizontal Pod Autoscaler is saved.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Traffic test (simulated)" }));
    expect(shown("Checkout scaled out")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Policy test (simulated)" }));
    expect(within(screen.getByRole("table", { name: "Policy test results" })).getByRole("rowheader", { name: "gateway namespace" })).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Policy test results" })).getAllByText("denied").length).toBeGreaterThan(0);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Break the canary, roll back, then promote v2.
    await user.click(nav("Elastic Kubernetes Service").getByRole("link", { name: "Canary releases" }));
    await user.click(screen.getByRole("button", { name: "Try v3-broken" }));
    expect(shown(/10% of checkout traffic now goes to v3-broken/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Run load test" }));
    expect(shown("The canary broke the error budget")).toBeInTheDocument();
    expect(screen.getByText(/Success rate 91\.4%, error rate 8\.6%/)).toBeInTheDocument();
    expect(shown(/Automatic rollback: checkout:v3-broken broke the 2% error budget/)).toBeInTheDocument();
    expect(shown("Rollback observed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rollback" })).not.toBeInTheDocument();

    await choose(user, "Candidate image", /checkout:v2/);
    await user.click(screen.getByRole("button", { name: "Shift traffic" }));
    await user.click(dialog().getByRole("button", { name: "Apply weights" }));
    expect(shown(/Traffic shifted: 90% stable, 10% v2/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Run load test" }));
    expect(shown("The canary is within the error budget")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Promote" }));
    expect(shown(/checkout:v2 is now serving 100%/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => expect(savedProjects()).toHaveLength(1));
    const project = savedProjects()[0];
    expect(project.labId).toBe("kubernetes-microservices");
    expect(project.provider).toBe("aws");
    const resources = Object.fromEntries(project.resources.map((row) => [row.label, row.value]));
    expect(resources["EKS cluster"]).toMatch(/Kubernetes 1\.32, Public and private endpoint, API on, audit on, OIDC/);
    expect(resources["ECR images"]).toBe("catalog: v1; checkout: v1, v2, v3-broken");
    expect(resources.Workloads).toMatch(/catalog 2\/2 ready \+ Service; checkout 2\/2 ready \+ Service/);
    expect(resources["Mesh and ingress"]).toMatch(/ingress-gw -> .*elb\.amazonaws\.com \(internet-facing\)/);
    expect(resources["Network policies and HPA"]).toMatch(/3 policies.*2-10 at 60% CPU, 4 replicas after traffic test/);
    expect(resources["Canary release"]).toMatch(/stable checkout:v2 at 100%.*v3-broken at 10% had 8\.6% errors/);
    expect(project.writeUp?.sections.map((section) => section.taskId)).toEqual([
      "create-cluster",
      "deploy-services",
      "configure-mesh",
      "secure-scale",
      "canary-release",
    ]);
  }, 240_000);
});