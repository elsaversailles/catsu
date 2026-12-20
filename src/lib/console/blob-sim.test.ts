import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  blobLabTasks,
  blobUrlResponse,
  buildProjectFromBlobSim,
  changeBlobTier,
  createContainer,
  createInitialBlobState,
  createStorageAccount,
  findAccount,
  findContainer,
  isBlobLabComplete,
  recordBlobUrlCheck,
  recordWebsiteVisit,
  setAllowAnonymous,
  setStaticWebsite,
  uploadIndexBlob,
  validateAccountName,
  validateResourceGroupName,
  webEndpointResponse,
  type BlobResult,
  type BlobSimState,
  type CreateAccountInput,
} from "./blob-sim";

const NOW = "2026-12-13T12:00:00.000Z";
const NAME = "anaportfolio";

const input: CreateAccountInput = {
  name: NAME,
  resourceGroup: "rg-portfolio",
  region: "eastus",
  redundancy: "LRS",
  defaultTier: "Hot",
  allowAnonymous: false,
};

function ok(result: BlobResult): BlobSimState {
  if (!result.ok) {
    throw new Error(`Expected success, got: ${result.error}`);
  }
  return result.state;
}

function withAccount(overrides: Partial<CreateAccountInput> = {}): BlobSimState {
  return ok(createStorageAccount(createInitialBlobState(), { ...input, ...overrides }, NOW));
}

function upload(state: BlobSimState, tier: "Hot" | "Cool" | "Archive" = "Hot", overwrite = true) {
  return uploadIndexBlob(state, NAME, "$web", { siteTitle: "Ana's site", tagline: "Learning cloud.", tier, overwrite }, NOW);
}

function hosted(): BlobSimState {
  let state = withAccount();
  state = ok(setStaticWebsite(state, NAME, { enabled: true, indexDocument: "index.html", errorDocument: "" }, NOW));
  return ok(upload(state));
}

describe("names", () => {
  const state = createInitialBlobState();

  it("enforces storage account naming rules", () => {
    expect(validateAccountName(state, NAME)).toBeNull();
    expect(validateAccountName(state, "ana-portfolio")).toMatch(/lowercase letters and numbers/);
    expect(validateAccountName(state, "ab")).toMatch(/3 to 24/);
    expect(validateAccountName(state, "a".repeat(25))).toMatch(/3 to 24/);
    expect(validateAccountName(state, "storage")).toMatch(/already taken/);
  });

  it("enforces resource group naming rules", () => {
    expect(validateResourceGroupName("rg-portfolio_1")).toBeNull();
    expect(validateResourceGroupName("")).toMatch(/Enter/);
    expect(validateResourceGroupName("bad name")).toMatch(/90/);
    expect(validateResourceGroupName("ends.")).toMatch(/period/);
  });
});

describe("storage account", () => {
  it("records the resource group once", () => {
    let state = withAccount();
    state = ok(createStorageAccount(state, { ...input, name: "anaportfolio2" }, NOW));
    expect(state.resourceGroups).toEqual(["rg-portfolio"]);
    expect(state.accounts).toHaveLength(2);
  });

  it("creates the $web container when the static website is enabled", () => {
    const state = ok(
      setStaticWebsite(withAccount(), NAME, { enabled: true, indexDocument: "index.html", errorDocument: "" }, NOW),
    );
    expect(findContainer(findAccount(state, NAME)!, "$web")).toMatchObject({ anonymousAccess: "private", blobs: [] });
  });

  it("keeps $web and its files when the static website is disabled", () => {
    let state = hosted();
    state = ok(setStaticWebsite(state, NAME, { enabled: false, indexDocument: "", errorDocument: "" }, NOW));
    expect(findContainer(findAccount(state, NAME)!, "$web")?.blobs).toHaveLength(1);
    expect(webEndpointResponse(findAccount(state, NAME)!).code).toBe("WebsiteDisabled");
  });

  it("won't create a public container while anonymous access is off", () => {
    const result = createContainer(withAccount(), NAME, { name: "images", anonymousAccess: "blob" }, NOW);
    expect(result.ok).toBe(false);
  });

  it("refuses to overwrite a blob unless asked", () => {
    const result = upload(hosted(), "Hot", false);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/Overwrite if files already exist/);
    }
  });
});

describe("endpoints", () => {
  it("serves the site publicly even with anonymous blob access off", () => {
    let state = withAccount();
    const account = () => findAccount(state, NAME)!;
    expect(webEndpointResponse(account()).code).toBe("WebsiteDisabled");

    state = ok(setStaticWebsite(state, NAME, { enabled: true, indexDocument: "index.html", errorDocument: "" }, NOW));
    expect(webEndpointResponse(account()).code).toBe("WebContentNotFound");

    state = ok(upload(state, "Archive"));
    expect(webEndpointResponse(account()).code).toBe("BlobArchived");

    state = ok(changeBlobTier(state, NAME, "$web", "index.html", "Hot"));
    expect(webEndpointResponse(account()).status).toBe(200);
    expect(account().allowAnonymous).toBe(false);
  });

  it("blocks the blob URL when anonymous access is off", () => {
    const account = findAccount(hosted(), NAME)!;
    expect(blobUrlResponse(account, "$web", "index.html").code).toBe("PublicAccessNotPermitted");
  });

  it("still blocks the blob URL in a private container when anonymous access is on", () => {
    const state = ok(setAllowAnonymous(hosted(), NAME, true));
    expect(blobUrlResponse(findAccount(state, NAME)!, "$web", "index.html").code).toBe("ResourceNotFound");
  });
});

describe("lab tasks", () => {
  it("hints when the page uses a tier that costs more to read", () => {
    let state = withAccount();
    state = ok(setStaticWebsite(state, NAME, { enabled: true, indexDocument: "index.html", errorDocument: "" }, NOW));
    state = ok(upload(state, "Cool"));
    const task = blobLabTasks(state).find((item) => item.id === "upload-index");
    expect(task?.done).toBe(false);
    expect(plainGuideText(task?.hint ?? "")).toMatch(/charges more/);
  });

  it("doesn't count the blob URL check while anonymous access is on", () => {
    let state = ok(setAllowAnonymous(hosted(), NAME, true));
    state = recordBlobUrlCheck(state, NAME);
    const task = blobLabTasks(state).find((item) => item.id === "compare-blob-url");
    expect(task?.done).toBe(false);
    expect(plainGuideText(task?.hint ?? "")).toMatch(/doesn't need it/);
  });

  it("completes and builds a portfolio project", () => {
    let state = hosted();
    state = recordWebsiteVisit(state, NAME);
    expect(isBlobLabComplete(state)).toBe(false);

    state = recordBlobUrlCheck(state, NAME);
    expect(isBlobLabComplete(state)).toBe(true);
    expect(buildProjectFromBlobSim(state, NOW, { rationale: "Hot has the cheapest reads." })).toMatchObject({
      id: "static-website-azure",
      provider: "azure",
      containerName: NAME,
      siteUrl: `https://${NAME}.z13.web.core.windows.net/`,
    });
  });

  it("won't record a visit to a broken site", () => {
    expect(recordWebsiteVisit(withAccount(), NAME).websiteVisits).toEqual([]);
  });
});
