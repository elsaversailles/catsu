import { isContainerNameValid, STATIC_WEBSITE_LAB } from "@/lib/labs/static-website";
import type { CompletedProject } from "@/lib/labs/types";

export const S3_REGIONS = [
  { code: "us-east-1", name: "US East (N. Virginia)" },
  { code: "us-west-2", name: "US West (Oregon)" },
  { code: "eu-west-1", name: "Europe (Ireland)" },
  { code: "ap-southeast-1", name: "Asia Pacific (Singapore)" },
  { code: "ap-southeast-2", name: "Asia Pacific (Sydney)" },
] as const;

export type RegionCode = (typeof S3_REGIONS)[number]["code"];

export type StorageClass = "STANDARD" | "GLACIER";

export const STORAGE_CLASSES: Array<{
  value: StorageClass;
  label: string;
  description: string;
}> = [
  {
    value: "STANDARD",
    label: "Standard",
    description:
      "For frequently accessed data. Millisecond access and no retrieval fee.",
  },
  {
    value: "GLACIER",
    label: "Glacier Flexible Retrieval",
    description:
      "For long-term archives. Objects must be restored before anyone can read them.",
  },
];

export const INDEX_KEY = "index.html";

/** Names "owned" by other accounts in the simulated global namespace. */
const TAKEN_NAMES = new Set([
  "bucket",
  "my-bucket",
  "my-website",
  "portfolio",
  "test",
  "website",
]);

export interface S3Object {
  key: string;
  sizeBytes: number;
  storageClass: StorageClass;
  lastModified: string;
}

export interface Bucket {
  name: string;
  region: RegionCode;
  createdAt: string;
  blockPublicAccess: boolean;
  objects: S3Object[];
  website: { enabled: boolean; indexDocument: string };
  policy: string | null;
}

export interface S3SimState {
  buckets: Bucket[];
  siteTitle: string;
  tagline: string;
  rationale: string;
  successfulVisits: string[];
}

export type SimResult =
  | { ok: true; state: S3SimState }
  | { ok: false; error: string };

export function createInitialSimState(): S3SimState {
  return {
    buckets: [],
    siteTitle: "My first cloud project",
    tagline: "A website I built while learning cloud basics.",
    rationale: "",
    successfulVisits: [],
  };
}

export function regionName(code: string): string {
  return S3_REGIONS.find((region) => region.code === code)?.name ?? code;
}

export function bucketArn(name: string): string {
  return `arn:aws:s3:::${name}`;
}

export function websiteEndpoint(bucket: Pick<Bucket, "name" | "region">): string {
  return `http://${bucket.name}.s3-website-${bucket.region}.amazonaws.com`;
}

export function findBucket(state: S3SimState, name: string): Bucket | undefined {
  return state.buckets.find((bucket) => bucket.name === name);
}

function replaceBucket(state: S3SimState, next: Bucket): S3SimState {
  return {
    ...state,
    buckets: state.buckets.map((bucket) =>
      bucket.name === next.name ? next : bucket,
    ),
  };
}

export function validateBucketName(
  state: S3SimState,
  rawName: string,
): string | null {
  const name = rawName.trim();
  if (!name) {
    return "Enter a bucket name.";
  }
  if (!isContainerNameValid("aws", name)) {
    return "Bucket names must be 3 to 63 characters, use only lowercase letters, numbers, dots and hyphens, and start and end with a letter or number.";
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name)) {
    return "Bucket names can't be formatted like an IP address.";
  }
  if (findBucket(state, name)) {
    return `You already have a bucket named "${name}".`;
  }
  if (TAKEN_NAMES.has(name)) {
    return `A bucket named "${name}" already exists in another account. Bucket names are shared by every account, so choose a different name.`;
  }
  return null;
}

export function createBucket(
  state: S3SimState,
  input: { name: string; region: RegionCode; blockPublicAccess: boolean },
  now: string,
): SimResult {
  const error = validateBucketName(state, input.name);
  if (error) {
    return { ok: false, error };
  }
  const bucket: Bucket = {
    name: input.name.trim(),
    region: input.region,
    createdAt: now,
    blockPublicAccess: input.blockPublicAccess,
    objects: [],
    website: { enabled: false, indexDocument: "" },
    policy: null,
  };
  return { ok: true, state: { ...state, buckets: [...state.buckets, bucket] } };
}

export function deleteBucket(state: S3SimState, name: string): SimResult {
  const bucket = findBucket(state, name);
  if (!bucket) {
    return { ok: false, error: `Bucket "${name}" doesn't exist.` };
  }
  if (bucket.objects.length > 0) {
    return {
      ok: false,
      error: `Bucket "${name}" isn't empty. Empty the bucket before you delete it.`,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      buckets: state.buckets.filter((existing) => existing.name !== name),
      successfulVisits: state.successfulVisits.filter((visit) => visit !== name),
    },
  };
}

export function emptyBucket(state: S3SimState, name: string): SimResult {
  const bucket = findBucket(state, name);
  if (!bucket) {
    return { ok: false, error: `Bucket "${name}" doesn't exist.` };
  }
  return { ok: true, state: replaceBucket(state, { ...bucket, objects: [] }) };
}

export function renderIndexHtml(title: string, tagline: string): string {
  const escape = (value: string) =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  return `<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><title>${escape(title)}</title></head>\n<body>\n<h1>${escape(title)}</h1>\n<p>${escape(tagline)}</p>\n</body>\n</html>\n`;
}

export function uploadIndexPage(
  state: S3SimState,
  bucketName: string,
  input: { siteTitle: string; tagline: string; storageClass: StorageClass },
  now: string,
): SimResult {
  const bucket = findBucket(state, bucketName);
  if (!bucket) {
    return { ok: false, error: `Bucket "${bucketName}" doesn't exist.` };
  }
  if (input.siteTitle.trim().length < 3) {
    return { ok: false, error: "Give your page a title with at least 3 characters." };
  }
  if (input.tagline.trim().length < 3) {
    return { ok: false, error: "Add a short line about yourself or your page." };
  }
  const html = renderIndexHtml(input.siteTitle.trim(), input.tagline.trim());
  const object: S3Object = {
    key: INDEX_KEY,
    sizeBytes: new TextEncoder().encode(html).length,
    storageClass: input.storageClass,
    lastModified: now,
  };
  const next: Bucket = {
    ...bucket,
    objects: [
      ...bucket.objects.filter((existing) => existing.key !== INDEX_KEY),
      object,
    ],
  };
  return {
    ok: true,
    state: {
      ...replaceBucket(state, next),
      siteTitle: input.siteTitle.trim(),
      tagline: input.tagline.trim(),
    },
  };
}

export function setWebsiteHosting(
  state: S3SimState,
  bucketName: string,
  input: { enabled: boolean; indexDocument: string },
): SimResult {
  const bucket = findBucket(state, bucketName);
  if (!bucket) {
    return { ok: false, error: `Bucket "${bucketName}" doesn't exist.` };
  }
  const indexDocument = input.indexDocument.trim();
  if (input.enabled && !indexDocument) {
    return { ok: false, error: "Enter an index document, such as index.html." };
  }
  if (input.enabled && indexDocument.includes("/")) {
    return {
      ok: false,
      error: "The index document name can't contain a slash (/).",
    };
  }
  return {
    ok: true,
    state: replaceBucket(state, {
      ...bucket,
      website: {
        enabled: input.enabled,
        indexDocument: input.enabled ? indexDocument : "",
      },
    }),
  };
}

export function setBlockPublicAccess(
  state: S3SimState,
  bucketName: string,
  enabled: boolean,
): SimResult {
  const bucket = findBucket(state, bucketName);
  if (!bucket) {
    return { ok: false, error: `Bucket "${bucketName}" doesn't exist.` };
  }
  return {
    ok: true,
    state: replaceBucket(state, { ...bucket, blockPublicAccess: enabled }),
  };
}

export interface PolicyAnalysis {
  error: string | null;
  grantsPublicRead: boolean;
  grantsPublicWrite: boolean;
}

const OBJECT_ACTIONS = ["s3:getobject", "s3:putobject", "s3:deleteobject"];

function asArray(value: unknown): unknown[] {
  if (value === undefined) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function isPublicPrincipal(principal: unknown): boolean {
  if (principal === "*") {
    return true;
  }
  if (principal && typeof principal === "object") {
    const aws = (principal as Record<string, unknown>).AWS;
    return asArray(aws).includes("*");
  }
  return false;
}

export function policyTemplate(bucketName: string): string {
  return JSON.stringify(
    {
      Version: "2012-10-17",
      Statement: [
        {
          Sid: "PublicReadForWebsite",
          Effect: "Allow",
          Principal: "*",
          Action: "s3:GetObject",
          Resource: `${bucketArn(bucketName)}/*`,
        },
      ],
    },
    null,
    2,
  );
}

export function analyzePolicy(text: string, bucketName: string): PolicyAnalysis {
  const fail = (error: string): PolicyAnalysis => ({
    error,
    grantsPublicRead: false,
    grantsPublicWrite: false,
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail(
      "The policy isn't valid JSON. Check for a missing comma, quote or bracket.",
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return fail("The policy must be a JSON object.");
  }

  const statements = asArray((parsed as Record<string, unknown>).Statement);
  if (statements.length === 0) {
    return fail("The policy needs a Statement element.");
  }

  const bucketResource = bucketArn(bucketName);
  let grantsPublicRead = false;
  let grantsPublicWrite = false;

  for (const raw of statements) {
    if (!raw || typeof raw !== "object") {
      return fail("Each statement must be a JSON object.");
    }
    const statement = raw as Record<string, unknown>;
    const effect = statement.Effect;
    if (effect !== "Allow" && effect !== "Deny") {
      return fail('Each statement needs an Effect of "Allow" or "Deny".');
    }
    const actions = asArray(statement.Action).map((action) =>
      String(action).toLowerCase(),
    );
    if (actions.length === 0) {
      return fail("Each statement needs an Action.");
    }
    const resources = asArray(statement.Resource).map(String);
    if (resources.length === 0) {
      return fail("Each statement needs a Resource.");
    }
    if (statement.Principal === undefined) {
      return fail("A bucket policy statement needs a Principal.");
    }
    for (const resource of resources) {
      if (resource !== bucketResource && !resource.startsWith(`${bucketResource}/`)) {
        return fail(
          `The resource "${resource}" isn't part of this bucket. Use ${bucketResource}/* for every object in it.`,
        );
      }
    }

    const objectResources = resources.filter((resource) =>
      resource.startsWith(`${bucketResource}/`),
    );
    const usesObjectAction = actions.some((action) => OBJECT_ACTIONS.includes(action));
    if (usesObjectAction && objectResources.length === 0) {
      return fail(
        `Object actions such as s3:GetObject need an object resource. Add /* to the end of the bucket ARN: ${bucketResource}/*`,
      );
    }

    if (effect !== "Allow" || !isPublicPrincipal(statement.Principal)) {
      continue;
    }
    const coversSite = objectResources.some(
      (resource) =>
        resource === `${bucketResource}/*` ||
        resource === `${bucketResource}/${INDEX_KEY}`,
    );
    if (
      coversSite &&
      actions.some((action) => ["s3:getobject", "s3:*", "*"].includes(action))
    ) {
      grantsPublicRead = true;
    }
    if (
      actions.some(
        (action) =>
          action === "*" ||
          action === "s3:*" ||
          action.startsWith("s3:put") ||
          action.startsWith("s3:delete"),
      )
    ) {
      grantsPublicWrite = true;
    }
  }

  return { error: null, grantsPublicRead, grantsPublicWrite };
}

export function putBucketPolicy(
  state: S3SimState,
  bucketName: string,
  text: string,
): SimResult {
  const bucket = findBucket(state, bucketName);
  if (!bucket) {
    return { ok: false, error: `Bucket "${bucketName}" doesn't exist.` };
  }
  const analysis = analyzePolicy(text, bucketName);
  if (analysis.error) {
    return { ok: false, error: analysis.error };
  }
  if (
    bucket.blockPublicAccess &&
    (analysis.grantsPublicRead || analysis.grantsPublicWrite)
  ) {
    return {
      ok: false,
      error:
        "This policy can't be saved. It grants public access, and Block Public Access is on for this bucket. Turn off Block Public Access first, then save the policy again.",
    };
  }
  return { ok: true, state: replaceBucket(state, { ...bucket, policy: text }) };
}

export function deleteBucketPolicy(state: S3SimState, bucketName: string): SimResult {
  const bucket = findBucket(state, bucketName);
  if (!bucket) {
    return { ok: false, error: `Bucket "${bucketName}" doesn't exist.` };
  }
  return { ok: true, state: replaceBucket(state, { ...bucket, policy: null }) };
}

export function isPubliclyReadable(bucket: Bucket): boolean {
  if (bucket.blockPublicAccess || !bucket.policy) {
    return false;
  }
  return analyzePolicy(bucket.policy, bucket.name).grantsPublicRead;
}

export interface WebsiteResponse {
  status: 200 | 403 | 404;
  code: string;
  message: string;
}

export function websiteResponse(bucket: Bucket): WebsiteResponse {
  if (!bucket.website.enabled) {
    return {
      status: 404,
      code: "NoSuchWebsiteConfiguration",
      message: "The bucket doesn't have static website hosting turned on.",
    };
  }
  if (!isPubliclyReadable(bucket)) {
    return {
      status: 403,
      code: "AccessDenied",
      message: "Access denied. Visitors aren't allowed to read objects in this bucket.",
    };
  }
  const index = bucket.objects.find(
    (object) => object.key === bucket.website.indexDocument,
  );
  if (!index) {
    return {
      status: 404,
      code: "NoSuchKey",
      message: `The index document "${bucket.website.indexDocument}" isn't in the bucket.`,
    };
  }
  if (index.storageClass !== "STANDARD") {
    return {
      status: 403,
      code: "InvalidObjectState",
      message:
        "The object is archived in Glacier Flexible Retrieval and must be restored before it can be read.",
    };
  }
  return { status: 200, code: "OK", message: "The website loaded." };
}

export function recordVisit(state: S3SimState, bucketName: string): S3SimState {
  const bucket = findBucket(state, bucketName);
  if (!bucket || websiteResponse(bucket).status !== 200) {
    return state;
  }
  if (state.successfulVisits.includes(bucketName)) {
    return state;
  }
  return { ...state, successfulVisits: [...state.successfulVisits, bucketName] };
}

export function updateRationale(state: S3SimState, rationale: string): S3SimState {
  return { ...state, rationale };
}

export interface LabTask {
  id:
    | "create-bucket"
    | "upload-index"
    | "website-hosting"
    | "block-public-access"
    | "bucket-policy"
    | "visit-site"
    | "explain";
  title: string;
  detail: string;
  done: boolean;
  hint: string | null;
}

function tasksForBucket(state: S3SimState, bucket: Bucket | undefined): LabTask[] {
  const index = bucket?.objects.find((object) => object.key === INDEX_KEY);
  const policy = bucket?.policy ? analyzePolicy(bucket.policy, bucket.name) : null;
  const policyDone = Boolean(
    policy && !policy.error && policy.grantsPublicRead && !policy.grantsPublicWrite,
  );
  const visitDone = Boolean(
    bucket &&
      state.successfulVisits.includes(bucket.name) &&
      websiteResponse(bucket).status === 200,
  );

  let uploadHint: string | null = null;
  if (index && index.storageClass !== "STANDARD") {
    uploadHint =
      "This site is read every day, but index.html is archived. Upload it again with the Standard storage class.";
  }

  let policyHint: string | null = null;
  if (policy?.grantsPublicWrite) {
    policyHint =
      "This policy lets anyone change or delete your files. Grant only s3:GetObject, following least privilege.";
  } else if (bucket?.policy && !policyDone) {
    policyHint = "The policy doesn't give visitors read access to index.html yet.";
  }

  return [
    {
      id: "create-bucket",
      title: "Create a bucket",
      detail: "Choose a Region and a globally unique name. Leave Block Public Access on for now.",
      done: Boolean(bucket),
      hint: null,
    },
    {
      id: "upload-index",
      title: "Upload index.html",
      detail: "Open the bucket and upload your page. Pick the storage class that suits a site people visit every day.",
      done: Boolean(index && index.storageClass === "STANDARD"),
      hint: uploadHint,
    },
    {
      id: "website-hosting",
      title: "Turn on static website hosting",
      detail: "In the Properties tab, enable hosting and set index.html as the index document.",
      done: Boolean(bucket?.website.enabled && bucket.website.indexDocument === INDEX_KEY),
      hint:
        bucket?.website.enabled && bucket.website.indexDocument !== INDEX_KEY
          ? `The index document is "${bucket.website.indexDocument}", but your page is index.html.`
          : null,
    },
    {
      id: "block-public-access",
      title: "Turn off Block Public Access",
      detail: "In the Permissions tab, allow public access for this bucket only. Think about why the default is on.",
      done: Boolean(bucket && !bucket.blockPublicAccess),
      hint: null,
    },
    {
      id: "bucket-policy",
      title: "Add a bucket policy for public read",
      detail: "Let anyone read objects, and nothing else. The resource must end in /*.",
      done: policyDone,
      hint: policyHint,
    },
    {
      id: "visit-site",
      title: "Open your website endpoint",
      detail: "In the Properties tab, open the bucket website endpoint and check that the page loads.",
      done: visitDone,
      hint: null,
    },
    {
      id: "explain",
      title: "Explain your storage class choice",
      detail: "Write at least 20 characters. This becomes part of your project page.",
      done: state.rationale.trim().length >= 20,
      hint: null,
    },
  ];
}

/** The bucket the learner has made the most progress on. Later buckets win ties. */
export function labBucket(state: S3SimState): Bucket | undefined {
  let best: Bucket | undefined;
  let bestScore = -1;
  for (const bucket of state.buckets) {
    const score = tasksForBucket(state, bucket).filter((task) => task.done).length;
    if (score >= bestScore) {
      best = bucket;
      bestScore = score;
    }
  }
  return best;
}

export function labTasks(state: S3SimState): LabTask[] {
  return tasksForBucket(state, labBucket(state));
}

export function isLabComplete(state: S3SimState): boolean {
  return labTasks(state).every((task) => task.done);
}

export function buildProjectFromSim(
  state: S3SimState,
  completedAt: string,
): CompletedProject {
  const bucket = labBucket(state);
  if (!bucket || !isLabComplete(state)) {
    throw new Error("Finish every lab task before creating the project.");
  }
  return {
    id: `${STATIC_WEBSITE_LAB.id}-aws`,
    labId: STATIC_WEBSITE_LAB.id,
    labNumber: STATIC_WEBSITE_LAB.number,
    labTitle: STATIC_WEBSITE_LAB.title,
    provider: "aws",
    providerName: "AWS",
    serviceName: "Amazon S3",
    projectTitle: "Hosting my first website on Amazon S3",
    completedAt,
    containerName: bucket.name,
    siteTitle: state.siteTitle,
    tagline: state.tagline,
    siteUrl: websiteEndpoint(bucket),
    tier: "S3 Standard",
    rationale: state.rationale.trim(),
    resources: [
      { label: "S3 bucket", value: bucket.name },
      { label: "Region", value: `${regionName(bucket.region)} (${bucket.region})` },
      { label: "Website file", value: `${INDEX_KEY} (Standard storage class)` },
      { label: "Static website hosting", value: `On, index document ${INDEX_KEY}` },
      { label: "Block Public Access", value: "Off for this bucket only" },
      { label: "Bucket policy", value: "Public read (s3:GetObject) on objects only" },
    ],
    examTopics: [
      "CLF-C02 3.6: object storage and storage classes",
      "CLF-C02 2.1: the shared responsibility model",
      "CLF-C02 2.3: least privilege in access policies",
    ],
  };
}
