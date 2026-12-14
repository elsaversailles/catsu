"use client";

import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
import type { CompletedProject } from "@/lib/labs/types";
import {
  analyzePolicy,
  bucketArn,
  buildProjectFromSim,
  createBucket,
  createInitialSimState,
  deleteBucket,
  deleteBucketPolicy,
  emptyBucket,
  findBucket,
  INDEX_KEY,
  isPubliclyReadable,
  labTasks,
  policyTemplate,
  putBucketPolicy,
  recordVisit,
  regionName,
  renderIndexHtml,
  S3_REGIONS,
  setBlockPublicAccess,
  setWebsiteHosting,
  STORAGE_CLASSES,
  uploadIndexPage,
  websiteEndpoint,
  websiteResponse,
  type Bucket,
  type RegionCode,
  type S3SimState,
  type SimResult,
  type StorageClass,
} from "@/lib/console/s3-sim";
import { usePortfolio } from "@/lib/portfolio-store";
import { taskQuestions } from "@/lib/labs/write-up";
import { ConsoleShell } from "./console-shell";
import { ConfirmDialog, WebsitePreviewDialog } from "./dialogs";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  ExternalIcon,
  FileIcon,
  GearIcon,
  RefreshIcon,
  SearchIcon,
  SortIcon,
} from "./icons";
import { LabGuide } from "./lab-guide";
import { useWriteUp } from "./use-write-up";
import { Breadcrumbs, CompletionView, FormActions, FormSection, PageTitle } from "./page-parts";
import {
  Alert,
  Button,
  Card,
  Field,
  IconButton,
  InfoTag,
  inputClass,
  KeyValue,
  StatusPill,
  TextInput,
} from "./ui";

type BucketTab = "objects" | "properties" | "permissions";

type View =
  | { name: "list" }
  | { name: "create" }
  | { name: "bucket"; bucket: string; tab: BucketTab }
  | { name: "upload"; bucket: string }
  | { name: "edit-website"; bucket: string }
  | { name: "edit-bpa"; bucket: string }
  | { name: "edit-policy"; bucket: string };

type Flash = { kind: "success" | "error"; message: string } | null;

type Dialog =
  | { kind: "empty"; bucket: string }
  | { kind: "delete"; bucket: string }
  | { kind: "preview"; bucket: string }
  | null;

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

function formatSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function S3Console() {
  const [sim, setSim] = useState<S3SimState>(createInitialSimState);
  const [view, setView] = useState<View>({ name: "list" });
  const [flash, setFlash] = useState<Flash>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [finished, setFinished] = useState<CompletedProject | null>(null);
  const { saveProject } = usePortfolio();

  const tasks = useMemo(() => labTasks(sim), [sim]);
  const writeUp = useWriteUp("static-website", "aws", tasks);
  const [finishing, setFinishing] = useState(false);

  const go = useCallback((next: View) => {
    setView(next);
    setNavOpen(false);
    window.scrollTo?.({ top: 0 });
  }, []);

  /** Applies a simulator result. Returns the error message when it fails. */
  const run = useCallback(
    (result: SimResult, success?: string, next?: View): string | null => {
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

  const now = () => new Date().toISOString();

  const currentBucket =
    "bucket" in view ? findBucket(sim, view.bucket) : undefined;
  const regionLabel = currentBucket
    ? `${regionName(currentBucket.region)}`
    : "Global";

  async function finishLab() {
    setFinishing(true);
    const documentation = await writeUp.finalize(`static-website-aws`);
    const project = buildProjectFromSim(sim, now(), documentation);
    setFinishing(false);
    saveProject(project);
    setFinished(project);
    setFlash(null);
    window.scrollTo?.({ top: 0 });
  }

  const navGroups = [
    {
      label: "Buckets",
      items: [
        {
          label: "General purpose buckets",
          active: !finished,
          onSelect: () => go({ name: "list" }),
        },
        { label: "Directory buckets" },
        { label: "Table buckets" },
      ],
    },
    {
      label: "Access management",
      items: [{ label: "Access Points" }, { label: "IAM Access Analyzer" }],
    },
    {
      label: "Storage insights",
      items: [{ label: "Storage Lens" }, { label: "Batch Operations" }],
    },
  ];

  let content: ReactNode;
  if (finished) {
    content = <CompletionView project={finished} />;
  } else if (view.name === "list") {
    content = (
      <BucketListView
        sim={sim}
        onCreate={() => go({ name: "create" })}
        onOpen={(name) => go({ name: "bucket", bucket: name, tab: "objects" })}
        onEmpty={(name) => setDialog({ kind: "empty", bucket: name })}
        onDelete={(name) => setDialog({ kind: "delete", bucket: name })}
        onCopied={(arn) =>
          setFlash({ kind: "success", message: `Copied ${arn} to the clipboard.` })
        }
      />
    );
  } else if (view.name === "create") {
    content = (
      <CreateBucketView
        sim={sim}
        onCancel={() => go({ name: "list" })}
        onSubmit={(input) =>
          run(
            createBucket(sim, input, now()),
            `Created bucket "${input.name.trim()}".`,
            { name: "list" },
          )
        }
      />
    );
  } else if (!currentBucket) {
    content = (
      <Alert kind="error" title="Bucket not found">
        The bucket no longer exists.{" "}
        <button type="button" className="font-semibold underline" onClick={() => go({ name: "list" })}>
          Go to buckets
        </button>
      </Alert>
    );
  } else if (view.name === "bucket") {
    content = (
      <BucketDetailView
        bucket={currentBucket}
        tab={view.tab}
        onTab={(tab) => setView({ ...view, tab })}
        onBack={() => go({ name: "list" })}
        onUpload={() => go({ name: "upload", bucket: currentBucket.name })}
        onEditWebsite={() => go({ name: "edit-website", bucket: currentBucket.name })}
        onEditBpa={() => go({ name: "edit-bpa", bucket: currentBucket.name })}
        onEditPolicy={() => go({ name: "edit-policy", bucket: currentBucket.name })}
        onDeletePolicy={() =>
          run(deleteBucketPolicy(sim, currentBucket.name), "Deleted the bucket policy.")
        }
        onOpenEndpoint={() => {
          setSim((state) => recordVisit(state, currentBucket.name));
          setDialog({ kind: "preview", bucket: currentBucket.name });
        }}
        onCopied={(text) =>
          setFlash({ kind: "success", message: `Copied ${text} to the clipboard.` })
        }
      />
    );
  } else if (view.name === "upload") {
    content = (
      <UploadView
        bucket={currentBucket}
        initialTitle={sim.siteTitle}
        initialTagline={sim.tagline}
        onCancel={() => go({ name: "bucket", bucket: currentBucket.name, tab: "objects" })}
        onSubmit={(input) =>
          run(
            uploadIndexPage(sim, currentBucket.name, input, now()),
            `Uploaded ${INDEX_KEY} to s3://${currentBucket.name}.`,
            { name: "bucket", bucket: currentBucket.name, tab: "objects" },
          )
        }
      />
    );
  } else if (view.name === "edit-website") {
    content = (
      <EditWebsiteView
        bucket={currentBucket}
        onCancel={() => go({ name: "bucket", bucket: currentBucket.name, tab: "properties" })}
        onSubmit={(input) =>
          run(
            setWebsiteHosting(sim, currentBucket.name, input),
            "Saved static website hosting settings.",
            { name: "bucket", bucket: currentBucket.name, tab: "properties" },
          )
        }
      />
    );
  } else if (view.name === "edit-bpa") {
    content = (
      <EditBlockPublicAccessView
        bucket={currentBucket}
        onCancel={() => go({ name: "bucket", bucket: currentBucket.name, tab: "permissions" })}
        onSubmit={(enabled) =>
          run(
            setBlockPublicAccess(sim, currentBucket.name, enabled),
            "Saved Block Public Access settings for this bucket.",
            { name: "bucket", bucket: currentBucket.name, tab: "permissions" },
          )
        }
      />
    );
  } else {
    content = (
      <EditPolicyView
        bucket={currentBucket}
        onCancel={() => go({ name: "bucket", bucket: currentBucket.name, tab: "permissions" })}
        onSubmit={(text) =>
          run(
            putBucketPolicy(sim, currentBucket.name, text),
            "Saved the bucket policy.",
            { name: "bucket", bucket: currentBucket.name, tab: "permissions" },
          )
        }
      />
    );
  }

  const dialogBucket = dialog ? findBucket(sim, dialog.bucket) : undefined;

  return (
    <ConsoleShell
      productLabel="Amazon S3"
      navTitle="Amazon S3"
      regionLabel={regionLabel}
      navGroups={navGroups}
      navOpen={navOpen}
      onToggleNav={() => setNavOpen((open) => !open)}
      guide={
        <LabGuide
          tasks={tasks}
          questions={taskQuestions("static-website", "aws")}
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

      {dialog?.kind === "preview" && dialogBucket && (
        <WebsitePreviewDialog
          title="Bucket website endpoint"
          url={websiteEndpoint(dialogBucket)}
          provider="aws"
          response={websiteResponse(dialogBucket)}
          siteTitle={sim.siteTitle}
          tagline={sim.tagline}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "empty" && dialogBucket && (
        <ConfirmDialog
          title={`Empty bucket "${dialogBucket.name}"`}
          description={
            <p>
              Emptying the bucket permanently deletes all {dialogBucket.objects.length}{" "}
              objects in it. You can&apos;t undo this.
            </p>
          }
          phrase="permanently delete"
          confirmLabel="Empty"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            run(emptyBucket(sim, dialogBucket.name), `Emptied bucket "${dialogBucket.name}".`);
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "delete" && dialogBucket && (
        <ConfirmDialog
          title={`Delete bucket "${dialogBucket.name}"`}
          description={
            <p>
              Deleting a bucket can&apos;t be undone. Its name becomes available
              to every other account.
            </p>
          }
          phrase={dialogBucket.name}
          confirmLabel="Delete bucket"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const error = run(
              deleteBucket(sim, dialogBucket.name),
              `Deleted bucket "${dialogBucket.name}".`,
            );
            if (error) {
              setFlash({ kind: "error", message: error });
            }
            setDialog(null);
          }}
        />
      )}
    </ConsoleShell>
  );
}

function BucketListView({
  sim,
  onCreate,
  onOpen,
  onEmpty,
  onDelete,
  onCopied,
}: {
  sim: S3SimState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onEmpty: (name: string) => void;
  onDelete: (name: string) => void;
  onCopied: (arn: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [direction, setDirection] = useState<"asc" | "desc">("asc");

  const selectedBucket = selected ? findBucket(sim, selected) : undefined;
  const rows = sim.buckets
    .filter((bucket) => bucket.name.includes(query.trim().toLowerCase()))
    .sort((a, b) =>
      direction === "asc" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name),
    );

  return (
    <div>
      <PageTitle>Buckets</PageTitle>
      <div role="tablist" aria-label="Bucket types" className="mt-3 flex no-scrollbar overflow-x-auto border-b border-[#d7e2f2]">
        <button
          role="tab"
          aria-selected="true"
          type="button"
          className="-mb-px whitespace-nowrap border-b-2 border-[#2453d4] px-3 pb-2 text-[13px] font-semibold text-[#1d42b0]"
        >
          General purpose buckets
          <span className="ml-2 rounded-full bg-[#eef2f7] px-2 py-0.5 text-[11px] font-medium text-[#4b607a]">
            All Regions
          </span>
        </button>
        <button
          role="tab"
          aria-selected="false"
          aria-disabled="true"
          type="button"
          title="Not part of this lab"
          className="cursor-not-allowed whitespace-nowrap px-3 pb-2 text-[13px] font-medium text-[#a7b2c2]"
        >
          Directory buckets
        </button>
      </div>

      <Card
        className="mt-4"
        title={
          <>
            General purpose buckets
            <span className="font-normal text-[#536780]"> ({sim.buckets.length})</span>
            <InfoTag />
          </>
        }
        description="Buckets are containers for objects stored in Amazon S3."
        actions={
          <>
            <IconButton label="Refresh bucket list" onClick={() => setQuery((value) => value)}>
              <RefreshIcon />
            </IconButton>
            <Button
              disabled={!selectedBucket}
              onClick={async () => {
                if (selectedBucket && (await copyText(bucketArn(selectedBucket.name)))) {
                  onCopied(bucketArn(selectedBucket.name));
                }
              }}
            >
              <CopyIcon width={14} height={14} />
              Copy ARN
            </Button>
            <Button disabled={!selectedBucket} onClick={() => selectedBucket && onEmpty(selectedBucket.name)}>
              Empty
            </Button>
            <Button disabled={!selectedBucket} onClick={() => selectedBucket && onDelete(selectedBucket.name)}>
              Delete
            </Button>
            <Button variant="primary" onClick={onCreate}>
              Create bucket
            </Button>
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-3 px-5 pb-3">
          <div className="relative min-w-[220px] max-w-md flex-1">
            <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#536780]" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Find buckets by name"
              placeholder="Find buckets by name"
              className={`${inputClass} pl-8`}
            />
          </div>
          <div className="ml-auto flex items-center gap-1 text-[13px] text-[#536780]">
            <IconButton label="Previous page" disabled className="border-transparent">
              <ChevronLeftIcon />
            </IconButton>
            <span className="px-1 font-semibold text-[#142d4e]">1</span>
            <IconButton label="Next page" disabled className="border-transparent">
              <ChevronRightIcon />
            </IconButton>
            <IconButton label="Table preferences (not in this lab)" disabled className="border-transparent">
              <GearIcon />
            </IconButton>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-t border-[#d7e2f2] text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                <th scope="col" className="w-10 px-5 py-2">
                  <span className="sr-only">Select</span>
                </th>
                <th scope="col" className="whitespace-nowrap px-3 py-2" aria-sort={direction === "asc" ? "ascending" : "descending"}>
                  <button
                    type="button"
                    onClick={() => setDirection((value) => (value === "asc" ? "desc" : "asc"))}
                    className="inline-flex items-center gap-1 hover:text-[#142d4e]"
                  >
                    Name
                    <SortIcon direction={direction} width={13} height={13} />
                  </button>
                </th>
                <th scope="col" className="whitespace-nowrap border-l border-[#d7e2f2] px-3 py-2">
                  AWS Region
                </th>
                <th scope="col" className="whitespace-nowrap border-l border-[#d7e2f2] px-3 py-2">
                  Creation date
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((bucket) => (
                <tr
                  key={bucket.name}
                  className={`border-b border-[#eef2f7] ${
                    selected === bucket.name ? "bg-[#edf3ff]" : "hover:bg-[#f8fafd]"
                  }`}
                >
                  <td className="whitespace-nowrap px-5 py-2.5">
                    <input
                      type="radio"
                      name="selected-bucket"
                      aria-label={`Select ${bucket.name}`}
                      checked={selected === bucket.name}
                      onChange={() => setSelected(bucket.name)}
                      className="size-4 accent-[#2453d4]"
                    />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onOpen(bucket.name)}
                      className="font-medium text-[#2453d4] hover:underline"
                    >
                      {bucket.name}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">
                    {regionName(bucket.region)} ({bucket.region})
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{formatDate(bucket.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && (
          <div className="px-5 py-10 text-center">
            {sim.buckets.length === 0 ? (
              <>
                <p className="font-semibold">No buckets</p>
                <p className="mt-1 text-[13px] text-[#536780]">
                  You don&apos;t have any buckets yet.
                </p>
                <Button variant="secondary" className="mt-4" onClick={onCreate}>
                  Create bucket
                </Button>
              </>
            ) : (
              <p className="text-[13px] text-[#536780]">No buckets match &quot;{query}&quot;.</p>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

function CreateBucketView({
  sim,
  onCancel,
  onSubmit,
}: {
  sim: S3SimState;
  onCancel: () => void;
  onSubmit: (input: { name: string; region: RegionCode; blockPublicAccess: boolean }) => string | null;
}) {
  const [name, setName] = useState("");
  const [region, setRegion] = useState<RegionCode>("us-east-1");
  const [blockPublicAccess, setBlock] = useState(true);
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ackError, setAckError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!blockPublicAccess && !acknowledged) {
      setAckError("Confirm that you understand this bucket can become public.");
      return;
    }
    setError(onSubmit({ name, region, blockPublicAccess }));
  }

  return (
    <form onSubmit={submit} noValidate>
      <Breadcrumbs items={[{ label: "Amazon S3", onClick: onCancel }, { label: "Buckets", onClick: onCancel }, { label: "Create bucket" }]} />
      <PageTitle>Create bucket</PageTitle>
      <p className="mt-1 text-[13px] text-[#4b607a]">
        Buckets are containers for objects. You choose the name and Region when you create one.
      </p>

      <FormSection title="General configuration">
        <Field id="bucket-region" label="AWS Region">
          <select
            id="bucket-region"
            value={region}
            onChange={(event) => setRegion(event.target.value as RegionCode)}
            className={inputClass}
          >
            {S3_REGIONS.map((option) => (
              <option key={option.code} value={option.code}>
                {option.name} {option.code}
              </option>
            ))}
          </select>
        </Field>
        <Field
          id="bucket-name"
          label="Bucket name"
          description="Names are shared by every account in every Region. Use 3 to 63 lowercase letters, numbers, dots or hyphens."
          error={error}
        >
          <TextInput
            id="bucket-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            placeholder="myawesomebucket"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            aria-describedby={`bucket-name-description${error ? " bucket-name-error" : ""}`}
          />
        </Field>
        {sim.buckets.length > 0 && (
          <p className="text-[12.5px] text-[#536780]">
            You have {sim.buckets.length} bucket{sim.buckets.length === 1 ? "" : "s"} in this sandbox.
          </p>
        )}
      </FormSection>

      <FormSection title="Object Ownership" description="Controls who owns objects written to this bucket.">
        <p className="text-[13px] leading-5 text-[#334a68]">
          <span className="font-semibold">ACLs disabled (recommended).</span> This
          bucket owns every object in it, and access is managed with policies.
        </p>
      </FormSection>

      <FormSection
        title="Block Public Access settings for this bucket"
        description="Public access can be granted through bucket policies. Block Public Access stops that unless you turn it off."
      >
        <label className="flex items-start gap-2.5">
          <input
            type="checkbox"
            checked={blockPublicAccess}
            onChange={(event) => {
              setBlock(event.target.checked);
              setAcknowledged(false);
              setAckError(null);
            }}
            className="mt-0.5 size-4 accent-[#2453d4]"
          />
          <span>
            <span className="block text-[13px] font-semibold">Block all public access</span>
            <span className="block text-[12.5px] leading-5 text-[#536780]">
              Recommended. Turn this off only for a bucket that must be public, such as a website.
            </span>
          </span>
        </label>
        {!blockPublicAccess && (
          <div className="space-y-3">
            <Alert kind="warning" title="Turning off Block Public Access can make this bucket public">
              Only do this when the bucket really needs public access, like a static website.
            </Alert>
            <label className="flex items-start gap-2.5 text-[13px]">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(event) => {
                  setAcknowledged(event.target.checked);
                  setAckError(null);
                }}
                className="mt-0.5 size-4 accent-[#2453d4]"
              />
              I understand that this bucket and its objects might become public.
            </label>
            {ackError && <p className="text-[12.5px] text-[#b52b3a]">{ackError}</p>}
          </div>
        )}
      </FormSection>

      <FormSection title="Default encryption">
        <p className="text-[13px] leading-5 text-[#334a68]">
          New objects are encrypted at rest with Amazon S3 managed keys (SSE-S3).
          You don&apos;t need to change this for the lab.
        </p>
      </FormSection>

      <FormActions onCancel={onCancel} submitLabel="Create bucket" />
    </form>
  );
}

function BucketDetailView({
  bucket,
  tab,
  onTab,
  onBack,
  onUpload,
  onEditWebsite,
  onEditBpa,
  onEditPolicy,
  onDeletePolicy,
  onOpenEndpoint,
  onCopied,
}: {
  bucket: Bucket;
  tab: BucketTab;
  onTab: (tab: BucketTab) => void;
  onBack: () => void;
  onUpload: () => void;
  onEditWebsite: () => void;
  onEditBpa: () => void;
  onEditPolicy: () => void;
  onDeletePolicy: () => void;
  onOpenEndpoint: () => void;
  onCopied: (text: string) => void;
}) {
  const tabs: Array<{ id: BucketTab; label: string }> = [
    { id: "objects", label: "Objects" },
    { id: "properties", label: "Properties" },
    { id: "permissions", label: "Permissions" },
  ];

  return (
    <div>
      <Breadcrumbs items={[{ label: "Amazon S3", onClick: onBack }, { label: "Buckets", onClick: onBack }, { label: bucket.name }]} />
      <PageTitle>{bucket.name}</PageTitle>
      <div role="tablist" aria-label="Bucket settings" className="mt-3 flex no-scrollbar overflow-x-auto border-b border-[#d7e2f2]">
        {tabs.map((item) => (
          <button
            key={item.id}
            role="tab"
            type="button"
            id={`tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`panel-${item.id}`}
            onClick={() => onTab(item.id)}
            className={`-mb-px border-b-2 px-3 pb-2 text-[13px] ${
              tab === item.id
                ? "border-[#2453d4] font-semibold text-[#1d42b0]"
                : "border-transparent font-medium text-[#4b607a] hover:text-[#142d4e]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mt-4 space-y-4">
        {tab === "objects" && <ObjectsTab bucket={bucket} onUpload={onUpload} />}
        {tab === "properties" && (
          <PropertiesTab bucket={bucket} onEditWebsite={onEditWebsite} onOpenEndpoint={onOpenEndpoint} onCopied={onCopied} />
        )}
        {tab === "permissions" && (
          <PermissionsTab bucket={bucket} onEditBpa={onEditBpa} onEditPolicy={onEditPolicy} onDeletePolicy={onDeletePolicy} />
        )}
      </div>
    </div>
  );
}

function ObjectsTab({ bucket, onUpload }: { bucket: Bucket; onUpload: () => void }) {
  return (
    <Card
      title={
        <>
          Objects<span className="font-normal text-[#536780]"> ({bucket.objects.length})</span>
          <InfoTag />
        </>
      }
      description="Objects are the files stored in this bucket."
      actions={
        <Button variant="primary" onClick={onUpload}>
          Upload
        </Button>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] border-t border-[#d7e2f2] text-left text-[13.5px]">
          <thead>
            <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
              <th scope="col" className="px-5 py-2">Name</th>
              <th scope="col" className="whitespace-nowrap border-l border-[#d7e2f2] px-3 py-2">Type</th>
              <th scope="col" className="whitespace-nowrap border-l border-[#d7e2f2] px-3 py-2">Last modified</th>
              <th scope="col" className="whitespace-nowrap border-l border-[#d7e2f2] px-3 py-2">Size</th>
              <th scope="col" className="whitespace-nowrap border-l border-[#d7e2f2] px-3 py-2">Storage class</th>
            </tr>
          </thead>
          <tbody>
            {bucket.objects.map((object) => (
              <tr key={object.key} className="border-b border-[#eef2f7]">
                <td className="whitespace-nowrap px-5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <FileIcon width={14} height={14} className="text-[#536780]" />
                    {object.key}
                  </span>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">html</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{formatDate(object.lastModified)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{formatSize(object.sizeBytes)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">
                  {STORAGE_CLASSES.find((item) => item.value === object.storageClass)?.label}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {bucket.objects.length === 0 && (
        <div className="px-5 py-10 text-center">
          <p className="font-semibold">No objects</p>
          <p className="mt-1 text-[13px] text-[#536780]">You don&apos;t have any objects in this bucket.</p>
          <Button className="mt-4" onClick={onUpload}>
            Upload
          </Button>
        </div>
      )}
    </Card>
  );
}

function PropertiesTab({
  bucket,
  onEditWebsite,
  onOpenEndpoint,
  onCopied,
}: {
  bucket: Bucket;
  onEditWebsite: () => void;
  onOpenEndpoint: () => void;
  onCopied: (text: string) => void;
}) {
  const arn = bucketArn(bucket.name);
  return (
    <>
      <Card title="Bucket overview">
        <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3">
          <KeyValue label="AWS Region">
            {regionName(bucket.region)} {bucket.region}
          </KeyValue>
          <KeyValue label="Amazon Resource Name (ARN)">
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono text-[12.5px]">{arn}</span>
              <button
                type="button"
                aria-label="Copy ARN"
                className="text-[#2453d4]"
                onClick={async () => {
                  if (await copyText(arn)) {
                    onCopied(arn);
                  }
                }}
              >
                <CopyIcon width={14} height={14} />
              </button>
            </span>
          </KeyValue>
          <KeyValue label="Creation date">{formatDate(bucket.createdAt)}</KeyValue>
        </dl>
      </Card>

      <Card
        title={
          <>
            Static website hosting
            <InfoTag />
          </>
        }
        description="Serve the bucket's objects as a website from a dedicated endpoint."
        actions={<Button onClick={onEditWebsite}>Edit</Button>}
      >
        <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3">
          <KeyValue label="Static website hosting">
            <StatusPill tone={bucket.website.enabled ? "on" : "off"}>
              {bucket.website.enabled ? "Enabled" : "Disabled"}
            </StatusPill>
          </KeyValue>
          {bucket.website.enabled && (
            <>
              <KeyValue label="Index document">{bucket.website.indexDocument}</KeyValue>
              <KeyValue label="Bucket website endpoint">
                <button
                  type="button"
                  onClick={onOpenEndpoint}
                  className="inline-flex items-start gap-1 break-all text-left text-[#2453d4] hover:underline"
                >
                  {websiteEndpoint(bucket)}
                  <ExternalIcon width={13} height={13} className="mt-1 shrink-0" />
                </button>
              </KeyValue>
            </>
          )}
        </dl>
      </Card>
    </>
  );
}

function PermissionsTab({
  bucket,
  onEditBpa,
  onEditPolicy,
  onDeletePolicy,
}: {
  bucket: Bucket;
  onEditBpa: () => void;
  onEditPolicy: () => void;
  onDeletePolicy: () => void;
}) {
  const access = isPubliclyReadable(bucket)
    ? { tone: "warn" as const, label: "Public" }
    : bucket.blockPublicAccess
      ? { tone: "on" as const, label: "Bucket and objects not public" }
      : { tone: "warn" as const, label: "Objects can be public" };

  return (
    <>
      <Card title="Permissions overview">
        <dl className="border-t border-[#eef2f7] px-5 py-4">
          <KeyValue label="Access">
            <StatusPill tone={access.tone}>{access.label}</StatusPill>
          </KeyValue>
        </dl>
      </Card>

      <Card
        title={
          <>
            Block public access (bucket settings)
            <InfoTag />
          </>
        }
        description="When this is on, Amazon S3 ignores policies that grant public access to this bucket."
        actions={<Button onClick={onEditBpa}>Edit</Button>}
      >
        <dl className="border-t border-[#eef2f7] px-5 py-4">
          <KeyValue label="Block all public access">
            <StatusPill tone={bucket.blockPublicAccess ? "on" : "warn"}>
              {bucket.blockPublicAccess ? "On" : "Off"}
            </StatusPill>
          </KeyValue>
        </dl>
      </Card>

      <Card
        title={
          <>
            Bucket policy
            <InfoTag />
          </>
        }
        description="A JSON policy that controls who can access the bucket and its objects."
        actions={
          <>
            <Button onClick={onEditPolicy}>Edit</Button>
            <Button disabled={!bucket.policy} onClick={onDeletePolicy}>
              Delete
            </Button>
          </>
        }
      >
        <div className="border-t border-[#eef2f7] px-5 py-4">
          {bucket.policy ? (
            <pre className="max-h-80 overflow-auto rounded-lg bg-[#0b1b32] p-4 font-mono text-[12px] leading-5 text-[#e3eafb]">
              {bucket.policy}
            </pre>
          ) : (
            <p className="text-[13px] text-[#536780]">No policy to display.</p>
          )}
        </div>
      </Card>
    </>
  );
}

function UploadView({
  bucket,
  initialTitle,
  initialTagline,
  onCancel,
  onSubmit,
}: {
  bucket: Bucket;
  initialTitle: string;
  initialTagline: string;
  onCancel: () => void;
  onSubmit: (input: { siteTitle: string; tagline: string; storageClass: StorageClass }) => string | null;
}) {
  const [added, setAdded] = useState(false);
  const [siteTitle, setTitle] = useState(initialTitle);
  const [tagline, setTagline] = useState(initialTagline);
  const [storageClass, setStorageClass] = useState<StorageClass>("STANDARD");
  const [error, setError] = useState<string | null>(null);
  const size = new TextEncoder().encode(renderIndexHtml(siteTitle, tagline)).length;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!added) {
      setError("Add a file to upload.");
      return;
    }
    setError(onSubmit({ siteTitle, tagline, storageClass }));
  }

  return (
    <form onSubmit={submit} noValidate>
      <Breadcrumbs
        items={[
          { label: "Amazon S3", onClick: onCancel },
          { label: bucket.name, onClick: onCancel },
          { label: "Upload" },
        ]}
      />
      <PageTitle>Upload</PageTitle>
      <p className="mt-1 text-[13px] text-[#4b607a]">
        Destination: <span className="font-mono">s3://{bucket.name}</span>
      </p>

      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}

      <Card
        className="mt-4"
        title={
          <>
            Files and folders<span className="font-normal text-[#536780]"> ({added ? 1 : 0})</span>
          </>
        }
        description="The lab gives you one file: your website's home page."
        actions={
          <>
            <Button disabled={!added} onClick={() => setAdded(false)}>
              Remove
            </Button>
            <Button disabled={added} onClick={() => { setAdded(true); setError(null); }}>
              Add files
            </Button>
          </>
        }
      >
        {added ? (
          <table className="w-full border-t border-[#d7e2f2] text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                <th scope="col" className="px-5 py-2">Name</th>
                <th scope="col" className="whitespace-nowrap px-3 py-2">Type</th>
                <th scope="col" className="whitespace-nowrap px-3 py-2">Size</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="px-5 py-2.5 font-medium">{INDEX_KEY}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">text/html</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{formatSize(size)}</td>
              </tr>
            </tbody>
          </table>
        ) : (
          <div className="mx-5 mb-5 rounded-lg border border-dashed border-[#bfd0e7] px-5 py-8 text-center text-[13px] text-[#536780]">
            No files added yet. Choose <span className="font-semibold">Add files</span> to add {INDEX_KEY}.
          </div>
        )}
      </Card>

      {added && (
        <FormSection title={`Edit ${INDEX_KEY}`} description="Lab helper: your page is generated from this text.">
          <Field id="site-title" label="Page title">
            <TextInput id="site-title" value={siteTitle} maxLength={70} onChange={(event) => setTitle(event.target.value)} />
          </Field>
          <Field id="site-tagline" label="Short introduction">
            <textarea
              id="site-tagline"
              value={tagline}
              maxLength={180}
              rows={3}
              onChange={(event) => setTagline(event.target.value)}
              className="block w-full rounded-md border border-[#8e8e97] bg-white px-2.5 py-2 text-[13.5px] outline-none focus:border-[#2453d4] focus:ring-2 focus:ring-[#2453d4]/20"
            />
          </Field>
        </FormSection>
      )}

      <FormSection title="Properties" description="Settings for the objects you upload.">
        <fieldset>
          <legend className="text-[13px] font-semibold">Storage class</legend>
          <p className="mt-0.5 text-[12.5px] text-[#536780]">
            Each class trades storage price against how quickly and cheaply you can read the data.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {STORAGE_CLASSES.map((option) => (
              <label
                key={option.value}
                className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 ${
                  storageClass === option.value ? "border-[#2453d4] bg-[#edf3ff]" : "border-[#d7e2f2] hover:bg-[#f8fafd]"
                }`}
              >
                <input
                  type="radio"
                  name="storage-class"
                  value={option.value}
                  checked={storageClass === option.value}
                  onChange={() => setStorageClass(option.value)}
                  className="mt-0.5 size-4 accent-[#2453d4]"
                />
                <span>
                  <span className="block text-[13px] font-semibold">{option.label}</span>
                  <span className="mt-0.5 block text-[12.5px] leading-5 text-[#536780]">{option.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </FormSection>

      <FormActions onCancel={onCancel} submitLabel="Upload" />
    </form>
  );
}

function EditWebsiteView({
  bucket,
  onCancel,
  onSubmit,
}: {
  bucket: Bucket;
  onCancel: () => void;
  onSubmit: (input: { enabled: boolean; indexDocument: string }) => string | null;
}) {
  const [enabled, setEnabled] = useState(bucket.website.enabled);
  const [indexDocument, setIndexDocument] = useState(bucket.website.indexDocument);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setError(onSubmit({ enabled, indexDocument }));
      }}
    >
      <Breadcrumbs
        items={[
          { label: "Amazon S3", onClick: onCancel },
          { label: bucket.name, onClick: onCancel },
          { label: "Edit static website hosting" },
        ]}
      />
      <PageTitle>Edit static website hosting</PageTitle>
      <FormSection title="Static website hosting" description="Use this bucket to host a website.">
        <fieldset className="space-y-2">
          <legend className="sr-only">Static website hosting</legend>
          {[
            { value: false, label: "Disable" },
            { value: true, label: "Enable" },
          ].map((option) => (
            <label key={option.label} className="flex items-center gap-2.5 text-[13px] font-medium">
              <input
                type="radio"
                name="website-enabled"
                checked={enabled === option.value}
                onChange={() => {
                  setEnabled(option.value);
                  setError(null);
                }}
                className="size-4 accent-[#2453d4]"
              />
              {option.label}
            </label>
          ))}
        </fieldset>
        {enabled && (
          <>
            <KeyValue label="Hosting type">Host a static website</KeyValue>
            <Field
              id="index-document"
              label="Index document"
              description="The page visitors get when they open the endpoint without a file name."
              error={error}
            >
              <TextInput
                id="index-document"
                value={indexDocument}
                placeholder="index.html"
                onChange={(event) => {
                  setIndexDocument(event.target.value);
                  setError(null);
                }}
                aria-invalid={Boolean(error)}
              />
            </Field>
          </>
        )}
      </FormSection>
      <FormActions onCancel={onCancel} submitLabel="Save changes" />
    </form>
  );
}

function EditBlockPublicAccessView({
  bucket,
  onCancel,
  onSubmit,
}: {
  bucket: Bucket;
  onCancel: () => void;
  onSubmit: (enabled: boolean) => string | null;
}) {
  const [enabled, setEnabled] = useState(bucket.blockPublicAccess);
  const [confirmText, setConfirmText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const turningOff = bucket.blockPublicAccess && !enabled;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (turningOff && confirmText !== "confirm") {
          setError("Enter confirm to turn off Block Public Access.");
          return;
        }
        setError(onSubmit(enabled));
      }}
    >
      <Breadcrumbs
        items={[
          { label: "Amazon S3", onClick: onCancel },
          { label: bucket.name, onClick: onCancel },
          { label: "Edit Block Public Access" },
        ]}
      />
      <PageTitle>Edit Block public access (bucket settings)</PageTitle>
      <FormSection title="Block public access (bucket settings)">
        <label className="flex items-start gap-2.5">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => {
              setEnabled(event.target.checked);
              setError(null);
            }}
            className="mt-0.5 size-4 accent-[#2453d4]"
          />
          <span>
            <span className="block text-[13px] font-semibold">Block all public access</span>
            <span className="block text-[12.5px] leading-5 text-[#536780]">
              Stops bucket policies from granting public access to this bucket and its objects.
            </span>
          </span>
        </label>
        {turningOff && (
          <>
            <Alert kind="warning" title="This bucket can become public">
              After you save, a bucket policy can give anyone on the internet access to these objects.
            </Alert>
            <Field id="bpa-confirm" label="To confirm the settings, enter confirm" error={error}>
              <TextInput
                id="bpa-confirm"
                value={confirmText}
                placeholder="confirm"
                autoComplete="off"
                onChange={(event) => {
                  setConfirmText(event.target.value);
                  setError(null);
                }}
                aria-invalid={Boolean(error)}
              />
            </Field>
          </>
        )}
      </FormSection>
      <FormActions onCancel={onCancel} submitLabel="Save changes" />
    </form>
  );
}

function PolicySummary({ text, bucketName }: { text: string; bucketName: string }) {
  const analysis = analyzePolicy(text, bucketName);
  if (!text.trim() || analysis.error) {
    return null;
  }
  return (
    <div className="rounded-lg bg-[#f1f5fc] px-4 py-3 text-[12.5px] leading-5 text-[#334a68]">
      <p className="font-semibold text-[#142d4e]">What this policy does</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        <li>{analysis.grantsPublicRead ? "Lets anyone read objects in the bucket." : "Doesn't give the public read access."}</li>
        <li>
          {analysis.grantsPublicWrite
            ? "Lets anyone change or delete objects. That's more access than a website needs."
            : "Doesn't let the public change or delete anything."}
        </li>
      </ul>
    </div>
  );
}

function EditPolicyView({
  bucket,
  onCancel,
  onSubmit,
}: {
  bucket: Bucket;
  onCancel: () => void;
  onSubmit: (text: string) => string | null;
}) {
  const [text, setText] = useState(bucket.policy ?? "");
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setError(onSubmit(text));
      }}
    >
      <Breadcrumbs
        items={[
          { label: "Amazon S3", onClick: onCancel },
          { label: bucket.name, onClick: onCancel },
          { label: "Edit bucket policy" },
        ]}
      />
      <PageTitle>Edit bucket policy</PageTitle>
      {error && (
        <div className="mt-4">
          <Alert kind="error" title="Policy not saved">
            {error}
          </Alert>
        </div>
      )}
      <FormSection
        title="Bucket policy"
        description={
          <>
            Bucket ARN: <span className="font-mono">{bucketArn(bucket.name)}</span>
          </>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="policy-editor" className="text-[13px] font-semibold">
            Policy
          </label>
          <Button
            variant="link"
            onClick={() => {
              setText(policyTemplate(bucket.name));
              setError(null);
            }}
          >
            Insert public-read example (lab helper)
          </Button>
        </div>
        <textarea
          id="policy-editor"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          rows={16}
          spellCheck={false}
          className="block w-full rounded-lg border border-[#8e8e97] bg-[#0b1b32] px-3 py-3 font-mono text-[12.5px] leading-5 text-[#e3eafb] outline-none focus:border-[#2453d4] focus:ring-2 focus:ring-[#2453d4]/30"
          placeholder='{ "Version": "2012-10-17", "Statement": [ ... ] }'
        />
        <PolicySummary text={text} bucketName={bucket.name} />
      </FormSection>
      <FormActions onCancel={onCancel} submitLabel="Save changes" />
    </form>
  );
}

