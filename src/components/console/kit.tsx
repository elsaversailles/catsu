"use client";

/**
 * Shared building blocks for the Lab 2 to 6 consoles. They copy the layout and
 * workflow of the real AWS console and Azure portal (step wizards, tabbed
 * create blades, command bars, tables, metric charts) in the Tutorials Dojo
 * theme, with neutral icons.
 */

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import { getLab } from "@/lib/labs/catalog";
import { buildLabProject, type LabTask, type ProjectDocumentation } from "@/lib/labs/project";
import type { CompletedProject, LabId, ProjectResource, Provider } from "@/lib/labs/types";
import { taskQuestions } from "@/lib/labs/write-up";
import { useAccount } from "@/lib/account/account-provider";
import { imageStore } from "@/lib/image-store";
import { isRestorable, UPDATED_NOTICE } from "@/lib/progress/lab-snapshot";
import { usePortfolio } from "@/lib/portfolio-store";
import { useCloud, type LabProgress } from "./cloud-context";
import { ConsoleShell, type NavGroup } from "./console-shell";
import { findService, servicesFor } from "@/lib/cloud/services";
import { GridIcon, RefreshIcon, SearchIcon, StorageGlyph } from "./icons";
import { useLabTour } from "./lab-tour";
import { LabGuide } from "./lab-guide";
import { Breadcrumbs, CompletionView } from "./page-parts";
import { Alert, Button, Card, inputClass, KeyValue, StatusPill } from "./ui";
import { useWriteUp } from "./use-write-up";

export type Flash = { kind: "success" | "error" | "info" | "warning"; message: ReactNode } | null;

/* ------------------------------------------------------------------------ */
/* Console state and frame                                                   */
/* ------------------------------------------------------------------------ */

export interface ConsoleOptions<View> {
  /** In the unified console: the page each service id opens, like `{ s3: { name: "list" } }`. */
  entries?: Record<string, View>;
  /** In the unified console: views that mean "the portal home", which go to Console Home instead. */
  isHome?: (view: View) => boolean;
}

/** View, flash message and mobile navigation state for one console. */
export function useConsole<View>(initialView: View, options: ConsoleOptions<View> = {}) {
  const cloud = useCloud();
  const [view, setView] = useState<View>(initialView);
  const [flash, setFlash] = useState<Flash>(null);
  const [navOpen, setNavOpen] = useState(false);
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const show = useCallback((next: View, message?: Flash) => {
    setView(next);
    setNavOpen(false);
    setFlash(message ?? null);
    window.scrollTo?.({ top: 0 });
  }, []);

  const goHome = cloud?.goHome;
  const go = useCallback(
    (next: View, message?: Flash) => {
      if (goHome && optionsRef.current.isHome?.(next)) {
        setNavOpen(false);
        goHome();
        return;
      }
      show(next, message);
    },
    [goHome, show],
  );

  const registerEntry = cloud?.registerEntry;
  useEffect(() => {
    if (!registerEntry) {
      return;
    }
    return registerEntry((serviceId) => {
      const target = optionsRef.current.entries?.[serviceId];
      if (target) {
        show(target);
      }
    });
  }, [registerEntry, show]);

  return { view, setView, go, flash, setFlash, navOpen, setNavOpen };
}

export type ConsoleState<View> = ReturnType<typeof useConsole<View>>;



/**
 * A console's sim state. Without saved progress (no unified console around
 * it) this is `useState(createInitial)`. Inside a lab that saves progress it
 * starts from the saved sim when that still fits the lab, and reports changes.
 */
export function useLabState<S>(createInitial: () => S) {
  const cloud = useCloud();
  const progress = cloud?.progress;
  const [sim, setSim] = useState<S>(() => {
    const fresh = createInitial();
    const saved = progress?.restored();
    if (!cloud || !progress || !saved) {
      return fresh;
    }
    if (isRestorable(saved, cloud.labId, cloud.provider, fresh)) {
      return saved.sim as S;
    }
    progress.discard(UPDATED_NOTICE);
    return fresh;
  });
  const startSim = useRef(sim);
  const report = progress?.report;
  useEffect(() => {
    if (report && sim !== startSim.current) {
      report({ sim });
    }
  }, [report, sim]);
  return [sim, setSim] as const;
}

export const nowIso = () => new Date().toISOString();

/**
 * The console chrome, lab guide, write-up and "Finish lab" flow every lab
 * shares. `resources` lists what the learner built for the project page;
 * `buildProject` replaces the default project when a lab needs more fields.
 *
 * Inside the unified console (see cloud-context.ts) the frame starts on
 * Console Home, adds the service search and menu to the header, and runs
 * the spotlight tour. The service console stays mounted while Home shows,
 * so nothing the learner built is lost when they go back to Home.
 */
export interface LabFrameProps<View> {
  labId: LabId;
  provider: Provider;
  tasks: LabTask[];
  console: ConsoleState<View>;
  productLabel: string;
  productIcon?: ReactNode;
  navTitle: string;
  regionLabel: string;
  navGroups: NavGroup[];
  resources?: () => ProjectResource[];
  buildProject?: (documentation: ProjectDocumentation, completedAt: string) => CompletedProject;
  /** Extra lab-guide controls by task id, for tools that belong to the lab but not to the console. */
  taskExtras?: Record<string, ReactNode>;
  children: ReactNode;
}

const linkButton = "font-semibold text-[#2453d4] hover:underline";

/** Where progress is saved (this browser or the account), or why a saved lab started over. */
function SaveLine({ progress }: { progress: LabProgress }) {
  const { status, notice } = useSyncExternalStore(progress.subscribeSaveState, progress.saveState, progress.saveState);
  const account = useAccount();
  if (status === "conflict") {
    return (
      <div role="alert" className="mt-3 rounded-lg border border-[#e8c58a] bg-[#fff8ec] px-3 py-2.5 text-[12px] leading-5 text-[#5a3d08]">
        <p className="font-semibold">This lab was changed in another tab or device.</p>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
          <button type="button" onClick={() => progress.resolveConflict("load")} className={linkButton}>
            Load the other version
          </button>
          <button type="button" onClick={() => progress.resolveConflict("keep")} className={linkButton}>
            Keep this version
          </button>
        </div>
      </div>
    );
  }
  if (status === "unauthorized") {
    return (
      <p className="mt-3 text-[11.5px] leading-4 text-[#536780]">
        You&apos;re signed out. Sign in to save this lab to your account.{" "}
        <button type="button" onClick={() => void account.signIn()} className={linkButton}>
          Sign in
        </button>
      </p>
    );
  }
  if (!notice && status === "idle") {
    return null;
  }
  const text =
    notice ??
    {
      saving: "Saving…",
      synced: "Saved to your account",
      failed: "Couldn't save your progress on this browser.",
      saved: "Progress saved on this browser.",
      offline: "",
      idle: "",
      conflict: "",
      unauthorized: "",
    }[status];
  return (
    <p className="mt-3 text-[11.5px] leading-4 text-[#536780]">
      {text}
      {!notice && status === "saved" && account.status === "signed-out" && (
        <>
          {" "}
          <button type="button" onClick={() => void account.signIn()} className={linkButton}>
            Sign in
          </button>{" "}
          to keep your progress on every device.
        </>
      )}
    </p>
  );
}
/**
 * The lab logic every console frame shares: the write-up, the tour and the
 * "Finish lab" flow. The Tailwind frame below and the Cloudscape AWS frame
 * (aws/aws-frame.tsx) both render from it.
 */export function useLabFrame<View>({
  labId,
  provider,
  tasks,
  console: state,
  productLabel,
  resources,
  buildProject,
  taskExtras,
}: Pick<
  LabFrameProps<View>,
  "labId" | "provider" | "tasks" | "console" | "productLabel" | "resources" | "buildProject" | "taskExtras"
>) {
  const lab = getLab(labId);
  const cloud = useCloud();
  const writeUp = useWriteUp(labId, provider, tasks);
  const { saveProject } = usePortfolio();
  const [finishing, setFinishing] = useState(false);
  const [finished, setFinished] = useState<CompletedProject | null>(null);
  const questions = useMemo(() => taskQuestions(labId, provider), [labId, provider]);
  const onHome = cloud?.place === "home" && !finished;
  const homeLabel = provider === "aws" ? "Console Home" : "Home";
  const mainService = cloud ? findService(provider, cloud.script.services[0]) : undefined;

  const tour = useLabTour({
    available: Boolean(cloud?.tour),
    enabled: Boolean(cloud?.tour && cloud.intro),
    storageKey: `${labId}-${provider}`,
    currentTask: finished ? undefined : tasks.find((task) => !task.done),
    place: cloud?.place ?? "service",
    serviceId: mainService?.id ?? "",
    serviceName: mainService?.name ?? productLabel,
    searchHint: cloud?.script.searchHint ?? "",
    homeName: homeLabel,
    spots: cloud?.script.spots ?? {},
    firstTask: tasks[0],
  });

  async function finishLab() {
    if (!tasks.every((task) => task.done)) {
      return;
    }
    setFinishing(true);
    tour.stop();
    const documentation: ProjectDocumentation = await writeUp.finalize(`${labId}-${provider}`);
    const completedAt = nowIso();
    const project = buildProject
      ? buildProject(documentation, completedAt)
      : buildLabProject({ labId, provider, completedAt, resources: resources?.() ?? [], documentation });
    setFinishing(false);
    saveProject(project);
    cloud?.progress?.clear();
    setFinished(project);
    state.setFlash(null);
    window.scrollTo?.({ top: 0 });
  }

  const progress = cloud?.progress;
  const saveLine = progress && !finished && <SaveLine progress={progress} />;

  function startOver() {
    if (!progress) {
      return;
    }
    void imageStore.removePrefix(`draft:${labId}:${provider}:`);
    progress.reset();
  }

  const whereToGo = cloud && onHome && (
    <div className="rounded-lg border border-[#bfd0e7] bg-[#edf3ff] px-3 py-2.5">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-[#2453d4]">Where to go</p>
      <p className="mt-0.5 text-[12.5px] leading-5 text-[#142d4e]">{cloud.script.whereToGo}</p>
      {cloud.tour && (
        <button type="button" onClick={tour.showEntry} className="mt-1.5 text-[12px] font-semibold text-[#2453d4] hover:underline">
          Show me
        </button>
      )}
    </div>
  );

  const guide = (
    <LabGuide
      labNumber={lab.number}
      labTitle={lab.title}
      notice={whereToGo || undefined}
      saveStatus={saveLine || undefined}
      onStartOver={progress && !finished ? startOver : undefined}
      onShowMe={cloud?.tour && !finished ? (task) => tour.showTask(task) : undefined}
      taskExtras={finished ? undefined : taskExtras}
      tasks={tasks}
      questions={questions}
      answers={writeUp.answers}
      onAnswer={writeUp.saveAnswer}
      reflection={writeUp.reflection}
      onReflectionChange={writeUp.updateReflection}
      canFinish={writeUp.complete}
      onFinish={() => void finishLab()}
      finishing={finishing}
      finished={Boolean(finished)}
    />
  );

  return { lab, cloud, finished, onHome, homeLabel, guide };
}

export function LabConsoleFrame<View>(props: LabFrameProps<View>) {
  const { labId, provider, console: state, productLabel, productIcon, navTitle, regionLabel, navGroups, children } = props;
  const { lab, cloud, finished, onHome, homeLabel, guide } = useLabFrame(props);

  return (
    <ConsoleShell
      productLabel={onHome ? homeLabel : productLabel}
      productIcon={onHome ? <GridIcon width={14} height={14} /> : productIcon}
      productImage={!onHome && cloud?.currentService ? cloud.currentService.icon : undefined}
      navTitle={navTitle}
      regionLabel={regionLabel}
      navGroups={finished || onHome ? [] : navGroups}
      navOpen={state.navOpen}
      onToggleNav={() => state.setNavOpen((open) => !open)}
      exitHref={`/labs/${labId}`}
      exitLabel={`Lab ${lab.number}`}
      onExit={cloud?.exitLab ? () => cloud.exitLab?.(`/labs/${labId}`) : undefined}
      cloud={
        cloud
          ? {
              provider,
              services: servicesFor(provider),
              allowed: cloud.script.services,
              onOpen: cloud.openService,
              onHome: cloud.goHome,
              homeLabel,
            }
          : undefined
      }
      guide={guide}
    >
      {finished ? (
        <CompletionView project={finished} />
      ) : (
        <>
          {cloud?.notice && (
            <div className="mb-4">
              <Alert kind="warning" onDismiss={cloud.clearNotice}>
                {cloud.notice}
              </Alert>
            </div>
          )}
          {onHome && cloud?.home}
          {/* Hidden, not unmounted, while Home shows: the learner's work stays. */}
          <div hidden={onHome}>
            {state.flash && (
              <div className="mb-4">
                <Alert kind={state.flash.kind} onDismiss={() => state.setFlash(null)}>
                  {state.flash.message}
                </Alert>
              </div>
            )}
            {children}
          </div>
        </>
      )}
    </ConsoleShell>
  );
}

/* ------------------------------------------------------------------------ */
/* Headings                                                                  */
/* ------------------------------------------------------------------------ */

export function PageHeading({
  title,
  description,
  info = false,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  info?: boolean;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">
          {title}
          {info && (
            <span className="ml-2 inline-flex rounded-full bg-[#edf3ff] px-1.5 py-0.5 align-middle text-[11px] font-semibold text-[#2453d4]">
              Info
            </span>
          )}
        </h1>
        {description && <p className="mt-0.5 max-w-3xl text-[13px] leading-5 text-[#4b607a]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Azure-style resource title: glyph, name, resource type, breadcrumbs. */
export function ResourceHeader({
  title,
  subtitle,
  crumbs,
  icon,
}: {
  title: string;
  subtitle: string;
  crumbs: Array<{ label: string; onClick?: () => void }>;
  icon?: ReactNode;
}) {
  return (
    <div className="mb-4">
      <Breadcrumbs items={crumbs} />
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#2453d4] text-white">
          {icon ?? <StorageGlyph width={20} height={20} />}
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-[family-name:var(--font-inter)] text-[22px] font-bold leading-7 tracking-[-0.015em]">
            {title}
          </h1>
          <p className="text-[12.5px] text-[#536780]">{subtitle}</p>
        </div>
      </div>
    </div>
  );
}

/** Azure-style command bar under a blade title. */
export function CommandBar({ children }: { children: ReactNode }) {
  return (
    <div
      role="toolbar"
      aria-label="Commands"
      className="mb-4 flex flex-wrap items-center gap-1 border-y border-[#d7e2f2] bg-white px-2 py-1.5"
    >
      {children}
    </div>
  );
}

export function Command({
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
      disabled={disabled || !onClick}
      title={title ?? (onClick ? undefined : "Not part of this lab")}
      className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-[#142d4e] hover:bg-[#edf3ff] hover:text-[#1d42b0] disabled:cursor-not-allowed disabled:text-[#a7b2c2] disabled:hover:bg-transparent"
    >
      {icon}
      {label}
    </button>
  );
}

/* ------------------------------------------------------------------------ */
/* Tables                                                                    */
/* ------------------------------------------------------------------------ */

export interface Column<Row> {
  header: string;
  cell: (row: Row) => ReactNode;
  /** Text used by the filter box. */
  text?: (row: Row) => string;
  className?: string;
}

/**
 * A resource table. AWS style shows a titled card with a count, actions and a
 * "Find" box; Azure style shows "Filter for any field" and a record count.
 */
export function DataTable<Row>({
  rows,
  columns,
  rowKey,
  title,
  description,
  actions,
  selectable,
  selected,
  onSelect,
  multiSelect = false,
  filterPlaceholder,
  emptyTitle,
  emptyBody,
  emptyAction,
  variant = "aws",
  minWidth = 640,
  label,
}: {
  rows: Row[];
  columns: Column<Row>[];
  rowKey: (row: Row) => string;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  selectable?: boolean;
  selected?: string[];
  onSelect?: (keys: string[]) => void;
  multiSelect?: boolean;
  filterPlaceholder?: string;
  emptyTitle?: string;
  emptyBody?: ReactNode;
  emptyAction?: ReactNode;
  variant?: "aws" | "azure";
  minWidth?: number;
  label: string;
}) {
  const [filter, setFilter] = useState("");
  const groupName = useId();
  const term = filter.trim().toLowerCase();
  const visible = term
    ? rows.filter((row) =>
        columns.some((column) => (column.text?.(row) ?? "").toLowerCase().includes(term)),
      )
    : rows;
  const chosen = selected ?? [];

  function toggle(key: string, on: boolean) {
    if (!onSelect) {
      return;
    }
    if (multiSelect) {
      onSelect(on ? [...new Set([...chosen, key])] : chosen.filter((item) => item !== key));
    } else {
      onSelect(on ? [key] : []);
    }
  }

  const filterBox = filterPlaceholder && (
    <div className={`relative ${variant === "aws" ? "max-w-md" : "max-w-sm"}`}>
      {variant === "aws" && (
        <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8b98aa]" />
      )}
      <input
        type="search"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        aria-label={filterPlaceholder}
        placeholder={filterPlaceholder}
        className={`${inputClass} ${variant === "aws" ? "pl-8" : ""}`}
      />
    </div>
  );

  const table = (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full text-left text-[13.5px]" style={{ minWidth }}>
        <thead>
          <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
            {selectable && (
              <th scope="col" className="w-10 px-4 py-2">
                <span className="sr-only">Select</span>
              </th>
            )}
            {columns.map((column) => (
              <th key={column.header} scope="col" className={`whitespace-nowrap px-3 py-2 ${column.className ?? ""}`}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => {
            const key = rowKey(row);
            const isSelected = chosen.includes(key);
            return (
              <tr
                key={key}
                className={`border-b border-[#eef2f7] last:border-b-0 ${isSelected ? "bg-[#edf3ff]" : "hover:bg-[#f8fafd]"}`}
              >
                {selectable && (
                  <td className="px-4 py-2.5">
                    <input
                      type={multiSelect ? "checkbox" : "radio"}
                      name={groupName}
                      aria-label={`Select ${key}`}
                      checked={isSelected}
                      onChange={(event) => toggle(key, event.target.checked)}
                      onClick={() => {
                        if (!multiSelect && isSelected) {
                          toggle(key, false);
                        }
                      }}
                      className="size-4 accent-[#2453d4]"
                    />
                  </td>
                )}
                {columns.map((column) => (
                  <td key={column.header} className={`whitespace-nowrap px-3 py-2.5 text-[#334a68] ${column.className ?? ""}`}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {visible.length === 0 && (
        <div className="px-5 py-10 text-center">
          <p className="font-semibold">{rows.length === 0 ? (emptyTitle ?? "No resources") : "No matches"}</p>
          {rows.length === 0 && emptyBody && (
            <p className="mx-auto mt-1 max-w-md text-[13px] text-[#536780]">{emptyBody}</p>
          )}
          {rows.length === 0 && emptyAction && <div className="mt-4">{emptyAction}</div>}
        </div>
      )}
    </div>
  );

  if (variant === "azure") {
    return (
      <div>
        {filterBox && <div className="mb-3">{filterBox}</div>}
        <p className="mb-2 text-[12.5px] text-[#536780]">
          Showing {visible.length} of {rows.length} records.
        </p>
        <div className="rounded-xl border border-[#d7e2f2] bg-white">{table}</div>
      </div>
    );
  }

  return (
    <Card title={title} count={title ? rows.length : undefined} description={description} actions={actions}>
      {filterBox && <div className="px-5 pb-3">{filterBox}</div>}
      <div className="border-t border-[#eef2f7]">{table}</div>
    </Card>
  );
}

/** A link-styled button for the first column of a table. */
export function RowLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="font-medium text-[#2453d4] hover:underline">
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------------ */
/* Tabs                                                                      */
/* ------------------------------------------------------------------------ */

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: Array<{ id: T; label: string; disabled?: boolean }>;
  active: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="no-scrollbar mb-4 flex overflow-x-auto border-b border-[#d7e2f2]">
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-disabled={tab.disabled || undefined}
            title={tab.disabled ? "Not part of this lab" : undefined}
            onClick={() => !tab.disabled && onChange(tab.id)}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 pb-2 pt-1 text-[13px] ${
              selected
                ? "border-[#2453d4] font-semibold text-[#1d42b0]"
                : tab.disabled
                  ? "cursor-not-allowed border-transparent font-medium text-[#a7b2c2]"
                  : "border-transparent font-medium text-[#4b607a] hover:text-[#142d4e]"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Wizards                                                                   */
/* ------------------------------------------------------------------------ */

/**
 * The AWS multi-step wizard: a numbered step list on the left, the current
 * step on the right, and Cancel / Previous / Next (or the final action) at
 * the bottom. `validate` returns an error for the current step, or null.
 */
export function AwsWizard({
  title,
  steps,
  step,
  onStep,
  onCancel,
  onSubmit,
  submitLabel,
  validate,
  error,
  breadcrumbs,
  children,
}: {
  title: string;
  steps: string[];
  step: number;
  onStep: (step: number) => void;
  onCancel: () => void;
  onSubmit: () => void;
  submitLabel: string;
  validate?: (step: number) => string | null;
  error?: string | null;
  breadcrumbs: Array<{ label: string; onClick?: () => void }>;
  children: ReactNode;
}) {
  const [stepError, setStepError] = useState<string | null>(null);
  const last = step === steps.length - 1;

  function next(target: number) {
    const problem = target > step ? (validate?.(step) ?? null) : null;
    setStepError(problem);
    if (!problem) {
      onStep(target);
      window.scrollTo?.({ top: 0 });
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!last) {
      next(step + 1);
      return;
    }
    const problem = validate?.(step) ?? null;
    setStepError(problem);
    if (!problem) {
      onSubmit();
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <Breadcrumbs items={breadcrumbs} />
      <div className="grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
        <ol aria-label="Steps" className="hidden space-y-3 lg:block">
          {steps.map((label, index) => (
            <li key={label}>
              <p className="text-[11.5px] text-[#536780]">Step {index + 1}</p>
              {index < step ? (
                <button
                  type="button"
                  onClick={() => next(index)}
                  className="text-left text-[13px] font-medium text-[#2453d4] hover:underline"
                >
                  {label}
                </button>
              ) : (
                <p
                  aria-current={index === step ? "step" : undefined}
                  className={`text-[13px] ${index === step ? "font-bold text-[#142d4e]" : "text-[#8b98aa]"}`}
                >
                  {label}
                </p>
              )}
            </li>
          ))}
        </ol>
        <div className="min-w-0">
          <p className="text-[12px] text-[#536780] lg:hidden">
            Step {step + 1} of {steps.length}
          </p>
          <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">
            {steps[step]}
          </h1>
          <p className="sr-only">{title}</p>
          <div className="mt-3 space-y-4">{children}</div>
          {(stepError || error) && (
            <div className="mt-4">
              <Alert kind="error">{stepError ?? error}</Alert>
            </div>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
            {step > 0 && <Button onClick={() => next(step - 1)}>Previous</Button>}
            {/* Distinct keys stop React reusing the button when its type changes. */}
            {last ? (
              <Button key="submit" type="submit" variant="primary">
                {submitLabel}
              </Button>
            ) : (
              <Button key="next" type="button" variant="primary" onClick={() => next(step + 1)}>
                Next
              </Button>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}

/**
 * The Azure "Create a resource" blade: tabs across the top (only some are
 * part of the lab), and Review + create / Previous / Next at the bottom. The
 * last tab must be "review". `valid` gates the final Create button.
 */
export function AzureCreateWizard<T extends string>({
  title,
  breadcrumbs,
  tabs,
  tab,
  onTab,
  valid,
  onCreate,
  onCancel,
  createLabel = "Create",
  children,
}: {
  title: string;
  breadcrumbs: Array<{ label: string; onClick?: () => void }>;
  tabs: Array<{ id: T | string; label: string; enabled: boolean }>;
  tab: T;
  onTab: (tab: T) => void;
  valid: boolean;
  onCreate: () => void;
  onCancel: () => void;
  createLabel?: string;
  children: ReactNode;
}) {
  const order = tabs.filter((item) => item.enabled).map((item) => item.id as T);
  const index = order.indexOf(tab);
  const review = order[order.length - 1];
  const onReview = tab === review;

  function goTo(next: T) {
    onTab(next);
    window.scrollTo?.({ top: 0 });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!onReview) {
      goTo(review);
      return;
    }
    if (valid) {
      onCreate();
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <Breadcrumbs items={breadcrumbs} />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">{title}</h1>
      <div role="tablist" aria-label={title} className="no-scrollbar mt-3 flex overflow-x-auto border-b border-[#d7e2f2]">
        {tabs.map((item) => {
          const selected = item.id === tab;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-disabled={!item.enabled}
              title={item.enabled ? undefined : "The defaults are fine for this lab"}
              onClick={() => item.enabled && goTo(item.id as T)}
              className={`-mb-px whitespace-nowrap border-b-2 px-3 pb-2 text-[13px] ${
                selected
                  ? "border-[#2453d4] font-semibold text-[#1d42b0]"
                  : item.enabled
                    ? "border-transparent font-medium text-[#4b607a] hover:text-[#142d4e]"
                    : "cursor-not-allowed border-transparent font-medium text-[#a7b2c2]"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      <div className="mt-4 space-y-4">
        {onReview &&
          (valid ? (
            <Alert kind="success" title="Validation passed" />
          ) : (
            <Alert kind="error" title="Validation failed. Required information is missing or not valid.">
              <button type="button" className="font-semibold underline" onClick={() => goTo(order[0])}>
                Go back to {tabs.find((item) => item.id === order[0])?.label}
              </button>{" "}
              to fix it.
            </Alert>
          ))}
        {children}
      </div>
      <div className="sticky bottom-0 mt-5 flex flex-wrap gap-2 border-t border-[#d7e2f2] bg-[#f5f5f5] py-3">
        {onReview ? (
          <Button key="create" type="submit" variant="primary" disabled={!valid}>
            {createLabel}
          </Button>
        ) : (
          <Button key="review" type="button" variant="primary" onClick={() => goTo(review)}>
            Review + create
          </Button>
        )}
        <Button disabled={index <= 0} onClick={() => goTo(order[index - 1])}>
          &lt; Previous
        </Button>
        <Button disabled={index >= order.length - 1} onClick={() => goTo(order[index + 1])}>
          Next &gt;
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Azure "Your deployment is complete" page. */
export function DeploymentComplete({
  deploymentName,
  resourceGroup,
  resources,
  onOpen,
  subscription = "Sandbox subscription",
}: {
  deploymentName: string;
  resourceGroup: string;
  resources: Array<{ name: string; type: string }>;
  onOpen: () => void;
  subscription?: string;
}) {
  return (
    <div>
      <Breadcrumbs items={[{ label: "Home" }, { label: deploymentName }]} />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">
        {deploymentName} | Overview
      </h1>
      <p className="mb-4 text-[12.5px] text-[#536780]">Deployment</p>
      <Card>
        <div className="flex flex-wrap items-start gap-4 px-5 py-5">
          <span className="grid size-10 place-items-center rounded-full bg-[#e8f5ed] text-[#007048]">✓</span>
          <div className="min-w-0 flex-1">
            <h2 className="font-[family-name:var(--font-inter)] text-[17px] font-bold">Your deployment is complete</h2>
            <dl className="mt-3 grid gap-3 sm:grid-cols-3">
              <KeyValue label="Deployment name">{deploymentName}</KeyValue>
              <KeyValue label="Subscription">{subscription}</KeyValue>
              <KeyValue label="Resource group">{resourceGroup}</KeyValue>
            </dl>
          </div>
        </div>
        <div className="overflow-x-auto border-t border-[#eef2f7]">
          <table aria-label="Deployment details" className="w-full min-w-[480px] text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                <th scope="col" className="px-5 py-2">Resource</th>
                <th scope="col" className="px-3 py-2">Type</th>
                <th scope="col" className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {resources.map((resource) => (
                <tr key={resource.name} className="border-b border-[#eef2f7] last:border-b-0">
                  <td className="whitespace-nowrap px-5 py-2.5 font-medium">{resource.name}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{resource.type}</td>
                  <td className="px-3 py-2.5">
                    <StatusPill tone="on">OK</StatusPill>
                  </td>
                </tr>
              ))}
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

/* ------------------------------------------------------------------------ */
/* Form controls                                                             */
/* ------------------------------------------------------------------------ */

export function Select({
  id,
  value,
  onChange,
  options,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string; disabled?: boolean }>;
  disabled?: boolean;
}) {
  return (
    <select id={id} className={inputClass} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

/** Radio tiles, like AWS "Choose an option" cards or Azure option lists. */
export function RadioCards<T extends string>({
  legend,
  name,
  value,
  onChange,
  options,
  columns = 2,
}: {
  legend: string;
  name: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string; description?: ReactNode; badge?: string; disabled?: boolean }>;
  columns?: 1 | 2 | 3;
}) {
  const grid = columns === 1 ? "" : columns === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3";
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold text-[#142d4e]">{legend}</legend>
      <div className={`mt-2 grid gap-2 ${grid}`}>
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <label
              key={option.value}
              title={option.disabled ? "Not part of this lab" : undefined}
              className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] ${
                option.disabled
                  ? "cursor-not-allowed border-[#e4ebf5] text-[#a7b2c2]"
                  : checked
                    ? "border-[#2453d4] bg-[#edf3ff]"
                    : "border-[#d7e2f2] bg-white hover:border-[#9db3d9]"
              }`}
            >
              <input
                type="radio"
                name={name}
                checked={checked}
                disabled={option.disabled}
                onChange={() => onChange(option.value)}
                className="mt-0.5 size-4 accent-[#2453d4]"
              />
              <span className="min-w-0">
                <span className="font-semibold">{option.label}</span>
                {option.badge && (
                  <span className="ml-1.5 rounded-full bg-[#e8f5ed] px-1.5 py-0.5 text-[11px] font-semibold text-[#007048]">
                    {option.badge}
                  </span>
                )}
                {option.description && (
                  <span className={`mt-0.5 block text-[12.5px] leading-5 ${option.disabled ? "" : "text-[#536780]"}`}>
                    {option.description}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Checkbox({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: ReactNode;
  description?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`flex items-start gap-2.5 text-[13px] ${disabled ? "text-[#a7b2c2]" : ""}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 accent-[#2453d4]"
      />
      <span>
        <span className="block font-semibold">{label}</span>
        {description && <span className="block text-[12.5px] leading-5 text-[#536780]">{description}</span>}
      </span>
    </label>
  );
}

/** An on/off switch, like Azure's toggles and AWS "Enable" switches. */
export function Toggle({
  label,
  checked,
  onChange,
  onLabel = "Enabled",
  offLabel = "Disabled",
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  onLabel?: string;
  offLabel?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-[13px] font-semibold text-[#142d4e]">{label}</span>
      <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-[#bfd0e7] bg-white p-0.5">
        {[true, false].map((option) => (
          <button
            key={String(option)}
            type="button"
            role="radio"
            aria-checked={checked === option}
            onClick={() => onChange(option)}
            className={`h-7 rounded-full px-3 text-[12.5px] font-semibold ${
              checked === option ? "bg-[#2453d4] text-white" : "text-[#4b607a] hover:text-[#142d4e]"
            }`}
          >
            {option ? onLabel : offLabel}
          </button>
        ))}
      </div>
    </div>
  );
}

export const textareaClass =
  "block w-full rounded-md border border-[#8e8e97] bg-white px-2.5 py-2 font-mono text-[12.5px] leading-5 text-[#142d4e] outline-none focus:border-[#2453d4] focus:ring-2 focus:ring-[#2453d4]/20 aria-[invalid=true]:border-[#b52b3a]";

/* ------------------------------------------------------------------------ */
/* Status and metrics                                                        */
/* ------------------------------------------------------------------------ */

export type StatusTone = "ok" | "pending" | "stopped" | "error" | "neutral";

/** "● Running", "● Stopped", "● Healthy": the status dots both consoles use. */
export function StatusIndicator({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  const color = {
    ok: "text-[#007048]",
    pending: "text-[#2453d4]",
    stopped: "text-[#536780]",
    error: "text-[#b52b3a]",
    neutral: "text-[#334a68]",
  }[tone];
  const dot = {
    ok: "bg-[#007048]",
    pending: "bg-[#2453d4]",
    stopped: "bg-[#8b98aa]",
    error: "bg-[#b52b3a]",
    neutral: "bg-[#8b98aa]",
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${color}`}>
      <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
      {children}
    </span>
  );
}

/**
 * A simple line chart for metrics like CPU utilization. `points` are values
 * from 0 to `max`; `threshold` draws a dashed alarm line.
 */
export function MetricChart({
  title,
  points,
  labels,
  max = 100,
  unit = "%",
  threshold,
  summary,
}: {
  title: string;
  points: number[];
  labels?: string[];
  max?: number;
  unit?: string;
  threshold?: number;
  summary?: ReactNode;
}) {
  const width = 560;
  const height = 180;
  const pad = { left: 36, right: 12, top: 12, bottom: 24 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const x = (index: number) => pad.left + (points.length <= 1 ? 0 : (index / (points.length - 1)) * innerW);
  const y = (value: number) => pad.top + innerH - (Math.min(value, max) / max) * innerH;
  const path = points.map((value, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  const ticks = [0, max / 2, max];

  return (
    <figure className="rounded-xl border border-[#d7e2f2] bg-white p-4">
      <figcaption className="text-[13.5px] font-semibold">{title}</figcaption>
      {summary && <div className="mt-0.5 text-[12.5px] text-[#536780]">{summary}</div>}
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title} chart`} className="mt-2 h-auto w-full">
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke="#eef2f7" />
            <text x={pad.left - 6} y={y(tick) + 4} textAnchor="end" fontSize="10" fill="#8b98aa">
              {tick}
              {unit}
            </text>
          </g>
        ))}
        {threshold !== undefined && (
          <line
            x1={pad.left}
            x2={width - pad.right}
            y1={y(threshold)}
            y2={y(threshold)}
            stroke="#b52b3a"
            strokeDasharray="5 4"
          />
        )}
        {points.length > 0 && <path d={path} fill="none" stroke="#2453d4" strokeWidth="2" />}
        {labels?.map((label, index) => (
          <text
            key={`${label}-${index}`}
            x={pad.left + (labels.length <= 1 ? 0 : (index / (labels.length - 1)) * innerW)}
            y={height - 6}
            textAnchor={index === 0 ? "start" : index === labels.length - 1 ? "end" : "middle"}
            fontSize="10"
            fill="#8b98aa"
          >
            {label}
          </text>
        ))}
      </svg>
      {points.length === 0 && <p className="text-center text-[12.5px] text-[#536780]">No data points yet.</p>}
    </figure>
  );
}

/** A "Refresh" icon button for AWS table headers. */
export function RefreshButton({ onClick }: { onClick?: () => void }) {
  return (
    <button
      type="button"
      aria-label="Refresh"
      title="Refresh"
      onClick={onClick}
      className="grid size-8 shrink-0 place-items-center rounded-full border border-[#bfd0e7] bg-white text-[#142d4e] hover:border-[#2453d4]"
    >
      <RefreshIcon />
    </button>
  );
}

/** Key/value details in a card, like AWS "Details" or Azure "Essentials". */
export function DetailsCard({
  title,
  items,
  columns = 3,
  actions,
}: {
  title: string;
  items: Array<{ label: string; value: ReactNode }>;
  columns?: 2 | 3 | 4;
  actions?: ReactNode;
}) {
  const grid = columns === 2 ? "sm:grid-cols-2" : columns === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4";
  return (
    <Card title={title} actions={actions} className="mb-4">
      <dl className={`grid gap-4 border-t border-[#eef2f7] px-5 py-4 ${grid}`}>
        {items.map((item) => (
          <KeyValue key={item.label} label={item.label}>
            {item.value}
          </KeyValue>
        ))}
      </dl>
    </Card>
  );
}

/** Formats a simulated price, for example "$0.0104 per hour". */
export function formatHourly(price: number): string {
  return `$${price.toFixed(4)} per hour`;
}

export function formatMonthly(pricePerHour: number): string {
  return `$${(pricePerHour * 730).toFixed(2)}`;
}
