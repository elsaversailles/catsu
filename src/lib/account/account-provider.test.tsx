import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useAccount } from "./account-provider";

function Probe() {
  const account = useAccount();
  return <p>{`${account.status}:${account.user === null ? "none" : "user"}`}</p>;
}

describe("useAccount", () => {
  it("is signed out when there is no provider", () => {
    render(<Probe />);
    expect(screen.getByText("signed-out:none")).toBeInTheDocument();
  });
});