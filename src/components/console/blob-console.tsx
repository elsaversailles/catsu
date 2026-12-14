"use client";

import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
import type { CompletedProject } from "@/lib/labs/types";
import {
  ACCESS_TIERS,
  AZURE_REGIONS,
  azureRegionName,
  blobLabTasks,
  blobUrl,
  blobUrlResponse,
  buildProjectFromBlobSim,
  changeBlobTier,
  createContainer,
  createInitialBlobState,
  createStorageAccount,
  deleteStorageAccount,
  findAccount,
  findContainer,
  INDEX_BLOB,
  recordBlobUrlCheck,
  recordWebsiteVisit,
  REDUNDANCY_OPTIONS,
  setAllowAnonymous,
  setStaticWebsite,
  SUBSCRIPTION,
  uploadIndexBlob,
  validateCreateAccount,
  WEB_CONTAINER,
  webEndpoint,
  webEndpointResponse,
  type AccessTier,
  type AzureRegion,
  type BlobResult,
  type BlobSimState,
  type CreateAccountInput,
  type Redundancy,
  type StorageAccount,
} from "@/lib/console/blob-sim";
import { renderIndexHtml } from "@/lib/console/s3-sim";
import { usePortfolio } from "@/lib/portfolio-store";
import { taskQuestions } from "@/lib/labs/write-up";
import { ConsoleShell, type NavGroup } from "./console-shell";
import { ConfirmDialog, Modal, WebsitePreviewDialog } from "./dialogs";
import { CopyIcon, ExternalIcon, FileIcon, RefreshIcon, StorageGlyph } from "./icons";
import { LabGuide } from "./lab-guide";
import { useWriteUp } from "./use-write-up";
import { Breadcrumbs, CompletionView, FormSection } from "./page-parts";
import { Alert, Button, Card, Field, inputClass, KeyValue, StatusPill, TextInput } from "./ui";

type AccountPage = "overview" | "containers" | "static-website" | "configuration";

type View =
  | { name: "home" }
  | { name: "create" }
  | { name: "deployment"; account: string }
  | { name: "account"; account: string; page: AccountPage }
  | { name: "container"; account: string; container: string };

type Panel =
  | { kind: "upload"; account: string; container: string }
  | { kind: "new-container"; account: string }
  | { kind: "blob"; account: string; container: string; blob: string }
  | { kind: "tier"; account: string; container: string; blob: string }
  | { kind: "web-preview"; account: string }
  | { kind: "blob-preview"; account: string; container: string; blob: string }
  | { kind: "delete-account"; account: string }
  | null;

type Flash = { kind: "success" | "error"; message: string } | null;

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "numeric",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const formatDate = (iso: string) => dateFormat.format(new Date(iso));
const formatSize = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(2)} KiB`);

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const anonymousLabels = {
  private: "Private (no anonymous access)",
  blob: "Blob (anonymous read access for blobs only)",
};

export function BlobConsole() {
  const [sim, setSim] = useState<BlobSimState>(createInitialBlobState);
  const [view, setView] = useState<View>({ name: "home" });
  const [panel, setPanel] = useState<Panel>(null);
  const [flash, setFlash] = useState<Flash>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [finished, setFinished] = useState<CompletedProject | null>(null);
  const { saveProject } = usePortfolio();

  const tasks = useMemo(() => blobLabTasks(sim), [sim]);
  const writeUp = useWriteUp("static-website", "azure", tasks);
  const [finishing, setFinishing] = useState(false);
  const now = () => new Date().toISOString();

  const go = useCallback((next: View) => {
    setView(next);
    setNavOpen(false);
    window.scrollTo?.({ top: 0 });
  }, []);

  const run = useCallback(
    (result: BlobResult, success?: string, next?: View): string | null => {
      if (!result.ok) {
        return result.error;
      }
      setSim(result.state);
      setFlash(success ? { kind: "success", message: success } : null);
      if (next) {
        go(next);
      }
      return null;
    },
    [go],
  );

  const account = "account" in view ? findAccount(sim, view.account) : undefined;
  const regionLabel = account ? azureRegionName(account.region) : "Global";
  const copied = (text: string) => setFlash({ kind: "success", message: `Copied ${text} to the clipboard.` });

  async function finishLab() {
    setFinishing(true);
    const documentation = await writeUp.finalize(`static-website-azure`);
    const project = buildProjectFromBlobSim(sim, now(), documentation);
    setFinishing(false);
    saveProject(project);
    setFinished(project);
    setFlash(null);
    window.scrollTo?.({ top: 0 });
  }

  const inAccount = account && (view.name === "account" || view.name === "container");
  const accountPage: AccountPage | null =
    view.name === "account" ? view.page : view.name === "container" ? "containers" : null;
  const openPage = (page: AccountPage) => account && go({ name: "account", account: account.name, page });

  const navGroups: NavGroup[] =
    inAccount && account && !finished
      ? [
          {
            label: "Storage account",
            items: [
              { label: "Overview", active: accountPage === "overview", onSelect: () => openPage("overview") },
              { label: "Activity log" },
              { label: "Access control (IAM)" },
            ],
          },
          {
            label: "Data storage",
            items: [
              { label: "Containers", active: accountPage === "containers", onSelect: () => openPage("containers") },
              { label: "File shares" },
              { label: "Queues" },
              { label: "Tables" },
            ],
          },
          {
            label: "Data management",
            items: [
              { label: "Static website", active: accountPage === "static-website", onSelect: () => openPage("static-website") },
              { label: "Lifecycle management" },
            ],
          },
          {
            label: "Settings",
            items: [
              { label: "Configuration", active: accountPage === "configuration", onSelect: () => openPage("configuration") },
              { label: "Endpoints" },
            ],
          },
          {
            label: "Navigate",
            items: [{ label: "All storage accounts", onSelect: () => go({ name: "home" }) }],
          },
        ]
      : [
          {
            label: "Services",
            items: [
              { label: "Storage accounts", active: !finished, onSelect: () => go({ name: "home" }) },
              { label: "Resource groups" },
              { label: "Virtual machines" },
            ],
          },
          {
            label: "Monitoring",
            items: [{ label: "Activity log" }, { label: "Cost management" }],
          },
        ];

  let content: ReactNode;
  if (finished) {
    content = <CompletionView project={finished} />;
  } else if (view.name === "home") {
    content = (
      <AccountListView
        sim={sim}
        onCreate={() => go({ name: "create" })}
        onOpen={(name) => go({ name: "account", account: name, page: "overview" })}
        onDelete={(name) => setPanel({ kind: "delete-account", account: name })}
      />
    );
  } else if (view.name === "create") {
    content = (
      <CreateAccountView
        sim={sim}
        onCancel={() => go({ name: "home" })}
        onCreate={(input) => run(createStorageAccount(sim, input, now()), undefined, { name: "deployment", account: input.name.trim() })}
      />
    );
  } else if (!account) {
    content = (
      <Alert kind="error" title="Resource not found">
        The storage account no longer exists.{" "}
        <button type="button" className="font-semibold underline" onClick={() => go({ name: "home" })}>
          Go to storage accounts
        </button>
      </Alert>
    );
  } else if (view.name === "deployment") {
    content = <DeploymentView account={account} onOpen={() => go({ name: "account", account: account.name, page: "overview" })} />;
  } else if (view.name === "container") {
    const container = findContainer(account, view.container);
    content = container ? (
      <ContainerView
        account={account}
        containerName={container.name}
        onBack={() => openPage("containers")}
        onHome={() => go({ name: "home" })}
        onUpload={() => setPanel({ kind: "upload", account: account.name, container: container.name })}
        onOpenBlob={(blob) => setPanel({ kind: "blob", account: account.name, container: container.name, blob })}
        onChangeTier={(blob) => setPanel({ kind: "tier", account: account.name, container: container.name, blob })}
      />
    ) : (
      <Alert kind="error">The container no longer exists.</Alert>
    );
  } else {
    const header = (
      <ResourceHeader
        title={account.name}
        subtitle="Storage account"
        crumbs={[{ label: "Home", onClick: () => go({ name: "home" }) }, { label: "Storage accounts", onClick: () => go({ name: "home" }) }, { label: account.name }]}
      />
    );
    if (view.page === "overview") {
      content = (
        <>
          {header}
          <OverviewPage account={account} onDelete={() => setPanel({ kind: "delete-account", account: account.name })} />
        </>
      );
    } else if (view.page === "containers") {
      content = (
        <>
          {header}
          <ContainersPage
            account={account}
            onNew={() => setPanel({ kind: "new-container", account: account.name })}
            onOpen={(name) => go({ name: "container", account: account.name, container: name })}
          />
        </>
      );
    } else if (view.page === "static-website") {
      content = (
        <>
          {header}
          <StaticWebsitePage
            key={`${account.name}-${account.staticWebsite.enabled}`}
            account={account}
            onSave={(input) => run(setStaticWebsite(sim, account.name, input, now()), "Saved the static website settings.")}
            onOpenEndpoint={() => {
              setSim((state) => recordWebsiteVisit(state, account.name));
              setPanel({ kind: "web-preview", account: account.name });
            }}
            onCopied={copied}
          />
        </>
      );
    } else {
      content = (
        <>
          {header}
          <ConfigurationPage
            key={`${account.name}-${account.allowAnonymous}`}
            account={account}
            onSave={(allow) => run(setAllowAnonymous(sim, account.name, allow), "Saved the storage account configuration.")}
          />
        </>
      );
    }
  }

  const panelAccount = panel ? findAccount(sim, panel.account) : undefined;

  return (
    <ConsoleShell
      productLabel="Azure Storage"
      navTitle={inAccount && account && !finished ? account.name : "Cloud Sim portal"}
      regionLabel={regionLabel}
      navGroups={navGroups}
      navOpen={navOpen}
      onToggleNav={() => setNavOpen((open) => !open)}
      guide={
        <LabGuide
          tasks={tasks}
          questions={taskQuestions("static-website", "azure")}
          answers={writeUp.answers}
          onAnswer={writeUp.saveAnswer}
          reflection={writeUp.reflection}
          onReflectionChange={writeUp.updateReflection}
          canFinish={writeUp.complete}
          onFinish={() => void finishLab()}
          finishing={finishing}
          finished={Boolean(finished)}
        />
      }
    >
      {flash && !finished && (
        <div className="mb-4">
          <Alert kind={flash.kind} onDismiss={() => setFlash(null)}>
            {flash.message}
          </Alert>
        </div>
      )}
      {content}

      {panel?.kind === "upload" && panelAccount && (
        <UploadPanel
          account={panelAccount}
          containerName={panel.container}
          initialTitle={sim.siteTitle}
          initialTagline={sim.tagline}
          onClose={() => setPanel(null)}
          onUpload={(input) => {
            const error = run(
              uploadIndexBlob(sim, panelAccount.name, panel.container, input, now()),
              `Uploaded ${INDEX_BLOB} to ${panel.container}.`,
            );
            if (!error) {
              setPanel(null);
            }
            return error;
          }}
        />
      )}
      {panel?.kind === "new-container" && panelAccount && (
        <NewContainerPanel
          account={panelAccount}
          onClose={() => setPanel(null)}
          onCreate={(input) => {
            const error = run(createContainer(sim, panelAccount.name, input, now()), `Created container "${input.name.trim()}".`);
            if (!error) {
              setPanel(null);
            }
            return error;
          }}
        />
      )}
      {panel?.kind === "blob" && panelAccount && (
        <BlobPropertiesPanel
          account={panelAccount}
          containerName={panel.container}
          blobName={panel.blob}
          onClose={() => setPanel(null)}
          onCopied={copied}
          onChangeTier={() => setPanel({ ...panel, kind: "tier" })}
          onOpenUrl={() => {
            setSim((state) => recordBlobUrlCheck(state, panelAccount.name));
            setPanel({ ...panel, kind: "blob-preview" });
          }}
        />
      )}
      {panel?.kind === "tier" && panelAccount && (
        <TierPanel
          account={panelAccount}
          containerName={panel.container}
          blobName={panel.blob}
          onClose={() => setPanel(null)}
          onSave={(tier) => {
            const error = run(
              changeBlobTier(sim, panelAccount.name, panel.container, panel.blob, tier),
              `Changed the tier of ${panel.blob} to ${tier}.`,
            );
            if (!error) {
              setPanel(null);
            }
            return error;
          }}
        />
      )}
      {panel?.kind === "web-preview" && panelAccount && (
        <WebsitePreviewDialog
          title="Primary endpoint"
          url={webEndpoint(panelAccount)}
          provider="azure"
          response={webEndpointResponse(panelAccount)}
          siteTitle={sim.siteTitle}
          tagline={sim.tagline}
          onClose={() => setPanel(null)}
        />
      )}
      {panel?.kind === "blob-preview" && panelAccount && (
        <WebsitePreviewDialog
          title="Blob URL"
          url={blobUrl(panelAccount, panel.container, panel.blob)}
          provider="azure"
          response={blobUrlResponse(panelAccount, panel.container, panel.blob)}
          siteTitle={sim.siteTitle}
          tagline={sim.tagline}
          successMessage="The blob is publicly readable through the blob endpoint."
          failureNote="This blob URL is blocked for anonymous visitors. Your site still works, because the static website endpoint serves $web on its own. Containers can stay private."
          onClose={() => setPanel(null)}
        />
      )}
      {panel?.kind === "delete-account" && panelAccount && (
        <ConfirmDialog
          title={`Delete storage account "${panelAccount.name}"`}
          description={
            <p>
              Deleting the storage account permanently deletes every container and blob in it, including your website.
            </p>
          }
          phrase={panelAccount.name}
          confirmLabel="Delete"
          onClose={() => setPanel(null)}
          onConfirm={() => {
            run(deleteStorageAccount(sim, panelAccount.name), `Deleted storage account "${panelAccount.name}".`, { name: "home" });
            setPanel(null);
          }}
        />
      )}
    </ConsoleShell>
  );
}

function ResourceHeader({
  title,
  subtitle,
  crumbs,
}: {
  title: string;
  subtitle: string;
  crumbs: Array<{ label: string; onClick?: () => void }>;
}) {
  return (
    <div className="mb-4">
      <Breadcrumbs items={crumbs} />
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#2453d4] text-white">
          <StorageGlyph width={20} height={20} />
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-[family-name:var(--font-inter)] text-[22px] font-bold leading-7 tracking-[-0.015em]">{title}</h1>
          <p className="text-[12.5px] text-[#536780]">{subtitle}</p>
        </div>
      </div>
    </div>
  );
}

function CommandBar({ children }: { children: ReactNode }) {
  return (
    <div role="toolbar" aria-label="Commands" className="mb-4 flex flex-wrap items-center gap-1 border-y border-[#d7e2f2] bg-white px-2 py-1.5">
      {children}
    </div>
  );
}

function Command({
  label,
  icon,
  onClick,
  disabled,
  title,
}: {
  label: string;
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-[#142d4e] hover:bg-[#edf3ff] hover:text-[#1d42b0] disabled:cursor-not-allowed disabled:text-[#a7b2c2] disabled:hover:bg-transparent"
    >
      {icon}
      {label}
    </button>
  );
}

function AccountListView({
  sim,
  onCreate,
  onOpen,
  onDelete,
}: {
  sim: BlobSimState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onDelete: (name: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const rows = sim.accounts.filter((account) =>
    `${account.name} ${account.resourceGroup} ${account.region}`.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  return (
    <div>
      <Breadcrumbs items={[{ label: "Home", onClick: () => setFilter("") }, { label: "Storage accounts" }]} />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">Storage accounts</h1>
      <p className="mb-3 text-[12.5px] text-[#536780]">{SUBSCRIPTION}</p>
      <CommandBar>
        <Command label="+ Create" onClick={onCreate} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => setFilter((value) => value)} />
        <Command label="Delete" disabled={!selected} onClick={() => selected && onDelete(selected)} />
      </CommandBar>

      <div className="mb-3 max-w-sm">
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          aria-label="Filter for any field"
          placeholder="Filter for any field..."
          className={inputClass}
        />
      </div>
      <p className="mb-2 text-[12.5px] text-[#536780]">
        Showing {rows.length} of {sim.accounts.length} records.
      </p>

      <div className="overflow-x-auto rounded-xl border border-[#d7e2f2] bg-white">
        <table className="w-full min-w-[720px] text-left text-[13.5px]">
          <thead>
            <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
              <th scope="col" className="w-10 px-4 py-2"><span className="sr-only">Select</span></th>
              {["Name", "Type", "Kind", "Resource group", "Location", "Subscription"].map((heading) => (
                <th key={heading} scope="col" className="whitespace-nowrap px-3 py-2">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((account) => (
              <tr key={account.name} className={`border-b border-[#eef2f7] ${selected === account.name ? "bg-[#edf3ff]" : "hover:bg-[#f8fafd]"}`}>
                <td className="px-4 py-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Select ${account.name}`}
                    checked={selected === account.name}
                    onChange={(event) => setSelected(event.target.checked ? account.name : null)}
                    className="size-4 accent-[#2453d4]"
                  />
                </td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <button type="button" onClick={() => onOpen(account.name)} className="font-medium text-[#2453d4] hover:underline">
                    {account.name}
                  </button>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">Storage account</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">StorageV2</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{account.resourceGroup}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{azureRegionName(account.region)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">Sandbox subscription</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="px-5 py-12 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-xl bg-[#edf3ff] text-[#2453d4]">
              <StorageGlyph width={22} height={22} />
            </span>
            <p className="mt-3 font-semibold">{sim.accounts.length === 0 ? "No storage accounts to display" : "No matching storage accounts"}</p>
            {sim.accounts.length === 0 && (
              <>
                <p className="mx-auto mt-1 max-w-sm text-[13px] text-[#536780]">
                  A storage account holds your blobs, files, queues and tables, and gives them a unique address.
                </p>
                <Button variant="primary" className="mt-4" onClick={onCreate}>
                  Create storage account
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

type WizardTab = "basics" | "advanced" | "review";

function CreateAccountView({
  sim,
  onCancel,
  onCreate,
}: {
  sim: BlobSimState;
  onCancel: () => void;
  onCreate: (input: CreateAccountInput) => string | null;
}) {
  const [tab, setTab] = useState<WizardTab>("basics");
  const [rgMode, setRgMode] = useState<"existing" | "new">(sim.resourceGroups.length > 0 ? "existing" : "new");
  const [existingRg, setExistingRg] = useState(sim.resourceGroups[0] ?? "");
  const [newRg, setNewRg] = useState("");
  const [name, setName] = useState("");
  const [region, setRegion] = useState<AzureRegion>("eastus");
  const [redundancy, setRedundancy] = useState<Redundancy>("GRS");
  const [allowAnonymous, setAllowAnonymous] = useState(false);
  const [defaultTier, setDefaultTier] = useState<"Hot" | "Cool">("Hot");
  const [showErrors, setShowErrors] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const input: CreateAccountInput = {
    name,
    resourceGroup: rgMode === "existing" ? existingRg : newRg,
    region,
    redundancy,
    defaultTier,
    allowAnonymous,
  };
  const errors = validateCreateAccount(sim, input);
  const valid = !errors.name && !errors.resourceGroup;

  const tabs: Array<{ id: WizardTab | "networking" | "data-protection" | "encryption" | "tags"; label: string }> = [
    { id: "basics", label: "Basics" },
    { id: "advanced", label: "Advanced" },
    { id: "networking", label: "Networking" },
    { id: "data-protection", label: "Data protection" },
    { id: "encryption", label: "Encryption" },
    { id: "tags", label: "Tags" },
    { id: "review", label: "Review + create" },
  ];
  const order: WizardTab[] = ["basics", "advanced", "review"];
  const index = order.indexOf(tab);

  function goTo(next: WizardTab) {
    if (next === "review") {
      setShowErrors(true);
    }
    setTab(next);
    window.scrollTo?.({ top: 0 });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (tab !== "review") {
      goTo("review");
      return;
    }
    if (!valid) {
      return;
    }
    setSubmitError(onCreate(input));
  }

  const redundancyLabel = REDUNDANCY_OPTIONS.find((option) => option.value === redundancy)?.label;

  return (
    <form onSubmit={submit} noValidate>
      <Breadcrumbs items={[{ label: "Home", onClick: onCancel }, { label: "Storage accounts", onClick: onCancel }, { label: "Create a storage account" }]} />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">Create a storage account</h1>

      <div role="tablist" aria-label="Create a storage account" className="mt-3 flex no-scrollbar overflow-x-auto border-b border-[#d7e2f2]">
        {tabs.map((item) => {
          const enabled = item.id === "basics" || item.id === "advanced" || item.id === "review";
          const selected = item.id === tab;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-disabled={!enabled}
              title={enabled ? undefined : "The defaults are fine for this lab"}
              onClick={() => enabled && goTo(item.id as WizardTab)}
              className={`-mb-px whitespace-nowrap border-b-2 px-3 pb-2 text-[13px] ${
                selected
                  ? "border-[#2453d4] font-semibold text-[#1d42b0]"
                  : enabled
                    ? "border-transparent font-medium text-[#4b607a] hover:text-[#142d4e]"
                    : "cursor-not-allowed border-transparent font-medium text-[#a7b2c2]"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "basics" && (
        <>
          <FormSection
            title="Project details"
            description="Choose the subscription that pays for the account, and a resource group to keep related resources together."
          >
            <Field id="subscription" label="Subscription">
              <select id="subscription" className={inputClass} value={SUBSCRIPTION} disabled>
                <option>{SUBSCRIPTION}</option>
              </select>
            </Field>
            <div>
              {rgMode === "existing" ? (
                <Field id="resource-group" label="Resource group" error={showErrors ? errors.resourceGroup : null}>
                  <select id="resource-group" className={inputClass} value={existingRg} onChange={(event) => setExistingRg(event.target.value)}>
                    {sim.resourceGroups.map((group) => (
                      <option key={group} value={group}>{group}</option>
                    ))}
                  </select>
                </Field>
              ) : (
                <Field
                  id="resource-group"
                  label="Resource group"
                  description="A new resource group. For example, rg-portfolio."
                  error={showErrors ? errors.resourceGroup : null}
                >
                  <TextInput
                    id="resource-group"
                    value={newRg}
                    onChange={(event) => setNewRg(event.target.value)}
                    placeholder="rg-portfolio"
                    autoComplete="off"
                    aria-invalid={Boolean(showErrors && errors.resourceGroup)}
                  />
                </Field>
              )}
              {sim.resourceGroups.length > 0 && (
                <Button variant="link" className="mt-1" onClick={() => setRgMode(rgMode === "existing" ? "new" : "existing")}>
                  {rgMode === "existing" ? "Create new" : "Use existing"}
                </Button>
              )}
            </div>
          </FormSection>

          <FormSection title="Instance details">
            <Field
              id="account-name"
              label="Storage account name"
              description="3 to 24 lowercase letters and numbers. The name must be unique across all of Azure."
              error={showErrors ? errors.name : null}
            >
              <TextInput
                id="account-name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setSubmitError(null);
                }}
                placeholder="mystorageaccount"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(showErrors && errors.name)}
              />
            </Field>
            <Field id="account-region" label="Region">
              <select id="account-region" className={inputClass} value={region} onChange={(event) => setRegion(event.target.value as AzureRegion)}>
                {AZURE_REGIONS.map((option) => (
                  <option key={option.code} value={option.code}>{option.name}</option>
                ))}
              </select>
            </Field>
            <fieldset>
              <legend className="text-[13px] font-semibold">Performance</legend>
              <div className="mt-1.5 space-y-1.5 text-[13px]">
                <label className="flex items-center gap-2">
                  <input type="radio" name="performance" checked readOnly className="size-4 accent-[#2453d4]" />
                  Standard: recommended for most scenarios
                </label>
                <label className="flex items-center gap-2 text-[#a7b2c2]" title="Not part of this lab">
                  <input type="radio" name="performance" disabled className="size-4" />
                  Premium: for low latency workloads
                </label>
              </div>
            </fieldset>
            <Field
              id="account-redundancy"
              label="Redundancy"
              description={REDUNDANCY_OPTIONS.find((option) => option.value === redundancy)?.description}
            >
              <select
                id="account-redundancy"
                className={inputClass}
                value={redundancy}
                onChange={(event) => setRedundancy(event.target.value as Redundancy)}
              >
                {REDUNDANCY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </Field>
          </FormSection>
        </>
      )}

      {tab === "advanced" && (
        <>
          <FormSection title="Security" description="Settings that control how data in this account can be reached.">
            <label className="flex items-start gap-2.5 text-[13px]">
              <input type="checkbox" checked readOnly disabled className="mt-0.5 size-4 accent-[#2453d4]" />
              <span>
                <span className="block font-semibold">Require secure transfer for REST API operations</span>
                <span className="block text-[12.5px] text-[#536780]">Only HTTPS requests are accepted.</span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-[13px]">
              <input
                type="checkbox"
                checked={allowAnonymous}
                onChange={(event) => setAllowAnonymous(event.target.checked)}
                className="mt-0.5 size-4 accent-[#2453d4]"
              />
              <span>
                <span className="block font-semibold">Allow enabling anonymous access on individual containers</span>
                <span className="block text-[12.5px] leading-5 text-[#536780]">
                  Off by default. Leave it off unless a container must be read without signing in.
                </span>
              </span>
            </label>
          </FormSection>
          <FormSection title="Blob storage">
            <fieldset>
              <legend className="text-[13px] font-semibold">Access tier</legend>
              <p className="mt-0.5 text-[12.5px] text-[#536780]">The default tier for new blobs. You can change it per blob later.</p>
              <div className="mt-2 space-y-1.5 text-[13px]">
                {(["Hot", "Cool"] as const).map((tier) => (
                  <label key={tier} className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="default-tier"
                      checked={defaultTier === tier}
                      onChange={() => setDefaultTier(tier)}
                      className="mt-0.5 size-4 accent-[#2453d4]"
                    />
                    <span>
                      <span className="font-semibold">{tier}:</span>{" "}
                      {tier === "Hot" ? "frequently accessed data" : "data that's accessed rarely"}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </FormSection>
        </>
      )}

      {tab === "review" && (
        <div className="mt-4 space-y-4">
          {valid ? (
            <Alert kind="success" title="Validation passed" />
          ) : (
            <Alert kind="error" title="Validation failed. Required information is missing or not valid.">
              <button type="button" className="font-semibold underline" onClick={() => setTab("basics")}>
                Go to the Basics tab
              </button>{" "}
              to fix it.
            </Alert>
          )}
          {submitError && <Alert kind="error">{submitError}</Alert>}
          <Card title="Basics">
            <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
              <KeyValue label="Subscription">{SUBSCRIPTION}</KeyValue>
              <KeyValue label="Resource group">{input.resourceGroup || "Not set"}</KeyValue>
              <KeyValue label="Storage account name">{name || "Not set"}</KeyValue>
              <KeyValue label="Region">{azureRegionName(region)}</KeyValue>
              <KeyValue label="Performance">Standard</KeyValue>
              <KeyValue label="Redundancy">{redundancyLabel}</KeyValue>
            </dl>
          </Card>
          <Card title="Advanced">
            <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
              <KeyValue label="Anonymous access on containers">{allowAnonymous ? "Enabled" : "Disabled"}</KeyValue>
              <KeyValue label="Default access tier">{defaultTier}</KeyValue>
              <KeyValue label="Secure transfer">Enabled</KeyValue>
            </dl>
          </Card>
        </div>
      )}

      <div className="sticky bottom-0 mt-5 flex flex-wrap gap-2 border-t border-[#d7e2f2] bg-[#f5f5f5] py-3">
        {/* Distinct keys stop React reusing the element. Otherwise the click that
            opens the review tab would also submit the form once the button
            becomes type="submit". */}
        {tab === "review" ? (
          <Button key="create" type="submit" variant="primary" disabled={!valid}>
            Create
          </Button>
        ) : (
          <Button key="review" type="button" variant="primary" onClick={() => goTo("review")}>
            Review + create
          </Button>
        )}
        <Button disabled={index === 0} onClick={() => goTo(order[index - 1])}>
          &lt; Previous
        </Button>
        <Button disabled={index === order.length - 1} onClick={() => goTo(order[index + 1])}>
          Next &gt;
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function DeploymentView({ account, onOpen }: { account: StorageAccount; onOpen: () => void }) {
  const deploymentName = `storageaccount-${account.createdAt.replace(/\D/g, "").slice(0, 14)}`;
  return (
    <div>
      <Breadcrumbs items={[{ label: "Home" }, { label: deploymentName }]} />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">{deploymentName} | Overview</h1>
      <p className="mb-4 text-[12.5px] text-[#536780]">Deployment</p>
      <Card>
        <div className="flex flex-wrap items-start gap-4 px-5 py-5">
          <span className="grid size-10 place-items-center rounded-full bg-[#e8f5ed] text-[#007048]">✓</span>
          <div className="min-w-0 flex-1">
            <h2 className="font-[family-name:var(--font-inter)] text-[17px] font-bold">Your deployment is complete</h2>
            <dl className="mt-3 grid gap-3 sm:grid-cols-3">
              <KeyValue label="Deployment name">{deploymentName}</KeyValue>
              <KeyValue label="Subscription">{SUBSCRIPTION}</KeyValue>
              <KeyValue label="Resource group">{account.resourceGroup}</KeyValue>
            </dl>
          </div>
        </div>
        <div className="overflow-x-auto border-t border-[#eef2f7]">
          <table className="w-full min-w-[480px] text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                <th scope="col" className="px-5 py-2">Resource</th>
                <th scope="col" className="px-3 py-2">Type</th>
                <th scope="col" className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="whitespace-nowrap px-5 py-2.5 font-medium">{account.name}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">Storage account</td>
                <td className="px-3 py-2.5"><StatusPill tone="on">OK</StatusPill></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="border-t border-[#eef2f7] px-5 py-4">
          <Button variant="primary" onClick={onOpen}>
            Go to resource
          </Button>
        </div>
      </Card>
    </div>
  );
}

function OverviewPage({ account, onDelete }: { account: StorageAccount; onDelete: () => void }) {
  const redundancy = REDUNDANCY_OPTIONS.find((option) => option.value === account.redundancy);
  return (
    <>
      <CommandBar>
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} />
        <Command label="Delete" onClick={onDelete} />
        <Command label="Move" disabled title="Not part of this lab" />
      </CommandBar>
      <Card title="Essentials">
        <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
          <KeyValue label="Resource group">{account.resourceGroup}</KeyValue>
          <KeyValue label="Location">{azureRegionName(account.region)}</KeyValue>
          <KeyValue label="Subscription">{SUBSCRIPTION}</KeyValue>
          <KeyValue label="Performance">Standard</KeyValue>
          <KeyValue label="Replication">{redundancy?.label}</KeyValue>
          <KeyValue label="Account kind">StorageV2 (general purpose v2)</KeyValue>
          <KeyValue label="Default access tier">{account.defaultTier}</KeyValue>
          <KeyValue label="Anonymous blob access">
            <StatusPill tone={account.allowAnonymous ? "warn" : "on"}>{account.allowAnonymous ? "Enabled" : "Disabled"}</StatusPill>
          </KeyValue>
          <KeyValue label="Static website">
            <StatusPill tone={account.staticWebsite.enabled ? "on" : "off"}>
              {account.staticWebsite.enabled ? "Enabled" : "Disabled"}
            </StatusPill>
          </KeyValue>
        </dl>
      </Card>
    </>
  );
}

function ContainersPage({
  account,
  onNew,
  onOpen,
}: {
  account: StorageAccount;
  onNew: () => void;
  onOpen: (name: string) => void;
}) {
  return (
    <>
      <h2 className="mb-2 font-[family-name:var(--font-inter)] text-[17px] font-bold">Containers</h2>
      <CommandBar>
        <Command label="+ Container" onClick={onNew} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} />
        <Command label="Delete" disabled title="Not part of this lab" />
      </CommandBar>
      <div className="overflow-x-auto rounded-xl border border-[#d7e2f2] bg-white">
        <table className="w-full min-w-[560px] text-left text-[13.5px]">
          <thead>
            <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
              <th scope="col" className="px-5 py-2">Name</th>
              <th scope="col" className="whitespace-nowrap px-3 py-2">Last modified</th>
              <th scope="col" className="whitespace-nowrap px-3 py-2">Anonymous access level</th>
            </tr>
          </thead>
          <tbody>
            {account.containers.map((container) => (
              <tr key={container.name} className="border-b border-[#eef2f7] hover:bg-[#f8fafd]">
                <td className="whitespace-nowrap px-5 py-2.5">
                  <button type="button" onClick={() => onOpen(container.name)} className="font-medium text-[#2453d4] hover:underline">
                    {container.name}
                  </button>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{formatDate(container.createdAt)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{anonymousLabels[container.anonymousAccess]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {account.containers.length === 0 && (
          <div className="px-5 py-10 text-center">
            <p className="font-semibold">You don&apos;t have any containers yet</p>
            <p className="mx-auto mt-1 max-w-sm text-[13px] text-[#536780]">
              Turning on Static website creates a <span className="font-mono">$web</span> container for you.
            </p>
          </div>
        )}
      </div>
    </>
  );
}

function ContainerView({
  account,
  containerName,
  onBack,
  onHome,
  onUpload,
  onOpenBlob,
  onChangeTier,
}: {
  account: StorageAccount;
  containerName: string;
  onBack: () => void;
  onHome: () => void;
  onUpload: () => void;
  onOpenBlob: (blob: string) => void;
  onChangeTier: (blob: string) => void;
}) {
  const container = findContainer(account, containerName)!;
  const [selected, setSelected] = useState<string | null>(null);
  const selectedExists = selected && container.blobs.some((blob) => blob.name === selected);

  return (
    <div>
      <ResourceHeader
        title={container.name}
        subtitle="Container"
        crumbs={[
          { label: "Home", onClick: onHome },
          { label: "Storage accounts", onClick: onHome },
          { label: account.name, onClick: onBack },
          { label: container.name },
        ]}
      />
      {container.name === WEB_CONTAINER && (
        <div className="mb-4">
          <Alert kind="info">
            Files in <span className="font-mono">$web</span> are served by the static website endpoint, even though
            this container is private.
          </Alert>
        </div>
      )}
      <CommandBar>
        <Command label="Upload" onClick={onUpload} />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} />
        <Command label="Change access level" disabled title="Not part of this lab" />
        <Command label="Change tier" disabled={!selectedExists} onClick={() => selected && onChangeTier(selected)} />
        <Command label="Delete" disabled title="Not part of this lab" />
      </CommandBar>
      <p className="mb-2 text-[12.5px] text-[#536780]">
        Authentication method: Access key (simulated) · Location: {container.name}
      </p>
      <div className="overflow-x-auto rounded-xl border border-[#d7e2f2] bg-white">
        <table className="w-full min-w-[640px] text-left text-[13.5px]">
          <thead>
            <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
              <th scope="col" className="w-10 px-4 py-2"><span className="sr-only">Select</span></th>
              {["Name", "Modified", "Access tier", "Blob type", "Size"].map((heading) => (
                <th key={heading} scope="col" className="whitespace-nowrap px-3 py-2">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {container.blobs.map((blob) => (
              <tr key={blob.name} className={`border-b border-[#eef2f7] ${selected === blob.name ? "bg-[#edf3ff]" : "hover:bg-[#f8fafd]"}`}>
                <td className="px-4 py-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Select ${blob.name}`}
                    checked={selected === blob.name}
                    onChange={(event) => setSelected(event.target.checked ? blob.name : null)}
                    className="size-4 accent-[#2453d4]"
                  />
                </td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenBlob(blob.name)}
                    className="inline-flex items-center gap-1.5 font-medium text-[#2453d4] hover:underline"
                  >
                    <FileIcon width={14} height={14} />
                    {blob.name}
                  </button>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{formatDate(blob.lastModified)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{blob.tier}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">Block blob</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{formatSize(blob.sizeBytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {container.blobs.length === 0 && (
          <div className="px-5 py-10 text-center">
            <p className="font-semibold">No blobs found</p>
            <Button className="mt-3" onClick={onUpload}>
              Upload
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function SegmentedToggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-[#bfd0e7] bg-white p-0.5">
      {[false, true].map((option) => (
        <button
          key={String(option)}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={`rounded-full px-4 py-1 text-[13px] font-semibold ${
            value === option ? "bg-[#2453d4] text-white" : "text-[#4b607a] hover:text-[#142d4e]"
          }`}
        >
          {option ? "Enabled" : "Disabled"}
        </button>
      ))}
    </div>
  );
}

function StaticWebsitePage({
  account,
  onSave,
  onOpenEndpoint,
  onCopied,
}: {
  account: StorageAccount;
  onSave: (input: { enabled: boolean; indexDocument: string; errorDocument: string }) => string | null;
  onOpenEndpoint: () => void;
  onCopied: (text: string) => void;
}) {
  const [enabled, setEnabled] = useState(account.staticWebsite.enabled);
  const [indexDocument, setIndexDocument] = useState(account.staticWebsite.indexDocument);
  const [errorDocument, setErrorDocument] = useState(account.staticWebsite.errorDocument);
  const [error, setError] = useState<string | null>(null);
  const dirty =
    enabled !== account.staticWebsite.enabled ||
    (enabled && (indexDocument !== account.staticWebsite.indexDocument || errorDocument !== account.staticWebsite.errorDocument));
  const endpoint = webEndpoint(account);

  function save() {
    setError(onSave({ enabled, indexDocument, errorDocument }));
  }

  return (
    <>
      <h2 className="mb-2 font-[family-name:var(--font-inter)] text-[17px] font-bold">Static website</h2>
      <CommandBar>
        <Command label="Save" disabled={!dirty} onClick={save} />
        <Command
          label="Discard"
          disabled={!dirty}
          onClick={() => {
            setEnabled(account.staticWebsite.enabled);
            setIndexDocument(account.staticWebsite.indexDocument);
            setErrorDocument(account.staticWebsite.errorDocument);
            setError(null);
          }}
        />
      </CommandBar>
      <Card>
        <div className="space-y-5 px-5 py-5">
          <p className="text-[13px] leading-5 text-[#334a68]">
            Serve static content (HTML, CSS, JavaScript and images) directly from a container named{" "}
            <span className="font-mono">$web</span>. Turning this on creates the container.
          </p>
          <div>
            <p className="text-[13px] font-semibold">Static website</p>
            <div className="mt-1.5">
              <SegmentedToggle label="Static website" value={enabled} onChange={(value) => { setEnabled(value); setError(null); }} />
            </div>
          </div>
          {account.staticWebsite.enabled && !dirty && (
            <dl className="grid gap-4 rounded-lg bg-[#f1f5fc] p-4 sm:grid-cols-2">
              <KeyValue label="Primary endpoint">
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onOpenEndpoint}
                    className="inline-flex items-start gap-1 break-all text-left text-[#2453d4] hover:underline"
                  >
                    {endpoint}
                    <ExternalIcon width={13} height={13} className="mt-1 shrink-0" />
                  </button>
                  <button
                    type="button"
                    aria-label="Copy primary endpoint"
                    className="text-[#2453d4]"
                    onClick={async () => {
                      if (await copyText(endpoint)) {
                        onCopied(endpoint);
                      }
                    }}
                  >
                    <CopyIcon width={14} height={14} />
                  </button>
                </span>
              </KeyValue>
              <KeyValue label="Container">$web</KeyValue>
            </dl>
          )}
          {enabled && (
            <>
              <Field id="index-document" label="Index document name" description="The page visitors get at the root of the endpoint." error={error}>
                <TextInput
                  id="index-document"
                  value={indexDocument}
                  placeholder="index.html"
                  onChange={(event) => { setIndexDocument(event.target.value); setError(null); }}
                  aria-invalid={Boolean(error)}
                />
              </Field>
              <Field id="error-document" label="Error document path" description="Optional. The page visitors get when a file isn't found.">
                <TextInput id="error-document" value={errorDocument} placeholder="404.html" onChange={(event) => setErrorDocument(event.target.value)} />
              </Field>
            </>
          )}
          {dirty && <p className="text-[12.5px] text-[#80481b]">You have unsaved changes. Choose Save in the command bar.</p>}
        </div>
      </Card>
    </>
  );
}

function ConfigurationPage({ account, onSave }: { account: StorageAccount; onSave: (allow: boolean) => string | null }) {
  const [allow, setAllow] = useState(account.allowAnonymous);
  const dirty = allow !== account.allowAnonymous;
  return (
    <>
      <h2 className="mb-2 font-[family-name:var(--font-inter)] text-[17px] font-bold">Configuration</h2>
      <CommandBar>
        <Command label="Save" disabled={!dirty} onClick={() => onSave(allow)} />
        <Command label="Discard" disabled={!dirty} onClick={() => setAllow(account.allowAnonymous)} />
      </CommandBar>
      <Card>
        <div className="space-y-5 px-5 py-5">
          <KeyValue label="Secure transfer required">Enabled</KeyValue>
          <div>
            <p className="text-[13px] font-semibold">Allow Blob anonymous access</p>
            <p className="mt-0.5 max-w-xl text-[12.5px] leading-5 text-[#536780]">
              When this is disabled, no container in the account can be read without signing in. The static website
              endpoint isn&apos;t affected.
            </p>
            <div className="mt-2">
              <SegmentedToggle label="Allow Blob anonymous access" value={allow} onChange={setAllow} />
            </div>
            {allow && dirty && (
              <div className="mt-3 max-w-xl">
                <Alert kind="warning">Enabling this lets containers be set to allow anonymous reads. Most accounts don&apos;t need it.</Alert>
              </div>
            )}
          </div>
          <KeyValue label="Minimum TLS version">Version 1.2</KeyValue>
          <KeyValue label="Default access tier">{account.defaultTier}</KeyValue>
        </div>
      </Card>
    </>
  );
}

function UploadPanel({
  account,
  containerName,
  initialTitle,
  initialTagline,
  onClose,
  onUpload,
}: {
  account: StorageAccount;
  containerName: string;
  initialTitle: string;
  initialTagline: string;
  onClose: () => void;
  onUpload: (input: { siteTitle: string; tagline: string; tier: AccessTier; overwrite: boolean }) => string | null;
}) {
  const [added, setAdded] = useState(false);
  const [siteTitle, setTitle] = useState(initialTitle);
  const [tagline, setTagline] = useState(initialTagline);
  const [overwrite, setOverwrite] = useState(false);
  const [tier, setTier] = useState<AccessTier>(account.defaultTier);
  const [error, setError] = useState<string | null>(null);
  const size = new TextEncoder().encode(renderIndexHtml(siteTitle, tagline)).length;

  return (
    <Modal
      side
      title="Upload blob"
      onClose={onClose}
      footer={
        <>
          <Button
            variant="primary"
            disabled={!added}
            onClick={() => setError(onUpload({ siteTitle, tagline, tier, overwrite }))}
          >
            Upload
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-5 text-[13px]">
        <p className="text-[#536780]">
          Destination: <span className="font-mono text-[#142d4e]">{account.name}/{containerName}</span>
        </p>
        {error && <Alert kind="error">{error}</Alert>}
        <div>
          <p className="font-semibold">Files</p>
          {added ? (
            <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-[#d7e2f2] px-3 py-2">
              <span className="inline-flex items-center gap-1.5">
                <FileIcon width={14} height={14} />
                {INDEX_BLOB} <span className="text-[#536780]">({formatSize(size)})</span>
              </span>
              <Button variant="link" onClick={() => setAdded(false)}>Remove</Button>
            </div>
          ) : (
            <div className="mt-1.5 rounded-lg border border-dashed border-[#bfd0e7] px-4 py-6 text-center text-[#536780]">
              <p>Drag and drop isn&apos;t used in this lab.</p>
              <Button className="mt-3" onClick={() => { setAdded(true); setError(null); }}>
                Browse for files
              </Button>
            </div>
          )}
        </div>
        {added && (
          <div className="space-y-4 rounded-lg bg-[#f1f5fc] p-4">
            <p className="text-[12.5px] text-[#536780]">Lab helper: your page is generated from this text.</p>
            <Field id="blob-site-title" label="Page title">
              <TextInput id="blob-site-title" value={siteTitle} maxLength={70} onChange={(event) => setTitle(event.target.value)} />
            </Field>
            <Field id="blob-site-tagline" label="Short introduction">
              <textarea
                id="blob-site-tagline"
                value={tagline}
                maxLength={180}
                rows={3}
                onChange={(event) => setTagline(event.target.value)}
                className="block w-full rounded-md border border-[#8e8e97] bg-white px-2.5 py-2 text-[13.5px] outline-none focus:border-[#2453d4] focus:ring-2 focus:ring-[#2453d4]/20"
              />
            </Field>
          </div>
        )}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={overwrite} onChange={(event) => setOverwrite(event.target.checked)} className="size-4 accent-[#2453d4]" />
          Overwrite if files already exist
        </label>
        <div className="border-t border-[#d7e2f2] pt-4">
          <p className="font-semibold">Advanced</p>
          <div className="mt-3 space-y-4">
            <KeyValue label="Blob type">Block blob</KeyValue>
            <Field id="upload-tier" label="Access tier" description={ACCESS_TIERS.find((item) => item.value === tier)?.description}>
              <select id="upload-tier" className={inputClass} value={tier} onChange={(event) => setTier(event.target.value as AccessTier)}>
                {ACCESS_TIERS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.value}
                    {item.value === account.defaultTier ? " (account default)" : ""}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function NewContainerPanel({
  account,
  onClose,
  onCreate,
}: {
  account: StorageAccount;
  onClose: () => void;
  onCreate: (input: { name: string; anonymousAccess: "private" | "blob" }) => string | null;
}) {
  const [name, setName] = useState("");
  const [level, setLevel] = useState<"private" | "blob">("private");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      side
      title="New container"
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(onCreate({ name, anonymousAccess: level }))}>
            Create
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-5">
        <Field
          id="container-name"
          label="Name"
          description="3 to 63 lowercase letters, numbers and single hyphens."
          error={error}
        >
          <TextInput
            id="container-name"
            value={name}
            onChange={(event) => { setName(event.target.value); setError(null); }}
            autoComplete="off"
            aria-invalid={Boolean(error)}
          />
        </Field>
        <Field id="container-level" label="Anonymous access level">
          <select
            id="container-level"
            className={inputClass}
            value={level}
            disabled={!account.allowAnonymous}
            onChange={(event) => setLevel(event.target.value as "private" | "blob")}
          >
            <option value="private">{anonymousLabels.private}</option>
            <option value="blob">{anonymousLabels.blob}</option>
          </select>
        </Field>
        {!account.allowAnonymous && (
          <Alert kind="info">Anonymous access is disabled for this storage account, so new containers are private.</Alert>
        )}
      </div>
    </Modal>
  );
}

function BlobPropertiesPanel({
  account,
  containerName,
  blobName,
  onClose,
  onCopied,
  onChangeTier,
  onOpenUrl,
}: {
  account: StorageAccount;
  containerName: string;
  blobName: string;
  onClose: () => void;
  onCopied: (text: string) => void;
  onChangeTier: () => void;
  onOpenUrl: () => void;
}) {
  const blob = findContainer(account, containerName)?.blobs.find((item) => item.name === blobName);
  const url = blobUrl(account, containerName, blobName);
  return (
    <Modal
      side
      title={blobName}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onChangeTier}>Change tier</Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      {blob ? (
        <dl className="space-y-4">
          <KeyValue label="URL">
            <span className="break-all font-mono text-[12.5px]">{url}</span>
            <span className="mt-2 flex flex-wrap gap-2">
              <Button onClick={onOpenUrl}>
                <ExternalIcon width={13} height={13} />
                Open URL
              </Button>
              <Button
                onClick={async () => {
                  if (await copyText(url)) {
                    onCopied(url);
                  }
                }}
              >
                <CopyIcon width={13} height={13} />
                Copy URL
              </Button>
            </span>
          </KeyValue>
          <KeyValue label="Last modified">{formatDate(blob.lastModified)}</KeyValue>
          <KeyValue label="Access tier">{blob.tier}</KeyValue>
          <KeyValue label="Blob type">Block blob</KeyValue>
          <KeyValue label="Size">{formatSize(blob.sizeBytes)}</KeyValue>
          <KeyValue label="Content type">text/html</KeyValue>
        </dl>
      ) : (
        <p className="text-[13px] text-[#536780]">The blob no longer exists.</p>
      )}
    </Modal>
  );
}

function TierPanel({
  account,
  containerName,
  blobName,
  onClose,
  onSave,
}: {
  account: StorageAccount;
  containerName: string;
  blobName: string;
  onClose: () => void;
  onSave: (tier: AccessTier) => string | null;
}) {
  const current = findContainer(account, containerName)?.blobs.find((item) => item.name === blobName)?.tier ?? "Hot";
  const [tier, setTier] = useState<AccessTier>(current);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      side
      title="Change tier"
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" disabled={tier === current} onClick={() => setError(onSave(tier))}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4 text-[13px]">
        <p className="text-[#536780]">
          Blob: <span className="font-mono text-[#142d4e]">{blobName}</span> · Current tier: {current}
        </p>
        {error && <Alert kind="error">{error}</Alert>}
        <fieldset className="space-y-2">
          <legend className="font-semibold">Access tier</legend>
          {ACCESS_TIERS.map((item) => (
            <label
              key={item.value}
              className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 ${
                tier === item.value ? "border-[#2453d4] bg-[#edf3ff]" : "border-[#d7e2f2] hover:bg-[#f8fafd]"
              }`}
            >
              <input
                type="radio"
                name="blob-tier"
                checked={tier === item.value}
                onChange={() => setTier(item.value)}
                className="mt-0.5 size-4 accent-[#2453d4]"
              />
              <span>
                <span className="block font-semibold">{item.value}</span>
                <span className="block text-[12.5px] leading-5 text-[#536780]">{item.description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {current === "Archive" && tier !== "Archive" && (
          <Alert kind="info">
            In real Azure, rehydrating a blob out of Archive can take up to 15 hours. The simulator does it right away.
          </Alert>
        )}
      </div>
    </Modal>
  );
}
