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
/**
 * A result in the AWS search, a Cloudscape autosuggest. Matched by text:
 * the match highlight splits the name into separate elements.
 */
const option = (name: RegExp) => {
  const match = screen.getAllByRole("option").find((element) => name.test(element.textContent ?? ""));
  if (!match) {
    throw new Error(`No search result matches ${name}`);
  }
  return match;
};

describe("CloudLab", () => {
  it("starts on Console Home and only opens the lab's service", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="static-website" provider="aws" tour={false} console={S3Console} />);

    expect(screen.getByRole("heading", { level: 1, name: /Console Home/ })).toBeInTheDocument();
    expect(screen.getByText(/Where to go/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Buckets" })).toBeNull();

    // A service outside the lab is listed but blocked.
    await user.type(search(), "lambda");
    expect(within(option(/Lambda/)).getByText("Not in this lab")).toBeInTheDocument();
    await user.click(option(/Lambda/));
    expect(screen.getByText(/Lambda isn't part of this lab/)).toBeInTheDocument();

    // The lab's service opens from search.
    await user.clear(search());
    await user.type(search(), "s3");
    await user.click(option(/Amazon S3/));
    expect(screen.getByRole("heading", { level: 1, name: "Buckets" })).toBeInTheDocument();
    expect(screen.queryByText(/Where to go/)).toBeNull();

    // Work survives a trip back to Home.
    await user.click(screen.getAllByRole("button", { name: "Create bucket" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Bucket name" }), "ana-portfolio-site");
    await user.click(screen.getByRole("button", { name: "Create bucket" }));
    // The Cloud Sim logo in the top navigation goes back to Console Home.
    await user.click(screen.getByRole("link", { name: /Cloud Sim/ }));
    expect(screen.getByRole("heading", { level: 1, name: /Console Home/ })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /Amazon S3/ })[0]);
    expect(screen.getByRole("button", { name: "ana-portfolio-site" })).toBeInTheDocument();
  });

  it("leaves the lab by replacing the console in the history, in both consoles", async () => {
    const user = userEvent.setup();
    const onExit = vi.fn();

    const aws = renderConsole(
      <CloudLab labId="static-website" provider="aws" tour={false} console={S3Console} onExit={onExit} />,
    );
    await user.click(screen.getByRole("link", { name: /Exit lab and return to Lab/ }));
    expect(onExit).toHaveBeenLastCalledWith("/labs/static-website");
    aws.unmount();

    renderConsole(
      <CloudLab labId="secure-account" provider="azure" tour={false} console={EntraConsole} onExit={onExit} />,
    );
    await user.click(screen.getByRole("link", { name: "Exit lab" }));
    expect(onExit).toHaveBeenLastCalledWith("/labs/secure-account");
    expect(onExit).toHaveBeenCalledTimes(2);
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
