import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LabLauncher } from "./lab-launcher";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

describe("LabLauncher", () => {
  it("sends AWS learners to the S3 console simulator", async () => {
    const user = userEvent.setup();
    render(<LabLauncher />);

    await user.click(screen.getByRole("button", { name: "Start the AWS lab" }));
    expect(push).toHaveBeenCalledWith("/labs/static-website/aws");
  });

  it("sends Azure learners to the portal simulator", async () => {
    const user = userEvent.setup();
    render(<LabLauncher />);

    await user.click(screen.getByRole("radio", { name: /Microsoft Azure/ }));
    expect(screen.getByText(/Serving a public site while blob access stays private/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start the Microsoft Azure lab" }));
    expect(push).toHaveBeenCalledWith("/labs/static-website/azure");
  });
});
