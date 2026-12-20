import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LabLauncher } from "./lab-launcher";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));

describe("LabLauncher", () => {
  it("sends AWS learners to the S3 console simulator", async () => {
    const user = userEvent.setup();
    render(<LabLauncher />);

    expect(screen.getByRole("figure", { name: /Amazon S3 bucket/ })).toBeInTheDocument();
    expect(screen.getAllByAltText("Amazon Simple Storage Service (Amazon S3)").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Start the AWS lab" }));
    expect(replace).toHaveBeenCalledWith("/console/aws?lab=static-website");
  });

  it("sends Azure learners to the portal simulator", async () => {
    const user = userEvent.setup();
    render(<LabLauncher />);

    await user.click(screen.getByRole("radio", { name: /Microsoft Azure/ }));
    expect(screen.getByText(/Serving a public site while blob access stays private/)).toBeInTheDocument();
    expect(screen.getByRole("figure", { name: /\$web container/ })).toBeInTheDocument();
    expect(screen.getByText(/Blob endpoint stays blocked/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start the Microsoft Azure lab" }));
    expect(replace).toHaveBeenCalledWith("/console/azure?lab=static-website");
  });
});
