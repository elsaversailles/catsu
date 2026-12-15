import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EntraConsole } from "@/components/console/entra-console";
import { S3Console } from "@/components/console/s3-console";
import { renderConsole } from "@/components/console/test-helpers";
import { CloudLab } from "./cloud-console";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const search = () => screen.getByRole("combobox", { name: "Search services" });
const results = () => within(screen.getByRole("listbox", { name: "Services" }));

describe("CloudLab", () => {
  it("starts on Console Home and only opens the lab's service", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="static-website" provider="aws" tour={false} console={S3Console} />);

    expect(screen.getByRole("heading", { level: 1, name: /Console Home/ })).toBeInTheDocument();
    expect(screen.getByText(/Where to go/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Buckets" })).toBeNull();

    // A service outside the lab is listed but blocked.
    await user.type(search(), "lambda");
    expect(results().getByText("Not in this lab")).toBeInTheDocument();
    await user.click(results().getByRole("button", { name: /Lambda/ }));
    expect(screen.getByText(/Lambda isn't part of this lab/)).toBeInTheDocument();

    // The lab's service opens from search.
    await user.clear(search());
    await user.type(search(), "s3");
    await user.click(results().getByRole("button", { name: /Amazon S3/ }));
    expect(screen.getByRole("heading", { level: 1, name: "Buckets" })).toBeInTheDocument();
    expect(screen.queryByText(/Where to go/)).toBeNull();

    // Work survives a trip back to Home.
    await user.click(screen.getAllByRole("button", { name: "Create bucket" })[0]);
    await user.type(screen.getByLabelText("Bucket name"), "ana-portfolio-site");
    await user.click(screen.getByRole("button", { name: "Create bucket" }));
    await user.click(screen.getByRole("button", { name: "Go to Console Home" }));
    expect(screen.getByRole("heading", { level: 1, name: /Console Home/ })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /Amazon S3/ })[0]);
    expect(screen.getByRole("button", { name: "ana-portfolio-site" })).toBeInTheDocument();
  });

  it("sends the Azure portal's own Home links back to Home", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="secure-account" provider="azure" tour={false} console={EntraConsole} />);

    expect(screen.getByRole("heading", { name: "Azure services" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Recent resources" })).toHaveTextContent("rg-portfolio");

    await user.click(screen.getByRole("button", { name: "Microsoft Entra ID" }));
    expect(screen.getByRole("heading", { level: 1, name: /Sandbox Tenant/ })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Home" })[0]);
    expect(screen.getByRole("heading", { name: "Azure services" })).toBeInTheDocument();

    // Resource groups is allowed in this lab too, and opens its own page.
    await user.click(screen.getAllByRole("button", { name: "Resource groups" })[0]);
    expect(screen.getByRole("heading", { level: 1, name: /Resource groups/ })).toBeInTheDocument();
  });
});
