"use client";

import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TextFilter from "@cloudscape-design/components/text-filter";
import Textarea from "@cloudscape-design/components/textarea";
import Tiles from "@cloudscape-design/components/tiles";
import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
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
import { AwsConsoleFrame } from "./aws/aws-frame";
import { ConfirmModal, copyText, Crumbs, Details, NOT_IN_LAB, Status, WebsitePreviewModal } from "./aws/aws-ui";
import { useConsole, useLabState, type Flash } from "./kit";

type BucketTab = "objects" | "properties" | "permissions";

type View =
  | { name: "list" }
  | { name: "create" }
  | { name: "bucket"; bucket: string; tab: BucketTab }
  | { name: "upload"; bucket: string }
  | { name: "edit-website"; bucket: string }
  | { name: "edit-bpa"; bucket: string }
  | { name: "edit-policy"; bucket: string };

type Dialog = { kind: "empty"; bucket: string } | { kind: "delete"; bucket: string } | { kind: "preview"; bucket: string } | null;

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

const info = <Link variant="info">Info</Link>;

/** The Save / Cancel row under every edit page. */
function FormButtons({ onCancel, submitLabel }: { onCancel: () => void; submitLabel: string }) {
  return (
    <SpaceBetween direction="horizontal" size="xs">
      <Button formAction="none" variant="link" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant="primary">{submitLabel}</Button>
    </SpaceBetween>
  );
}

export function S3Console() {
  const [sim, setSim] = useLabState<S3SimState>(createInitialSimState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "list" }, { entries: { s3: { name: "list" } } });
  const { view, setView, go, setFlash } = state;
  const tasks = useMemo(() => labTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  const run = useCallback(
    (result: SimResult, success?: string, next?: View): string | null => {
      if (!result.ok) {
        return result.error;
      }
      setSim(result.state);
      const message: Flash = success ? { kind: "success", message: success } : null;
      if (next) {
        go(next, message);
      } else {
        setFlash(message);
      }
      return null;
    },
    [go, setFlash, setSim],
  );

  const now = () => new Date().toISOString();
  const currentBucket = "bucket" in view ? findBucket(sim, view.bucket) : undefined;
  const regionLabel = currentBucket ? regionName(currentBucket.region) : "Global";

  const navGroups = [
    {
      label: "Buckets",
      items: [
        { label: "General purpose buckets", active: true, onSelect: () => go({ name: "list" }) },
        { label: "Directory buckets" },
        { label: "Table buckets" },
      ],
    },
    { label: "Access management", items: [{ label: "Access Points" }, { label: "IAM Access Analyzer" }] },
    { label: "Storage insights", items: [{ label: "Storage Lens" }, { label: "Batch Operations" }] },
  ];

  const toBucket = (name: string, tab: BucketTab) => go({ name: "bucket", bucket: name, tab });

  let content: ReactNode;
  if (view.name === "list") {
    content = (
      <BucketListView
        sim={sim}
        onCreate={() => go({ name: "create" })}
        onOpen={(name) => toBucket(name, "objects")}
        onEmpty={(name) => setDialog({ kind: "empty", bucket: name })}
        onDelete={(name) => setDialog({ kind: "delete", bucket: name })}
        onCopied={(arn) => setFlash({ kind: "success", message: `Copied ${arn} to the clipboard.` })}
      />
    );
  } else if (view.name === "create") {
    content = (
      <CreateBucketView
        sim={sim}
        onCancel={() => go({ name: "list" })}
        onSubmit={(input) => run(createBucket(sim, input, now()), `Created bucket "${input.name.trim()}".`, { name: "list" })}
      />
    );
  } else if (!currentBucket) {
    content = (
      <Alert type="error" header="Bucket not found" action={<Button onClick={() => go({ name: "list" })}>Go to buckets</Button>}>
        The bucket no longer exists.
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
        onDeletePolicy={() => run(deleteBucketPolicy(sim, currentBucket.name), "Deleted the bucket policy.")}
        onOpenEndpoint={() => {
          setSim((current) => recordVisit(current, currentBucket.name));
          setDialog({ kind: "preview", bucket: currentBucket.name });
        }}
      />
    );
  } else if (view.name === "upload") {
    content = (
      <UploadView
        bucket={currentBucket}
        initialTitle={sim.siteTitle}
        initialTagline={sim.tagline}
        onBack={() => go({ name: "list" })}
        onCancel={() => toBucket(currentBucket.name, "objects")}
        onSubmit={(input) =>
          run(uploadIndexPage(sim, currentBucket.name, input, now()), `Uploaded ${INDEX_KEY} to s3://${currentBucket.name}.`, {
            name: "bucket",
            bucket: currentBucket.name,
            tab: "objects",
          })
        }
      />
    );
  } else if (view.name === "edit-website") {
    content = (
      <EditWebsiteView
        bucket={currentBucket}
        onBack={() => go({ name: "list" })}
        onCancel={() => toBucket(currentBucket.name, "properties")}
        onSubmit={(input) =>
          run(setWebsiteHosting(sim, currentBucket.name, input), "Saved static website hosting settings.", {
            name: "bucket",
            bucket: currentBucket.name,
            tab: "properties",
          })
        }
      />
    );
  } else if (view.name === "edit-bpa") {
    content = (
      <EditBlockPublicAccessView
        bucket={currentBucket}
        onBack={() => go({ name: "list" })}
        onCancel={() => toBucket(currentBucket.name, "permissions")}
        onSubmit={(enabled) =>
          run(setBlockPublicAccess(sim, currentBucket.name, enabled), "Saved Block Public Access settings for this bucket.", {
            name: "bucket",
            bucket: currentBucket.name,
            tab: "permissions",
          })
        }
      />
    );
  } else {
    content = (
      <EditPolicyView
        bucket={currentBucket}
        onBack={() => go({ name: "list" })}
        onCancel={() => toBucket(currentBucket.name, "permissions")}
        onSubmit={(text) =>
          run(putBucketPolicy(sim, currentBucket.name, text), "Saved the bucket policy.", {
            name: "bucket",
            bucket: currentBucket.name,
            tab: "permissions",
          })
        }
      />
    );
  }

  const dialogBucket = dialog ? findBucket(sim, dialog.bucket) : undefined;

  return (
    <AwsConsoleFrame
      labId="static-website"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel="Amazon S3"
      navTitle="Amazon S3"
      regionLabel={regionLabel}
      navGroups={navGroups}
      buildProject={(documentation, completedAt) => buildProjectFromSim(sim, completedAt, documentation)}
    >
      {content}

      {dialog?.kind === "preview" && dialogBucket && (
        <WebsitePreviewModal
          title="Bucket website endpoint"
          url={websiteEndpoint(dialogBucket)}
          response={websiteResponse(dialogBucket)}
          siteTitle={sim.siteTitle}
          tagline={sim.tagline}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "empty" && dialogBucket && (
        <ConfirmModal
          title={`Empty bucket "${dialogBucket.name}"`}
          description={`Emptying the bucket permanently deletes all ${dialogBucket.objects.length} objects in it. You can't undo this.`}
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
        <ConfirmModal
          title={`Delete bucket "${dialogBucket.name}"`}
          description="Deleting a bucket can't be undone. Its name becomes available to every other account."
          phrase={dialogBucket.name}
          confirmLabel="Delete bucket"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const error = run(deleteBucket(sim, dialogBucket.name), `Deleted bucket "${dialogBucket.name}".`);
            if (error) {
              setFlash({ kind: "error", message: error });
            }
            setDialog(null);
          }}
        />
      )}
    </AwsConsoleFrame>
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
  const [selected, setSelected] = useState<Bucket[]>([]);
  const [descending, setDescending] = useState(false);
  const selectedBucket = selected[0] ? findBucket(sim, selected[0].name) : undefined;
  const rows = sim.buckets
    .filter((bucket) => bucket.name.includes(query.trim().toLowerCase()))
    .sort((a, b) => (descending ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)));

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon S3" }, { label: "Buckets" }]} />}
      header={<Header variant="h1">Buckets</Header>}
    >
      <Tabs
        ariaLabel="Bucket types"
        activeTabId="general"
        tabs={[
          {
            id: "general",
            label: "General purpose buckets",
            content: (
              <Table
                variant="container"
                items={rows}
                trackBy="name"
                selectionType="single"
                selectedItems={selectedBucket ? [selectedBucket] : []}
                onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
                sortingColumn={{ sortingField: "name" }}
                sortingDescending={descending}
                onSortingChange={({ detail }) => setDescending(detail.isDescending ?? false)}
                ariaLabels={{
                  selectionGroupLabel: "Bucket selection",
                  itemSelectionLabel: (_, bucket) => `Select ${bucket.name}`,
                  tableLabel: "General purpose buckets",
                }}
                header={
                  <Header
                    variant="h2"
                    counter={`(${sim.buckets.length})`}
                    info={info}
                    description="Buckets are containers for objects stored in Amazon S3."
                    actions={
                      <SpaceBetween direction="horizontal" size="xs">
                        <Button iconName="refresh" ariaLabel="Refresh bucket list" onClick={() => setQuery((value) => value)} />
                        <Button
                          iconName="copy"
                          disabled={!selectedBucket}
                          onClick={async () => {
                            if (selectedBucket && (await copyText(bucketArn(selectedBucket.name)))) {
                              onCopied(bucketArn(selectedBucket.name));
                            }
                          }}
                        >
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
                      </SpaceBetween>
                    }
                  >
                    General purpose buckets
                  </Header>
                }
                filter={
                  <TextFilter
                    filteringText={query}
                    onChange={({ detail }) => setQuery(detail.filteringText)}
                    filteringPlaceholder="Find buckets by name"
                    filteringAriaLabel="Find buckets by name"
                    countText={query ? `${rows.length} match${rows.length === 1 ? "" : "es"}` : undefined}
                  />
                }
                pagination={<Pagination currentPageIndex={1} pagesCount={1} ariaLabels={{ nextPageLabel: "Next page", previousPageLabel: "Previous page", pageLabel: (page) => `Page ${page}` }} />}
                columnDefinitions={[
                  {
                    id: "name",
                    header: "Name",
                    sortingField: "name",
                    isRowHeader: true,
                    cell: (bucket) => (
                      <Button variant="inline-link" onClick={() => onOpen(bucket.name)}>
                        {bucket.name}
                      </Button>
                    ),
                  },
                  { id: "region", header: "AWS Region", cell: (bucket) => `${regionName(bucket.region)} (${bucket.region})` },
                  { id: "created", header: "Creation date", cell: (bucket) => formatDate(bucket.createdAt) },
                ]}
                empty={
                  sim.buckets.length === 0 ? (
                    <Box textAlign="center" color="inherit">
                      <SpaceBetween size="m">
                        <div>
                          <Box variant="strong" color="inherit">
                            No buckets
                          </Box>
                          <Box variant="p" color="inherit">
                            You don&apos;t have any buckets yet.
                          </Box>
                        </div>
                        <Button onClick={onCreate}>Create bucket</Button>
                      </SpaceBetween>
                    </Box>
                  ) : (
                    <Box textAlign="center" color="inherit">
                      No buckets match &quot;{query}&quot;.
                    </Box>
                  )
                }
              />
            ),
          },
          { id: "directory", label: "Directory buckets", disabled: true, disabledReason: NOT_IN_LAB },
        ]}
      />
    </ContentLayout>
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
  const regionOptions = S3_REGIONS.map((option) => ({ value: option.code, label: option.name, description: option.code }));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!blockPublicAccess && !acknowledged) {
      setAckError("Confirm that you understand this bucket can become public.");
      return;
    }
    setError(onSubmit({ name, region, blockPublicAccess }));
  }

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon S3", onClick: onCancel }, { label: "Buckets", onClick: onCancel }, { label: "Create bucket" }]} />}
      header={
        <Header variant="h1" info={info} description="Buckets are containers for objects. You choose the name and Region when you create one.">
          Create bucket
        </Header>
      }
    >
      <form onSubmit={submit} noValidate>
        <Form actions={<FormButtons onCancel={onCancel} submitLabel="Create bucket" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">General configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="AWS Region">
                  <Select
                    selectedOption={regionOptions.find((option) => option.value === region) ?? null}
                    onChange={({ detail }) => setRegion(detail.selectedOption.value as RegionCode)}
                    options={regionOptions}
                    ariaLabel="AWS Region"
                  />
                </FormField>
                <FormField
                  label="Bucket name"
                  info={info}
                  description="Names are shared by every account in every Region. Use 3 to 63 lowercase letters, numbers, dots or hyphens."
                  constraintText={
                    sim.buckets.length > 0
                      ? `You have ${sim.buckets.length} bucket${sim.buckets.length === 1 ? "" : "s"} in this sandbox.`
                      : undefined
                  }
                  errorText={error}
                >
                  <Input
                    value={name}
                    onChange={({ detail }) => {
                      setName(detail.value);
                      setError(null);
                    }}
                    placeholder="myawesomebucket"
                    autoComplete={false}
                    spellcheck={false}
                    invalid={Boolean(error)}
                  />
                </FormField>
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2" description="Controls who owns objects written to this bucket.">Object Ownership</Header>}>
              <Box variant="p">
                <Box variant="strong">ACLs disabled (recommended).</Box> This bucket owns every object in it, and access is managed with policies.
              </Box>
            </Container>

            <Container
              header={
                <Header
                  variant="h2"
                  description="Public access can be granted through bucket policies. Block Public Access stops that unless you turn it off."
                >
                  Block Public Access settings for this bucket
                </Header>
              }
            >
              <SpaceBetween size="m">
                <Checkbox
                  checked={blockPublicAccess}
                  onChange={({ detail }) => {
                    setBlock(detail.checked);
                    setAcknowledged(false);
                    setAckError(null);
                  }}
                  description="Recommended. Turn this off only for a bucket that must be public, such as a website."
                >
                  Block all public access
                </Checkbox>
                {!blockPublicAccess && (
                  <Alert type="warning" header="Turning off Block Public Access can make this bucket public">
                    <SpaceBetween size="s">
                      <Box variant="span">Only do this when the bucket really needs public access, like a static website.</Box>
                      <FormField errorText={ackError}>
                        <Checkbox
                          checked={acknowledged}
                          onChange={({ detail }) => {
                            setAcknowledged(detail.checked);
                            setAckError(null);
                          }}
                        >
                          I understand that this bucket and its objects might become public.
                        </Checkbox>
                      </FormField>
                    </SpaceBetween>
                  </Alert>
                )}
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2">Default encryption</Header>}>
              <Box variant="p">
                New objects are encrypted at rest with Amazon S3 managed keys (SSE-S3). You don&apos;t need to change this for the lab.
              </Box>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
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
}) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon S3", onClick: onBack }, { label: "Buckets", onClick: onBack }, { label: bucket.name }]} />}
      header={
        <Header variant="h1" info={info}>
          {bucket.name}
        </Header>
      }
    >
      <Tabs
        ariaLabel="Bucket settings"
        activeTabId={tab}
        onChange={({ detail }) => onTab(detail.activeTabId as BucketTab)}
        tabs={[
          { id: "objects", label: "Objects", content: <ObjectsTab bucket={bucket} onUpload={onUpload} /> },
          { id: "properties", label: "Properties", content: <PropertiesTab bucket={bucket} onEditWebsite={onEditWebsite} onOpenEndpoint={onOpenEndpoint} /> },
          {
            id: "permissions",
            label: "Permissions",
            content: <PermissionsTab bucket={bucket} onEditBpa={onEditBpa} onEditPolicy={onEditPolicy} onDeletePolicy={onDeletePolicy} />,
          },
          { id: "metrics", label: "Metrics", disabled: true, disabledReason: NOT_IN_LAB },
          { id: "management", label: "Management", disabled: true, disabledReason: NOT_IN_LAB },
        ]}
      />
    </ContentLayout>
  );
}

function ObjectsTab({ bucket, onUpload }: { bucket: Bucket; onUpload: () => void }) {
  return (
    <Table
      variant="container"
      items={bucket.objects}
      trackBy="key"
      ariaLabels={{ tableLabel: "Objects" }}
      header={
        <Header
          variant="h2"
          counter={`(${bucket.objects.length})`}
          info={info}
          description="Objects are the files stored in this bucket."
          actions={
            <Button variant="primary" iconName="upload" onClick={onUpload}>
              Upload
            </Button>
          }
        >
          Objects
        </Header>
      }
      columnDefinitions={[
        { id: "name", header: "Name", isRowHeader: true, cell: (object) => object.key },
        { id: "type", header: "Type", cell: () => "html" },
        { id: "modified", header: "Last modified", cell: (object) => formatDate(object.lastModified) },
        { id: "size", header: "Size", cell: (object) => formatSize(object.sizeBytes) },
        { id: "class", header: "Storage class", cell: (object) => STORAGE_CLASSES.find((item) => item.value === object.storageClass)?.label },
      ]}
      empty={
        <Box textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <div>
              <Box variant="strong" color="inherit">
                No objects
              </Box>
              <Box variant="p" color="inherit">
                You don&apos;t have any objects in this bucket.
              </Box>
            </div>
            <Button onClick={onUpload}>Upload</Button>
          </SpaceBetween>
        </Box>
      }
    />
  );
}

function PropertiesTab({ bucket, onEditWebsite, onOpenEndpoint }: { bucket: Bucket; onEditWebsite: () => void; onOpenEndpoint: () => void }) {
  const arn = bucketArn(bucket.name);
  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Bucket overview</Header>}>
        <Details
          items={[
            { label: "AWS Region", value: `${regionName(bucket.region)} ${bucket.region}` },
            {
              label: "Amazon Resource Name (ARN)",
              value: (
                <CopyToClipboard
                  variant="inline"
                  textToCopy={arn}
                  copyButtonAriaLabel="Copy ARN"
                  copySuccessText="ARN copied"
                  copyErrorText="ARN couldn't be copied"
                />
              ),
            },
            { label: "Creation date", value: formatDate(bucket.createdAt) },
          ]}
        />
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            info={info}
            description="Serve the bucket's objects as a website from a dedicated endpoint."
            actions={<Button onClick={onEditWebsite}>Edit</Button>}
          >
            Static website hosting
          </Header>
        }
      >
        <Details
          items={[
            {
              label: "Static website hosting",
              value: <Status tone={bucket.website.enabled ? "ok" : "stopped"}>{bucket.website.enabled ? "Enabled" : "Disabled"}</Status>,
            },
            ...(bucket.website.enabled
              ? [
                  { label: "Index document", value: bucket.website.indexDocument },
                  {
                    label: "Bucket website endpoint",
                    value: (
                      <Button variant="inline-link" iconName="external" iconAlign="right" onClick={onOpenEndpoint}>
                        {websiteEndpoint(bucket)}
                      </Button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Container>
    </SpaceBetween>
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
    ? { tone: "error" as const, label: "Public" }
    : bucket.blockPublicAccess
      ? { tone: "ok" as const, label: "Bucket and objects not public" }
      : { tone: "pending" as const, label: "Objects can be public" };

  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Permissions overview</Header>}>
        <Details columns={1} items={[{ label: "Access", value: <Status tone={access.tone}>{access.label}</Status> }]} />
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            info={info}
            description="When this is on, Amazon S3 ignores policies that grant public access to this bucket."
            actions={<Button onClick={onEditBpa}>Edit</Button>}
          >
            Block public access (bucket settings)
          </Header>
        }
      >
        <Details
          columns={1}
          items={[
            {
              label: "Block all public access",
              value: <Status tone={bucket.blockPublicAccess ? "ok" : "error"}>{bucket.blockPublicAccess ? "On" : "Off"}</Status>,
            },
          ]}
        />
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            info={info}
            description="A JSON policy that controls who can access the bucket and its objects."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={onEditPolicy}>Edit</Button>
                <Button disabled={!bucket.policy} onClick={onDeletePolicy}>
                  Delete
                </Button>
              </SpaceBetween>
            }
          >
            Bucket policy
          </Header>
        }
      >
        {bucket.policy ? (
          <Box variant="code">
            <pre style={{ margin: 0, maxHeight: 320, overflow: "auto", whiteSpace: "pre-wrap" }}>{bucket.policy}</pre>
          </Box>
        ) : (
          <Box color="text-body-secondary">No policy to display.</Box>
        )}
      </Container>
    </SpaceBetween>
  );
}

function UploadView({
  bucket,
  initialTitle,
  initialTagline,
  onBack,
  onCancel,
  onSubmit,
}: {
  bucket: Bucket;
  initialTitle: string;
  initialTagline: string;
  onBack: () => void;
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
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon S3", onClick: onBack }, { label: bucket.name, onClick: onCancel }, { label: "Upload" }]} />}
      header={
        <Header variant="h1" info={info} description={`Destination: s3://${bucket.name}`}>
          Upload
        </Header>
      }
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Upload" />}>
          <SpaceBetween size="l">
            <Table
              variant="container"
              items={added ? [{ name: INDEX_KEY, type: "text/html", size: formatSize(size) }] : []}
              trackBy="name"
              ariaLabels={{ tableLabel: "Files and folders" }}
              header={
                <Header
                  variant="h2"
                  counter={`(${added ? 1 : 0})`}
                  description="The lab gives you one file: your website's home page."
                  actions={
                    <SpaceBetween direction="horizontal" size="xs">
                      <Button formAction="none" disabled={!added} onClick={() => setAdded(false)}>
                        Remove
                      </Button>
                      <Button
                        formAction="none"
                        iconName="upload"
                        disabled={added}
                        onClick={() => {
                          setAdded(true);
                          setError(null);
                        }}
                      >
                        Add files
                      </Button>
                    </SpaceBetween>
                  }
                >
                  Files and folders
                </Header>
              }
              columnDefinitions={[
                { id: "name", header: "Name", isRowHeader: true, cell: (file) => file.name },
                { id: "type", header: "Type", cell: (file) => file.type },
                { id: "size", header: "Size", cell: (file) => file.size },
              ]}
              empty={
                <Box textAlign="center" color="inherit">
                  No files added yet. Choose <Box variant="strong">Add files</Box> to add {INDEX_KEY}.
                </Box>
              }
            />

            {added && (
              <Container header={<Header variant="h2" description="Lab helper: your page is generated from this text.">Edit {INDEX_KEY}</Header>}>
                <SpaceBetween size="l">
                  <FormField label="Page title">
                    <Input value={siteTitle} onChange={({ detail }) => setTitle(detail.value.slice(0, 70))} />
                  </FormField>
                  <FormField label="Short introduction">
                    <Textarea value={tagline} rows={3} onChange={({ detail }) => setTagline(detail.value.slice(0, 180))} />
                  </FormField>
                </SpaceBetween>
              </Container>
            )}

            <Container header={<Header variant="h2" description="Settings for the objects you upload.">Properties</Header>}>
              <FormField
                label="Storage class"
                description="Each class trades storage price against how quickly and cheaply you can read the data."
                stretch
              >
                <Tiles
                  value={storageClass}
                  onChange={({ detail }) => setStorageClass(detail.value as StorageClass)}
                  columns={2}
                  ariaLabel="Storage class"
                  items={STORAGE_CLASSES.map((option) => ({ value: option.value, label: option.label, description: option.description }))}
                />
              </FormField>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function EditWebsiteView({
  bucket,
  onBack,
  onCancel,
  onSubmit,
}: {
  bucket: Bucket;
  onBack: () => void;
  onCancel: () => void;
  onSubmit: (input: { enabled: boolean; indexDocument: string }) => string | null;
}) {
  const [enabled, setEnabled] = useState(bucket.website.enabled);
  const [indexDocument, setIndexDocument] = useState(bucket.website.indexDocument);
  const [error, setError] = useState<string | null>(null);

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs items={[{ label: "Amazon S3", onClick: onBack }, { label: bucket.name, onClick: onCancel }, { label: "Edit static website hosting" }]} />
      }
      header={
        <Header variant="h1" info={info}>
          Edit static website hosting
        </Header>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setError(onSubmit({ enabled, indexDocument }));
        }}
      >
        <Form actions={<FormButtons onCancel={onCancel} submitLabel="Save changes" />}>
          <Container header={<Header variant="h2" description="Use this bucket to host a website.">Static website hosting</Header>}>
            <SpaceBetween size="l">
              <RadioGroup
                ariaLabel="Static website hosting"
                value={enabled ? "enable" : "disable"}
                onChange={({ detail }) => {
                  setEnabled(detail.value === "enable");
                  setError(null);
                }}
                items={[
                  { value: "disable", label: "Disable" },
                  { value: "enable", label: "Enable" },
                ]}
              />
              {enabled && (
                <>
                  <Details columns={1} items={[{ label: "Hosting type", value: "Host a static website" }]} />
                  <FormField
                    label="Index document"
                    description="The page visitors get when they open the endpoint without a file name."
                    errorText={error}
                  >
                    <Input
                      value={indexDocument}
                      placeholder="index.html"
                      invalid={Boolean(error)}
                      onChange={({ detail }) => {
                        setIndexDocument(detail.value);
                        setError(null);
                      }}
                    />
                  </FormField>
                </>
              )}
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function EditBlockPublicAccessView({
  bucket,
  onBack,
  onCancel,
  onSubmit,
}: {
  bucket: Bucket;
  onBack: () => void;
  onCancel: () => void;
  onSubmit: (enabled: boolean) => string | null;
}) {
  const [enabled, setEnabled] = useState(bucket.blockPublicAccess);
  const [confirmText, setConfirmText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const turningOff = bucket.blockPublicAccess && !enabled;

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon S3", onClick: onBack }, { label: bucket.name, onClick: onCancel }, { label: "Edit Block Public Access" }]} />}
      header={
        <Header variant="h1" info={info}>
          Edit Block public access (bucket settings)
        </Header>
      }
    >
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
        <Form actions={<FormButtons onCancel={onCancel} submitLabel="Save changes" />}>
          <Container header={<Header variant="h2">Block public access (bucket settings)</Header>}>
            <SpaceBetween size="l">
              <Checkbox
                checked={enabled}
                onChange={({ detail }) => {
                  setEnabled(detail.checked);
                  setError(null);
                }}
                description="Stops bucket policies from granting public access to this bucket and its objects."
              >
                Block all public access
              </Checkbox>
              {turningOff && (
                <>
                  <Alert type="warning" header="This bucket can become public">
                    After you save, a bucket policy can give anyone on the internet access to these objects.
                  </Alert>
                  <FormField label="To confirm the settings, enter confirm" errorText={error}>
                    <Input
                      value={confirmText}
                      placeholder="confirm"
                      autoComplete={false}
                      invalid={Boolean(error)}
                      onChange={({ detail }) => {
                        setConfirmText(detail.value);
                        setError(null);
                      }}
                    />
                  </FormField>
                </>
              )}
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function PolicySummary({ text, bucketName }: { text: string; bucketName: string }) {
  const analysis = analyzePolicy(text, bucketName);
  if (!text.trim() || analysis.error) {
    return null;
  }
  return (
    <Alert type="info" header="What this policy does">
      <ul style={{ margin: 0, paddingLeft: 20 }}>
        <li>{analysis.grantsPublicRead ? "Lets anyone read objects in the bucket." : "Doesn't give the public read access."}</li>
        <li>
          {analysis.grantsPublicWrite
            ? "Lets anyone change or delete objects. That's more access than a website needs."
            : "Doesn't let the public change or delete anything."}
        </li>
      </ul>
    </Alert>
  );
}

function EditPolicyView({
  bucket,
  onBack,
  onCancel,
  onSubmit,
}: {
  bucket: Bucket;
  onBack: () => void;
  onCancel: () => void;
  onSubmit: (text: string) => string | null;
}) {
  const [text, setText] = useState(bucket.policy ?? "");
  const [error, setError] = useState<string | null>(null);

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon S3", onClick: onBack }, { label: bucket.name, onClick: onCancel }, { label: "Edit bucket policy" }]} />}
      header={
        <Header variant="h1" info={info}>
          Edit bucket policy
        </Header>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setError(onSubmit(text));
        }}
      >
        <Form
          errorText={error && <span role="alert">Policy not saved. {error}</span>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Save changes" />}
        >
          <Container
            header={
              <Header
                variant="h2"
                description={`Bucket ARN: ${bucketArn(bucket.name)}`}
                actions={
                  <Button
                    formAction="none"
                    onClick={() => {
                      setText(policyTemplate(bucket.name));
                      setError(null);
                    }}
                  >
                    Insert public-read example (lab helper)
                  </Button>
                }
              >
                Bucket policy
              </Header>
            }
          >
            <SpaceBetween size="m">
              <FormField label="Policy" stretch>
                <Textarea
                  value={text}
                  rows={16}
                  spellcheck={false}
                  placeholder='{ "Version": "2012-10-17", "Statement": [ ... ] }'
                  onChange={({ detail }) => {
                    setText(detail.value);
                    setError(null);
                  }}
                />
              </FormField>
              <PolicySummary text={text} bucketName={bucket.name} />
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}
