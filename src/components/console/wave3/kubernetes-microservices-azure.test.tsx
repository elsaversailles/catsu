import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import { answerQuestions, completedCount, finishLab, renderConsole, savedProjects, type User } from "../test-helpers";
import { KubernetesMicroservicesAzureConsole } from "./kubernetes-microservices-azure";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const commands = () => within(screen.getByRole("toolbar", { name: "Commands" }));
const dialog = () => within(screen.getByRole("dialog"));

async function openService(user: User, query: string, name: string) {
  const search = screen.getByRole("combobox", { name: "Search services" });
  await user.clear(search);
  await user.type(search, query);
  const list = screen.getByRole("listbox", { name: "Services" });
  const option = within(list).getByRole("option", { name: new RegExp(name) });
  await user.click(within(option).getByRole("button"));
}

async function reviewAndCreate(user: User) {
  await user.click(screen.getByRole("button", { name: "Review + create" }));
  expect(screen.getByText("Validation passed")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Create" }));
  expect(screen.getByText("Your deployment is complete")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Go to resource" }));
}

async function setNumber(user: User, label: string | RegExp, value: string, scope: Pick<typeof screen, "getByLabelText"> = screen) {
  const field = scope.getByLabelText(label);
  await user.clear(field);
  await user.type(field, value);
}

describe("KubernetesMicroservicesAzureConsole", () => {
  it("starts on Kubernetes services when rendered on its own", () => {
    renderConsole(<KubernetesMicroservicesAzureConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Kubernetes services" })).toBeInTheDocument();
    expect(commands().getByRole("button", { name: "+ Create" })).toBeInTheDocument();
    expect(nav().getByRole("button", { name: "Kubernetes resources" })).toBeInTheDocument();
  });

  it("moves the shop to AKS, rolls back a broken canary, promotes v2 and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="kubernetes-microservices" provider="azure" tour={false} console={KubernetesMicroservicesAzureConsole} />);

    // 1. Registry first, then the cluster.
    await openService(user, "Container registries", "Container registries");
    expect(screen.getByRole("heading", { level: 1, name: "Container registries" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-aks-shop");
    await user.type(screen.getByLabelText("Registry name"), "acr-shop");
    expect(screen.getByText(/can only contain letters and numbers/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Registry name"));
    await user.type(screen.getByLabelText("Registry name"), "acrshopva");
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "acrshopva" })).toBeInTheDocument();
    expect(screen.getByText("acrshopva.azurecr.io")).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Repositories" }));
    expect(screen.getByText("v1, v2, v3-broken")).toBeInTheDocument();

    await openService(user, "Kubernetes", "Azure Kubernetes Service");
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    expect(screen.getByRole("heading", { level: 1, name: "Create Kubernetes cluster" })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-aks-shop");
    await user.type(screen.getByLabelText("Kubernetes cluster name"), "aks-shop");
    expect(screen.getByLabelText("Kubernetes version")).toHaveValue("1.32");
    await user.click(screen.getByRole("tab", { name: "Node pools" }));
    await user.selectOptions(screen.getByLabelText("Node size"), "Standard_D2s_v5");
    await setNumber(user, "Node count", "1");
    expect(screen.getByText(/single point of failure/)).toBeInTheDocument();
    await setNumber(user, "Node count", "3");
    await user.click(screen.getByRole("tab", { name: "Networking" }));
    expect(screen.getByRole("radio", { name: /^Azure CNI Overlay/ })).toBeChecked();
    await user.selectOptions(screen.getByLabelText(/^Network policy/), "azure");
    await user.click(screen.getByRole("tab", { name: "Integrations" }));
    await user.selectOptions(screen.getByLabelText("Container registry"), "acrshopva");
    await user.click(screen.getByRole("tab", { name: "Monitoring" }));
    expect(screen.getByRole("checkbox", { name: "Enable Container insights" })).toBeChecked();
    await user.click(screen.getByRole("tab", { name: "Security" }));
    expect(screen.getByRole("radio", { name: /^System-assigned managed identity/ })).toBeChecked();
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "aks-shop" })).toBeInTheDocument();
    expect(screen.getByText("acrshopva.azurecr.io (AcrPull)")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. Workloads.
    await user.click(nav().getByRole("button", { name: "Kubernetes resources" }));
    expect(screen.getByRole("heading", { level: 1, name: "aks-shop | Kubernetes resources" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Apply manifest" }));
    await user.click(dialog().getByRole("button", { name: "Apply" }));
    expect(dialog().getByText(/Paste a Kubernetes manifest/)).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Insert manifest template" }));
    expect((dialog().getByLabelText("Manifest (YAML)") as HTMLTextAreaElement).value).toContain("acrshopva.azurecr.io/checkout:v1");
    await user.click(dialog().getByRole("button", { name: "Apply" }));
    expect(screen.getByText(/Manifest applied/)).toBeInTheDocument();
    const deployments = within(screen.getByRole("table", { name: "Deployments" }));
    expect(deployments.getByText("catalog")).toBeInTheDocument();
    expect(deployments.getAllByText("2/2")).toHaveLength(2);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. Istio add-on, Istio resources and Application Gateway for Containers.
    await user.click(nav().getByRole("button", { name: "Service mesh" }));
    await user.click(commands().getByRole("button", { name: "Configure mesh" }));
    await user.click(within(dialog().getByRole("radiogroup", { name: "Istio-based service mesh" })).getByRole("radio", { name: "Enabled" }));
    await user.click(dialog().getByRole("checkbox", { name: /^External ingress gateway/ }));
    await user.click(dialog().getByRole("checkbox", { name: /^Enable sidecar injection for namespace shop/ }));
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(screen.getByText(/Istio service mesh updated/)).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Apply Istio resources" }));
    await user.click(dialog().getByRole("button", { name: "Insert Istio template" }));
    await user.click(dialog().getByRole("button", { name: "Apply" }));
    expect(screen.getByText(/Istio resources applied/)).toBeInTheDocument();
    expect(screen.getByText("v1 100%, v2 0%")).toBeInTheDocument();

    await openService(user, "Application gateways", "Application gateways");
    expect(screen.getByRole("heading", { level: 1, name: "Application Gateway for Containers" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-aks-shop");
    await user.type(screen.getByLabelText("Name"), "agc-shop");
    await user.click(screen.getByRole("tab", { name: "Frontends" }));
    await user.type(screen.getByLabelText("Frontend name"), "fe-shop");
    await user.click(screen.getByRole("tab", { name: "Association" }));
    await user.selectOptions(screen.getByLabelText("Subnet"), "aks-subnet");
    expect(screen.getByText(/must be delegated/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Subnet"), "subnet-agc");
    await user.selectOptions(screen.getByLabelText(/^Backend/), "aks-istio-ingress/aks-istio-ingressgateway-external");
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "agc-shop" })).toBeInTheDocument();
    expect(screen.getByText(/^http:\/\/.+\.alb\.azure\.com$/)).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Test frontend (simulated)" }));
    expect(within(screen.getByRole("table", { name: "Frontend test results" })).getAllByText("checkout v1")).toHaveLength(10);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. Network policies, the HPA and the simulated tests.
    await openService(user, "Kubernetes", "Azure Kubernetes Service");
    await user.click(within(screen.getByRole("table", { name: "Kubernetes services" })).getByRole("button", { name: "aks-shop" }));
    await user.click(nav().getByRole("button", { name: "Network policies" }));
    for (const name of ["default-deny-ingress", "allow-ingress-to-checkout", "allow-checkout-to-catalog"]) {
      await user.click(commands().getByRole("button", { name: "Apply policy" }));
      await user.click(dialog().getByRole("button", { name: "Apply" }));
      expect(screen.getByText(`Applied ${name}.`)).toBeInTheDocument();
    }
    await user.click(nav().getByRole("button", { name: "Kubernetes resources" }));
    await user.click(commands().getByRole("button", { name: "Create autoscaler" }));
    await setNumber(user, "Minimum replicas", "2", dialog());
    await setNumber(user, "Maximum replicas", "10", dialog());
    await setNumber(user, "Target CPU utilization (%)", "60", dialog());
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(screen.getByText("The checkout Horizontal Pod Autoscaler is saved.")).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Load test (simulated)" }));
    await user.click(screen.getByRole("tab", { name: "Autoscaling" }));
    expect(screen.getByText("Checkout scaled out")).toBeInTheDocument();
    expect(screen.getByText(/went from 2 to 4 pods/)).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Network policies" }));
    await user.click(commands().getByRole("button", { name: "Policy test (simulated)" }));
    expect(screen.getByText("Policy test passed")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Policy test results" })).getAllByText("denied").length).toBeGreaterThan(0);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Break the canary, watch the automatic rollback, then promote v2.
    await user.click(nav().getByRole("button", { name: "Canary releases" }));
    await user.click(commands().getByRole("button", { name: "Shift traffic" }));
    await user.selectOptions(dialog().getByLabelText("Candidate image"), "v3-broken");
    await user.click(dialog().getByRole("button", { name: "Apply weights" }));
    expect(screen.getByText("Traffic shifted: 90% checkout:v1, 10% checkout:v3-broken.")).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Run analysis (simulated)" }));
    expect(screen.getByText("Automatic rollback")).toBeInTheDocument();
    expect(screen.getByText(/error rate 7\.8%/)).toBeInTheDocument();
    expect(screen.getByText("checkout:v1 at 100%")).toBeInTheDocument();
    expect(commands().getByRole("button", { name: "Promote" })).toBeDisabled();
    await user.click(commands().getByRole("button", { name: "Shift traffic" }));
    await user.selectOptions(dialog().getByLabelText("Candidate image"), "v2");
    await user.click(dialog().getByRole("button", { name: "Apply weights" }));
    await user.click(commands().getByRole("button", { name: "Run analysis (simulated)" }));
    expect(screen.getByText("The canary is within the error budget")).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Promote" }));
    expect(screen.getByText("Promoted checkout:v2 to 100% of traffic.")).toBeInTheDocument();
    expect(screen.getByText("checkout:v2 at 100%")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => expect(savedProjects()).toHaveLength(1));
    const project = savedProjects()[0];
    expect(project).toMatchObject({ labId: "kubernetes-microservices", provider: "azure" });
    const value = (label: string) => project.resources.find((row) => row.label === label)?.value;
    expect(project.resources.length).toBeGreaterThanOrEqual(5);
    expect(value("AKS cluster")).toMatch(/aks-shop \(rg-aks-shop, Kubernetes 1\.32, 3 x Standard_D2s_v5, Azure CNI Overlay, Azure network policy/);
    expect(value("Container registry")).toMatch(/acrshopva\.azurecr\.io \(Standard, admin user off, AcrPull for aks-shop-agentpool\)/);
    expect(value("Workloads")).toMatch(/catalog 2\/2 \+ Service, checkout 4\/4 \+ Service .*sidecars injected/);
    expect(value("Istio mesh and ingress")).toMatch(/Gateway shop-gateway.*agc-shop frontend fe-shop at http:\/\/.+\.alb\.azure\.com/);
    expect(value("Network policies and HPA")).toMatch(/3 policies.*2-10 at 60% CPU, 4 replicas after load test; policy test passed/);
    expect(value("Canary release")).toBe("stable checkout:v2 at 100%; automatic rollback: v3-broken at 10% had 7.8% errors, returned to v1");
    expect(project.writeUp?.sections.map((section) => section.taskId)).toEqual([
      "create-cluster",
      "deploy-services",
      "configure-mesh",
      "secure-scale",
      "canary-release",
    ]);
  }, 240_000);
});
