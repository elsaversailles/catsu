import { isContainerNameValid, STATIC_WEBSITE_LAB } from "@/lib/labs/static-website";
import type { CompletedProject } from "@/lib/labs/types";
import { renderIndexHtml } from "./s3-sim";

export const AZURE_REGIONS = [
  { code: "eastus", name: "East US" },
  { code: "westeurope", name: "West Europe" },
  { code: "southeastasia", name: "Southeast Asia" },
  { code: "australiaeast", name: "Australia East" },
  { code: "japaneast", name: "Japan East" },
] as const;

export type AzureRegion = (typeof AZURE_REGIONS)[number]["code"];

export type Redundancy = "LRS" | "ZRS" | "GRS" | "GZRS";

export const REDUNDANCY_OPTIONS: Array<{ value: Redundancy; label: string; description: string }> = [
  {
    value: "LRS",
    label: "Locally-redundant storage (LRS)",
    description: "Three copies in one datacenter. The lowest-cost option.",
  },
  {
    value: "ZRS",
    label: "Zone-redundant storage (ZRS)",
    description: "Copies across three availability zones in one region.",
  },
  {
    value: "GRS",
    label: "Geo-redundant storage (GRS)",
    description: "LRS in this region, plus copies in a paired region far away.",
  },
  {
    value: "GZRS",
    label: "Geo-zone-redundant storage (GZRS)",
    description: "ZRS in this region, plus copies in a paired region.",
  },
];

export type AccessTier = "Hot" | "Cool" | "Cold" | "Archive";

export const ACCESS_TIERS: Array<{ value: AccessTier; description: string }> = [
  { value: "Hot", description: "For data that's read often. Highest storage price, lowest access price." },
  { value: "Cool", description: "For data read rarely and kept at least 30 days. Higher access price." },
  { value: "Cold", description: "For data read very rarely and kept at least 90 days." },
  { value: "Archive", description: "Offline. A blob must be rehydrated, which can take hours, before it can be read." },
];

export const WEB_CONTAINER = "$web";
export const INDEX_BLOB = "index.html";
export const SUBSCRIPTION = "Sandbox subscription (simulated)";

/** Names "owned" by other customers in the simulated global namespace. */
const TAKEN_NAMES = new Set(["mystorage", "portfolio", "storage", "test", "website"]);

export interface BlobItem {
  name: string;
  sizeBytes: number;
  tier: AccessTier;
  lastModified: string;
}

export interface BlobContainer {
  name: string;
  anonymousAccess: "private" | "blob";
  createdAt: string;
  blobs: BlobItem[];
}

export interface StorageAccount {
  name: string;
  resourceGroup: string;
  region: AzureRegion;
  redundancy: Redundancy;
  defaultTier: "Hot" | "Cool";
  allowAnonymous: boolean;
  createdAt: string;
  staticWebsite: { enabled: boolean; indexDocument: string; errorDocument: string };
  containers: BlobContainer[];
}

export interface BlobSimState {
  resourceGroups: string[];
  accounts: StorageAccount[];
  siteTitle: string;
  tagline: string;
  rationale: string;
  websiteVisits: string[];
  blobUrlChecks: string[];
}

export type BlobResult = { ok: true; state: BlobSimState } | { ok: false; error: string };

export function createInitialBlobState(): BlobSimState {
  return {
    resourceGroups: [],
    accounts: [],
    siteTitle: "My first cloud project",
    tagline: "A website I built while learning cloud basics.",
    rationale: "",
    websiteVisits: [],
    blobUrlChecks: [],
  };
}

export function azureRegionName(code: string): string {
  return AZURE_REGIONS.find((region) => region.code === code)?.name ?? code;
}

export function webEndpoint(account: Pick<StorageAccount, "name">): string {
  return `https://${account.name}.z13.web.core.windows.net/`;
}

export function blobUrl(account: Pick<StorageAccount, "name">, container: string, blob: string): string {
  return `https://${account.name}.blob.core.windows.net/${container}/${blob}`;
}

export function findAccount(state: BlobSimState, name: string): StorageAccount | undefined {
  return state.accounts.find((account) => account.name === name);
}

export function findContainer(account: StorageAccount, name: string): BlobContainer | undefined {
  return account.containers.find((container) => container.name === name);
}

function replaceAccount(state: BlobSimState, next: StorageAccount): BlobSimState {
  return {
    ...state,
    accounts: state.accounts.map((account) => (account.name === next.name ? next : account)),
  };
}

function missing(name: string): BlobResult {
  return { ok: false, error: `Storage account "${name}" wasn't found.` };
}

export function validateAccountName(state: BlobSimState, raw: string): string | null {
  const name = raw.trim();
  if (!name) {
    return "Enter a storage account name.";
  }
  if (!isContainerNameValid("azure", name)) {
    return "Storage account names must be 3 to 24 characters and use only lowercase letters and numbers.";
  }
  if (findAccount(state, name) || TAKEN_NAMES.has(name)) {
    return `The storage account named "${name}" is already taken. Names are shared across all of Azure, so choose a different one.`;
  }
  return null;
}

export function validateResourceGroupName(raw: string): string | null {
  const name = raw.trim();
  if (!name) {
    return "Enter a resource group name.";
  }
  if (name.length > 90 || !/^[\w.()-]+$/.test(name) || name.endsWith(".")) {
    return "Resource group names can be up to 90 letters, numbers, underscores, hyphens, periods and parentheses, and can't end with a period.";
  }
  return null;
}

export interface CreateAccountInput {
  name: string;
  resourceGroup: string;
  region: AzureRegion;
  redundancy: Redundancy;
  defaultTier: "Hot" | "Cool";
  allowAnonymous: boolean;
}

export function validateCreateAccount(
  state: BlobSimState,
  input: CreateAccountInput,
): { resourceGroup?: string; name?: string } {
  const errors: { resourceGroup?: string; name?: string } = {};
  const rgError = validateResourceGroupName(input.resourceGroup);
  if (rgError) {
    errors.resourceGroup = rgError;
  }
  const nameError = validateAccountName(state, input.name);
  if (nameError) {
    errors.name = nameError;
  }
  return errors;
}

export function createStorageAccount(state: BlobSimState, input: CreateAccountInput, now: string): BlobResult {
  const errors = validateCreateAccount(state, input);
  const firstError = errors.resourceGroup ?? errors.name;
  if (firstError) {
    return { ok: false, error: firstError };
  }
  const resourceGroup = input.resourceGroup.trim();
  const account: StorageAccount = {
    name: input.name.trim(),
    resourceGroup,
    region: input.region,
    redundancy: input.redundancy,
    defaultTier: input.defaultTier,
    allowAnonymous: input.allowAnonymous,
    createdAt: now,
    staticWebsite: { enabled: false, indexDocument: "", errorDocument: "" },
    containers: [],
  };
  return {
    ok: true,
    state: {
      ...state,
      resourceGroups: state.resourceGroups.includes(resourceGroup)
        ? state.resourceGroups
        : [...state.resourceGroups, resourceGroup],
      accounts: [...state.accounts, account],
    },
  };
}

export function deleteStorageAccount(state: BlobSimState, name: string): BlobResult {
  if (!findAccount(state, name)) {
    return missing(name);
  }
  return {
    ok: true,
    state: {
      ...state,
      accounts: state.accounts.filter((account) => account.name !== name),
      websiteVisits: state.websiteVisits.filter((visit) => visit !== name),
      blobUrlChecks: state.blobUrlChecks.filter((check) => check !== name),
    },
  };
}

export function setStaticWebsite(
  state: BlobSimState,
  accountName: string,
  input: { enabled: boolean; indexDocument: string; errorDocument: string },
  now: string,
): BlobResult {
  const account = findAccount(state, accountName);
  if (!account) {
    return missing(accountName);
  }
  const indexDocument = input.indexDocument.trim();
  if (input.enabled && !indexDocument) {
    return { ok: false, error: "Enter an index document name, such as index.html." };
  }
  const hasWeb = Boolean(findContainer(account, WEB_CONTAINER));
  // Enabling creates $web. Disabling keeps $web and its files, as Azure does.
  const containers =
    input.enabled && !hasWeb
      ? [...account.containers, { name: WEB_CONTAINER, anonymousAccess: "private" as const, createdAt: now, blobs: [] }]
      : account.containers;
  return {
    ok: true,
    state: replaceAccount(state, {
      ...account,
      containers,
      staticWebsite: {
        enabled: input.enabled,
        indexDocument: input.enabled ? indexDocument : account.staticWebsite.indexDocument,
        errorDocument: input.enabled ? input.errorDocument.trim() : account.staticWebsite.errorDocument,
      },
    }),
  };
}

export function setAllowAnonymous(state: BlobSimState, accountName: string, allow: boolean): BlobResult {
  const account = findAccount(state, accountName);
  if (!account) {
    return missing(accountName);
  }
  return { ok: true, state: replaceAccount(state, { ...account, allowAnonymous: allow }) };
}

export function validateContainerName(account: StorageAccount, raw: string): string | null {
  const name = raw.trim();
  if (!/^[a-z0-9](?!.*--)[a-z0-9-]{1,61}[a-z0-9]$/.test(name)) {
    return "Container names must be 3 to 63 characters, use lowercase letters, numbers and single hyphens, and start and end with a letter or number.";
  }
  if (findContainer(account, name)) {
    return `A container named "${name}" already exists.`;
  }
  return null;
}

export function createContainer(
  state: BlobSimState,
  accountName: string,
  input: { name: string; anonymousAccess: "private" | "blob" },
  now: string,
): BlobResult {
  const account = findAccount(state, accountName);
  if (!account) {
    return missing(accountName);
  }
  const error = validateContainerName(account, input.name);
  if (error) {
    return { ok: false, error };
  }
  if (input.anonymousAccess !== "private" && !account.allowAnonymous) {
    return {
      ok: false,
      error: "Anonymous access is turned off for this storage account, so containers must be private.",
    };
  }
  return {
    ok: true,
    state: replaceAccount(state, {
      ...account,
      containers: [...account.containers, { name: input.name.trim(), anonymousAccess: input.anonymousAccess, createdAt: now, blobs: [] }],
    }),
  };
}

export function uploadIndexBlob(
  state: BlobSimState,
  accountName: string,
  containerName: string,
  input: { siteTitle: string; tagline: string; tier: AccessTier; overwrite: boolean },
  now: string,
): BlobResult {
  const account = findAccount(state, accountName);
  if (!account) {
    return missing(accountName);
  }
  const container = findContainer(account, containerName);
  if (!container) {
    return { ok: false, error: `Container "${containerName}" wasn't found.` };
  }
  if (input.siteTitle.trim().length < 3) {
    return { ok: false, error: "Give your page a title with at least 3 characters." };
  }
  if (input.tagline.trim().length < 3) {
    return { ok: false, error: "Add a short line about yourself or your page." };
  }
  if (!input.overwrite && container.blobs.some((blob) => blob.name === INDEX_BLOB)) {
    return {
      ok: false,
      error: `The blob "${INDEX_BLOB}" already exists. Select "Overwrite if files already exist" to replace it.`,
    };
  }
  const html = renderIndexHtml(input.siteTitle.trim(), input.tagline.trim());
  const blob: BlobItem = {
    name: INDEX_BLOB,
    sizeBytes: new TextEncoder().encode(html).length,
    tier: input.tier,
    lastModified: now,
  };
  const nextContainer: BlobContainer = {
    ...container,
    blobs: [...container.blobs.filter((existing) => existing.name !== INDEX_BLOB), blob],
  };
  return {
    ok: true,
    state: {
      ...replaceAccount(state, {
        ...account,
        containers: account.containers.map((existing) => (existing.name === containerName ? nextContainer : existing)),
      }),
      siteTitle: input.siteTitle.trim(),
      tagline: input.tagline.trim(),
    },
  };
}

export function changeBlobTier(
  state: BlobSimState,
  accountName: string,
  containerName: string,
  blobName: string,
  tier: AccessTier,
): BlobResult {
  const account = findAccount(state, accountName);
  const container = account && findContainer(account, containerName);
  if (!account || !container || !container.blobs.some((blob) => blob.name === blobName)) {
    return { ok: false, error: `Blob "${blobName}" wasn't found.` };
  }
  const nextContainer: BlobContainer = {
    ...container,
    blobs: container.blobs.map((blob) => (blob.name === blobName ? { ...blob, tier } : blob)),
  };
  return {
    ok: true,
    state: replaceAccount(state, {
      ...account,
      containers: account.containers.map((existing) => (existing.name === containerName ? nextContainer : existing)),
    }),
  };
}

export interface EndpointResponse {
  status: 200 | 400 | 404 | 409;
  code: string;
  message: string;
}

export function webEndpointResponse(account: StorageAccount): EndpointResponse {
  if (!account.staticWebsite.enabled) {
    return {
      status: 400,
      code: "WebsiteDisabled",
      message: "The storage account doesn't have a static website endpoint turned on.",
    };
  }
  const index = findContainer(account, WEB_CONTAINER)?.blobs.find(
    (blob) => blob.name === account.staticWebsite.indexDocument,
  );
  if (!index) {
    return {
      status: 404,
      code: "WebContentNotFound",
      message: `The index document "${account.staticWebsite.indexDocument}" isn't in the $web container.`,
    };
  }
  if (index.tier === "Archive") {
    return {
      status: 409,
      code: "BlobArchived",
      message: "The blob is in the Archive tier and must be rehydrated before it can be read.",
    };
  }
  return { status: 200, code: "OK", message: "The website loaded." };
}

/** Anonymous request to the regular blob endpoint, not the static website endpoint. */
export function blobUrlResponse(account: StorageAccount, containerName: string, blobName: string): EndpointResponse {
  if (!account.allowAnonymous) {
    return {
      status: 409,
      code: "PublicAccessNotPermitted",
      message: "Anonymous access isn't permitted on this storage account.",
    };
  }
  const container = findContainer(account, containerName);
  const blob = container?.blobs.find((item) => item.name === blobName);
  if (!container || container.anonymousAccess === "private" || !blob) {
    return {
      status: 404,
      code: "ResourceNotFound",
      message: "The specified resource doesn't exist, or anonymous access to it isn't allowed.",
    };
  }
  if (blob.tier === "Archive") {
    return {
      status: 409,
      code: "BlobArchived",
      message: "The blob is in the Archive tier and must be rehydrated before it can be read.",
    };
  }
  return { status: 200, code: "OK", message: "The blob was returned." };
}

export function recordWebsiteVisit(state: BlobSimState, accountName: string): BlobSimState {
  const account = findAccount(state, accountName);
  if (!account || webEndpointResponse(account).status !== 200 || state.websiteVisits.includes(accountName)) {
    return state;
  }
  return { ...state, websiteVisits: [...state.websiteVisits, accountName] };
}

export function recordBlobUrlCheck(state: BlobSimState, accountName: string): BlobSimState {
  if (!findAccount(state, accountName) || state.blobUrlChecks.includes(accountName)) {
    return state;
  }
  return { ...state, blobUrlChecks: [...state.blobUrlChecks, accountName] };
}

export function updateBlobRationale(state: BlobSimState, rationale: string): BlobSimState {
  return { ...state, rationale };
}

export interface BlobLabTask {
  id: "create-account" | "static-website" | "upload-index" | "visit-site" | "compare-blob-url" | "explain";
  title: string;
  detail: string;
  done: boolean;
  hint: string | null;
}

function tasksForAccount(state: BlobSimState, account: StorageAccount | undefined): BlobLabTask[] {
  const web = account ? findContainer(account, WEB_CONTAINER) : undefined;
  const index = web?.blobs.find((blob) => blob.name === INDEX_BLOB);
  const websiteOk = Boolean(account?.staticWebsite.enabled && account.staticWebsite.indexDocument === INDEX_BLOB);
  const visited = Boolean(account && state.websiteVisits.includes(account.name) && webEndpointResponse(account).status === 200);
  const checked = Boolean(account && state.blobUrlChecks.includes(account.name) && !account.allowAnonymous);

  let uploadHint: string | null = null;
  if (index && index.tier !== "Hot") {
    uploadHint =
      index.tier === "Archive"
        ? "index.html is archived, so visitors can't read it. Change its tier to Hot."
        : `Visitors read this page every day, and the ${index.tier} tier charges more for each read. Change the tier to Hot.`;
  } else if (!web && account) {
    uploadHint = "Turn on the static website first. That creates the $web container your page goes in.";
  }

  let compareHint: string | null = null;
  if (account?.allowAnonymous) {
    compareHint =
      "Anonymous blob access is on for this account. The website doesn't need it. Turn it off in Configuration.";
  }

  return [
    {
      id: "create-account",
      title: "Create a storage account",
      detail: "Create a resource group and a storage account with a globally unique name. Keep anonymous blob access off.",
      done: Boolean(account),
      hint: null,
    },
    {
      id: "static-website",
      title: "Turn on the static website",
      detail: "In Data management, enable Static website and set index.html as the index document. Azure creates the $web container.",
      done: websiteOk,
      hint:
        account?.staticWebsite.enabled && account.staticWebsite.indexDocument !== INDEX_BLOB
          ? `The index document is "${account.staticWebsite.indexDocument}", but your page is index.html.`
          : null,
    },
    {
      id: "upload-index",
      title: "Upload index.html to $web",
      detail: "Open Containers, then $web, and upload your page. Choose the access tier that suits a site people visit every day.",
      done: Boolean(index && index.tier === "Hot"),
      hint: uploadHint,
    },
    {
      id: "visit-site",
      title: "Open the primary endpoint",
      detail: "On the Static website page, open the primary endpoint and check that your page loads.",
      done: visited,
      hint: null,
    },
    {
      id: "compare-blob-url",
      title: "Compare the blob URL",
      detail: "Open index.html in $web and try its URL. It's blocked, because only the website endpoint is public.",
      done: checked,
      hint: compareHint,
    },
    {
      id: "explain",
      title: "Explain your access tier choice",
      detail: "Write at least 20 characters. This becomes part of your project page.",
      done: state.rationale.trim().length >= 20,
      hint: null,
    },
  ];
}

/** The storage account the learner has made the most progress on. Later accounts win ties. */
export function labAccount(state: BlobSimState): StorageAccount | undefined {
  let best: StorageAccount | undefined;
  let bestScore = -1;
  for (const account of state.accounts) {
    const score = tasksForAccount(state, account).filter((task) => task.done).length;
    if (score >= bestScore) {
      best = account;
      bestScore = score;
    }
  }
  return best;
}

export function blobLabTasks(state: BlobSimState): BlobLabTask[] {
  return tasksForAccount(state, labAccount(state));
}

export function isBlobLabComplete(state: BlobSimState): boolean {
  return blobLabTasks(state).every((task) => task.done);
}

export function buildProjectFromBlobSim(state: BlobSimState, completedAt: string): CompletedProject {
  const account = labAccount(state);
  if (!account || !isBlobLabComplete(state)) {
    throw new Error("Finish every lab task before creating the project.");
  }
  const redundancy = REDUNDANCY_OPTIONS.find((option) => option.value === account.redundancy);
  return {
    id: `${STATIC_WEBSITE_LAB.id}-azure`,
    labId: STATIC_WEBSITE_LAB.id,
    labNumber: STATIC_WEBSITE_LAB.number,
    labTitle: STATIC_WEBSITE_LAB.title,
    provider: "azure",
    providerName: "Microsoft Azure",
    serviceName: "Azure Blob Storage",
    projectTitle: "Hosting my first website on Azure Blob Storage",
    completedAt,
    containerName: account.name,
    siteTitle: state.siteTitle,
    tagline: state.tagline,
    siteUrl: webEndpoint(account),
    tier: "Hot",
    rationale: state.rationale.trim(),
    resources: [
      { label: "Storage account", value: account.name },
      { label: "Resource group", value: account.resourceGroup },
      { label: "Region", value: `${azureRegionName(account.region)} (${account.region})` },
      { label: "Redundancy", value: redundancy?.label ?? account.redundancy },
      { label: "Static website", value: `On, index document ${INDEX_BLOB}` },
      { label: "Website file", value: `$web/${INDEX_BLOB} (Hot tier)` },
      { label: "Anonymous blob access", value: "Off. Only the website endpoint is public." },
    ],
    examTopics: [
      "AZ-900: storage accounts and redundancy options",
      "AZ-900: storage access tiers",
      "AZ-900: resource groups and the Azure resource hierarchy",
    ],
  };
}
