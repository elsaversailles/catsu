import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  analyzePolicy,
  buildProjectFromSim,
  createBucket,
  createInitialSimState,
  deleteBucket,
  emptyBucket,
  findBucket,
  isLabComplete,
  labTasks,
  policyTemplate,
  putBucketPolicy,
  recordVisit,
  setBlockPublicAccess,
  setWebsiteHosting,
  uploadIndexPage,
  validateBucketName,
  websiteResponse,
  type S3SimState,
  type SimResult,
} from "./s3-sim";

const NOW = "2026-12-13T12:00:00.000Z";
const NAME = "ana-portfolio-site";

function ok(result: SimResult): S3SimState {
  if (!result.ok) {
    throw new Error(`Expected success, got: ${result.error}`);
  }
  return result.state;
}

function withBucket(): S3SimState {
  return ok(
    createBucket(
      createInitialSimState(),
      { name: NAME, region: "us-east-1", blockPublicAccess: true },
      NOW,
    ),
  );
}

function fullyConfigured(): S3SimState {
  let state = withBucket();
  state = ok(
    uploadIndexPage(
      state,
      NAME,
      { siteTitle: "Ana's site", tagline: "Learning cloud.", storageClass: "STANDARD" },
      NOW,
    ),
  );
  state = ok(setWebsiteHosting(state, NAME, { enabled: true, indexDocument: "index.html" }));
  state = ok(setBlockPublicAccess(state, NAME, false));
  state = ok(putBucketPolicy(state, NAME, policyTemplate(NAME)));
  return state;
}

describe("bucket names", () => {
  const state = createInitialSimState();

  it("enforces S3 naming rules", () => {
    expect(validateBucketName(state, NAME)).toBeNull();
    expect(validateBucketName(state, "")).toMatch(/Enter a bucket name/);
    expect(validateBucketName(state, "Has-Caps")).toMatch(/lowercase/);
    expect(validateBucketName(state, "ab")).toMatch(/3 to 63/);
    expect(validateBucketName(state, "192.168.1.10")).toMatch(/IP address/);
  });

  it("teaches that bucket names are global", () => {
    expect(validateBucketName(state, "website")).toMatch(/another account/);
  });

  it("rejects duplicates in the same account", () => {
    expect(validateBucketName(withBucket(), NAME)).toMatch(/already have/);
  });
});

describe("bucket lifecycle", () => {
  it("creates a private bucket with no objects or website", () => {
    const bucket = findBucket(withBucket(), NAME);
    expect(bucket).toMatchObject({
      region: "us-east-1",
      blockPublicAccess: true,
      objects: [],
      policy: null,
      website: { enabled: false, indexDocument: "" },
    });
  });

  it("won't delete a bucket that still has objects", () => {
    const state = fullyConfigured();
    const result = deleteBucket(state, NAME);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/isn't empty/);
    }
    const emptied = ok(emptyBucket(state, NAME));
    expect(ok(deleteBucket(emptied, NAME)).buckets).toHaveLength(0);
  });

  it("replaces index.html when it is uploaded again", () => {
    let state = withBucket();
    state = ok(
      uploadIndexPage(state, NAME, { siteTitle: "One", tagline: "First", storageClass: "GLACIER" }, NOW),
    );
    state = ok(
      uploadIndexPage(state, NAME, { siteTitle: "Two", tagline: "Second", storageClass: "STANDARD" }, NOW),
    );
    const objects = findBucket(state, NAME)?.objects ?? [];
    expect(objects).toHaveLength(1);
    expect(objects[0].storageClass).toBe("STANDARD");
    expect(state.siteTitle).toBe("Two");
  });
});

describe("bucket policies", () => {
  it("rejects invalid JSON", () => {
    expect(analyzePolicy("{ nope", NAME).error).toMatch(/valid JSON/);
  });

  it("rejects resources from another bucket", () => {
    const policy = policyTemplate("someone-else");
    expect(analyzePolicy(policy, NAME).error).toMatch(/isn't part of this bucket/);
  });

  it("requires /* for object actions", () => {
    const policy = policyTemplate(NAME).replace(`${NAME}/*`, NAME);
    expect(analyzePolicy(policy, NAME).error).toMatch(/Add \/\* to the end/);
  });

  it("flags public write access", () => {
    const policy = policyTemplate(NAME).replace('"s3:GetObject"', '"s3:*"');
    expect(analyzePolicy(policy, NAME)).toMatchObject({
      error: null,
      grantsPublicRead: true,
      grantsPublicWrite: true,
    });
  });

  it("blocks public policies while Block Public Access is on", () => {
    const result = putBucketPolicy(withBucket(), NAME, policyTemplate(NAME));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/Turn off Block Public Access first/);
    }
  });
});

describe("website endpoint", () => {
  it("returns the same errors a misconfigured bucket would", () => {
    let state = withBucket();
    const bucket = () => findBucket(state, NAME)!;

    expect(websiteResponse(bucket()).code).toBe("NoSuchWebsiteConfiguration");

    state = ok(setWebsiteHosting(state, NAME, { enabled: true, indexDocument: "index.html" }));
    expect(websiteResponse(bucket())).toMatchObject({ status: 403, code: "AccessDenied" });

    state = ok(setBlockPublicAccess(state, NAME, false));
    state = ok(putBucketPolicy(state, NAME, policyTemplate(NAME)));
    expect(websiteResponse(bucket())).toMatchObject({ status: 404, code: "NoSuchKey" });

    state = ok(
      uploadIndexPage(state, NAME, { siteTitle: "Site", tagline: "Hello", storageClass: "GLACIER" }, NOW),
    );
    expect(websiteResponse(bucket()).code).toBe("InvalidObjectState");

    state = ok(
      uploadIndexPage(state, NAME, { siteTitle: "Site", tagline: "Hello", storageClass: "STANDARD" }, NOW),
    );
    expect(websiteResponse(bucket()).status).toBe(200);
  });

  it("goes back to Access Denied when Block Public Access is turned on again", () => {
    let state = fullyConfigured();
    state = ok(setBlockPublicAccess(state, NAME, true));
    expect(websiteResponse(findBucket(state, NAME)!).code).toBe("AccessDenied");
  });
});

describe("lab tasks", () => {
  it("starts with nothing done", () => {
    expect(labTasks(createInitialSimState()).filter((task) => task.done)).toHaveLength(0);
  });

  it("hints when the page is archived", () => {
    const state = ok(
      uploadIndexPage(withBucket(), NAME, { siteTitle: "Site", tagline: "Hello", storageClass: "GLACIER" }, NOW),
    );
    const upload = labTasks(state).find((task) => task.id === "upload-index");
    expect(upload?.done).toBe(false);
    expect(plainGuideText(upload?.hint ?? "")).toMatch(/archived/);
  });

  it("doesn't accept an over-broad policy", () => {
    let state = fullyConfigured();
    state = ok(
      putBucketPolicy(state, NAME, policyTemplate(NAME).replace('"s3:GetObject"', '"s3:*"')),
    );
    const policy = labTasks(state).find((task) => task.id === "bucket-policy");
    expect(policy?.done).toBe(false);
    expect(plainGuideText(policy?.hint ?? "")).toMatch(/least privilege/);
  });

  it("completes and builds a portfolio project", () => {
    let state = fullyConfigured();
    expect(isLabComplete(state)).toBe(false);

    state = recordVisit(state, NAME);
    expect(isLabComplete(state)).toBe(true);

    const project = buildProjectFromSim(state, NOW, { rationale: "People open the site every day, so Standard fits." });
    expect(project).toMatchObject({
      id: "static-website-aws",
      provider: "aws",
      containerName: NAME,
      siteTitle: "Ana's site",
      siteUrl: `http://${NAME}.s3-website-us-east-1.amazonaws.com`,
      rationale: "People open the site every day, so Standard fits.",
    });
  });

  it("won't record a visit to a broken site", () => {
    const state = recordVisit(withBucket(), NAME);
    expect(state.successfulVisits).toEqual([]);
  });
});
