import { afterEach, describe, expect, it, vi } from "vitest";
import { imageStore } from "./image-store";

afterEach(async () => {
  imageStore.setRemote(null);
  await imageStore.clear();
});

const PROJECT_KEY = "project:static-website-aws:create-bucket";
const DRAFT_KEY = "draft:static-website:aws:create-bucket";

describe("image store with an account", () => {
  it("fetches a missing project image from the account and keeps a copy", async () => {
    const remote = { get: vi.fn(async () => "data:image/jpeg;base64,REMOTE"), put: vi.fn(async () => true) };
    imageStore.setRemote(remote);
    expect(await imageStore.get(PROJECT_KEY)).toBe("data:image/jpeg;base64,REMOTE");
    imageStore.setRemote(null);
    expect(await imageStore.get(PROJECT_KEY)).toBe("data:image/jpeg;base64,REMOTE");
    expect(remote.get).toHaveBeenCalledTimes(1);
  });

  it("prefers the copy on this device", async () => {
    const remote = { get: vi.fn(async () => "data:image/jpeg;base64,REMOTE"), put: vi.fn(async () => true) };
    await imageStore.put(PROJECT_KEY, "data:image/jpeg;base64,LOCAL");
    imageStore.setRemote(remote);
    expect(await imageStore.get(PROJECT_KEY)).toBe("data:image/jpeg;base64,LOCAL");
    expect(remote.get).not.toHaveBeenCalled();
  });

  it("never asks the account for draft images", async () => {
    const remote = { get: vi.fn(async () => "data:image/jpeg;base64,REMOTE"), put: vi.fn(async () => true) };
    imageStore.setRemote(remote);
    expect(await imageStore.get(DRAFT_KEY)).toBeNull();
    expect(remote.get).not.toHaveBeenCalled();
  });

  it("reads null when the account can't be reached", async () => {
    imageStore.setRemote({ get: async () => Promise.reject(new Error("offline")), put: async () => false });
    expect(await imageStore.get(PROJECT_KEY)).toBeNull();
  });

  it("uploads a saved project image only when signed in", async () => {
    await imageStore.put(PROJECT_KEY, "data:image/jpeg;base64,LOCAL");
    expect(await imageStore.upload(PROJECT_KEY)).toBe(false);
    const remote = { get: vi.fn(async () => null), put: vi.fn(async () => true) };
    imageStore.setRemote(remote);
    expect(await imageStore.upload(PROJECT_KEY)).toBe(true);
    expect(remote.put).toHaveBeenCalledWith(PROJECT_KEY, "data:image/jpeg;base64,LOCAL");
    await imageStore.put(DRAFT_KEY, "data:image/jpeg;base64,DRAFT");
    expect(await imageStore.upload(DRAFT_KEY)).toBe(false);
  });
});