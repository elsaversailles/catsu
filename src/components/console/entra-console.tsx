"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  accessFor,
  ADMIN_UPN,
  addGroupMembers,
  allPrincipals,
  assignmentsAt,
  assignRole,
  AUTO_PASSWORD,
  createGroup,
  createInitialEntraState,
  createUser,
  deleteGroup,
  deleteUsers,
  DISABLE_REASONS,
  entraLabTasks,
  entraProjectResources,
  findGroup,
  findPrincipal,
  findRole,
  findUser,
  groupsOf,
  recordCheckAccess,
  REGION,
  removeAssignments,
  removeGroupMembers,
  RESOURCE_GROUP,
  ROLES,
  scopeLabel,
  scopeName,
  scopePath,
  setSecurityDefaults,
  STORAGE_ACCOUNT,
  suggestGroupEmail,
  SUBSCRIPTION_ID,
  SUBSCRIPTION_NAME,
  TENANT,
  validateCreateUser,
  validateNewGroup,
  type CreateUserInput,
  type DisableReason,
  type EntraResult,
  type EntraState,
  type GroupType,
  type NewGroupInput,
  type RoleAssignment,
  type ScopeKind,
} from "@/lib/console/entra-sim";
import type { NavGroup } from "./console-shell";
import { Modal } from "./dialogs";
import { ChevronDownIcon, GridIcon, NetworkGlyph, RefreshIcon, ServerGlyph, ShieldGlyph, StorageGlyph, WalletGlyph } from "./icons";
import {
  AzureCreateWizard,
  Checkbox,
  Command,
  CommandBar,
  DataTable,
  DetailsCard,
  LabConsoleFrame,
  nowIso,
  PageHeading,
  ResourceHeader,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  Toggle,
  useConsole,
  useLabState,
} from "./kit";
import { Breadcrumbs, FormSection } from "./page-parts";
import { Alert, Button, Card, Field, inputClass, KeyValue, StatusPill, TextInput } from "./ui";

type ResourceKind = "resourceGroup" | "storage";
type IamTab = "check" | "assignments" | "roles" | "deny";
type GroupPage = "overview" | "members" | "azure-roles";

type View =
  | { name: "home" }
  | { name: "entra"; tab: "overview" | "properties" }
  | { name: "entra-properties" }
  | { name: "users" }
  | { name: "create-user" }
  | { name: "user"; id: string }
  | { name: "groups" }
  | { name: "new-group" }
  | { name: "group"; id: string; page: GroupPage }
  | { name: "resource-groups" }
  | { name: "resource"; scope: ResourceKind; page: "overview" | "iam"; iamTab: IamTab }
  | { name: "add-role"; scope: ResourceKind };

type Dialog =
  | { kind: "security-defaults" }
  | { kind: "check-access"; scope: ResourceKind }
  | { kind: "remove-assignments"; ids: string[] }
  | { kind: "add-members"; group: string }
  | { kind: "delete-group"; group: string }
  | { kind: "delete-users"; ids: string[] }
  | null;

type Go = (view: View) => void;

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));

const USAGE_LOCATIONS = ["Australia", "India", "Japan", "Philippines", "Singapore", "United Kingdom", "United States"];

const ENTRA_VIEWS = new Set<View["name"]>(["entra", "entra-properties", "users", "create-user", "user", "groups", "new-group"]);

const homeCrumb = (go: Go) => ({ label: "Home", onClick: () => go({ name: "home" }) });
const tenantCrumb = (go: Go) => ({ label: TENANT.name, onClick: () => go({ name: "entra", tab: "overview" }) });

const iamView = (scope: ResourceKind, iamTab: IamTab = "check"): View => ({ name: "resource", scope, page: "iam", iamTab });

function resourceCrumbs(go: Go, scope: ResourceKind) {
  const crumbs: Array<{ label: string; onClick?: () => void }> = [
    homeCrumb(go),
    { label: "Resource groups", onClick: () => go({ name: "resource-groups" }) },
    { label: RESOURCE_GROUP, onClick: () => go({ name: "resource", scope: "resourceGroup", page: "overview", iamTab: "check" }) },
  ];
  if (scope === "storage") {
    crumbs.push({ label: STORAGE_ACCOUNT, onClick: () => go({ name: "resource", scope: "storage", page: "overview", iamTab: "check" }) });
  }
  return crumbs;
}

export function EntraConsole() {
  const [sim, setSim] = useLabState<EntraState>(createInitialEntraState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "home" }, {
    entries: { entra: { name: "entra", tab: "overview" }, "resource-groups": { name: "resource-groups" } },
    isHome: (view) => view.name === "home",
  });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => entraLabTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  function run(result: EntraResult, success?: string, next?: View): string | null {
    if (!result.ok) {
      return result.error;
    }
    setSim(result.state);
    if (next) {
      go(next, success ? { kind: "success", message: success } : null);
    } else {
      setFlash(success ? { kind: "success", message: success } : null);
    }
    return null;
  }

  const inEntra = ENTRA_VIEWS.has(view.name);
  const resourceScope: ResourceKind | null = view.name === "resource" || view.name === "add-role" ? view.scope : null;
  const openResource = (scope: ResourceKind, page: "overview" | "iam") => go({ name: "resource", scope, page, iamTab: "check" });
  const group = view.name === "group" ? findGroup(sim, view.id) : undefined;

  let navTitle = "Cloud Sim portal";
  let navGroups: NavGroup[];
  if (view.name === "group" && group) {
    navTitle = group.name;
    const page = view.page;
    const openGroup = (next: GroupPage) => go({ name: "group", id: group.id, page: next });
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => openGroup("overview") },
          { label: "Diagnose and solve problems" },
        ],
      },
      {
        label: "Manage",
        items: [
          { label: "Properties" },
          { label: "Members", active: page === "members", onSelect: () => openGroup("members") },
          { label: "Owners" },
          { label: "Roles and administrators" },
          { label: "Administrative units" },
          { label: "Group memberships" },
          { label: "Applications" },
          { label: "Licenses" },
          { label: "Azure role assignments", active: page === "azure-roles", onSelect: () => openGroup("azure-roles") },
        ],
      },
      { label: "Activity", items: [{ label: "Access reviews" }, { label: "Audit logs" }, { label: "Bulk operation results" }] },
      { label: "Navigate", items: [{ label: "All groups", onSelect: () => go({ name: "groups" }) }] },
    ];
  } else if (inEntra) {
    navTitle = "Microsoft Entra ID";
    const name = view.name;
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: name === "entra", onSelect: () => go({ name: "entra", tab: "overview" }) },
          { label: "Preview features" },
          { label: "Diagnose and solve problems" },
        ],
      },
      {
        label: "Manage",
        items: [
          { label: "Users", active: ["users", "create-user", "user"].includes(name), onSelect: () => go({ name: "users" }) },
          { label: "Groups", active: ["groups", "new-group"].includes(name), onSelect: () => go({ name: "groups" }) },
          { label: "External Identities" },
          { label: "Roles and administrators" },
          { label: "Administrative units" },
          { label: "Delegated admin partners" },
          { label: "Enterprise applications" },
          { label: "Devices" },
          { label: "App registrations" },
          { label: "Identity Governance" },
          { label: "Licenses" },
          { label: "Custom domain names" },
          { label: "Password reset" },
          { label: "User settings" },
          { label: "Properties", active: name === "entra-properties", onSelect: () => go({ name: "entra-properties" }) },
          { label: "Security" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Sign-in logs" }, { label: "Audit logs" }, { label: "Usage & insights" }] },
      { label: "Navigate", items: [{ label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else if (resourceScope === "resourceGroup") {
    navTitle = RESOURCE_GROUP;
    const page = view.name === "resource" ? view.page : "iam";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => openResource("resourceGroup", "overview") },
          { label: "Activity log" },
          { label: "Access control (IAM)", active: page === "iam", onSelect: () => openResource("resourceGroup", "iam") },
          { label: "Tags" },
          { label: "Resource visualizer" },
          { label: "Events" },
        ],
      },
      { label: "Settings", items: [{ label: "Deployments" }, { label: "Security" }, { label: "Policies" }, { label: "Properties" }, { label: "Locks" }] },
      { label: "Cost Management", items: [{ label: "Cost analysis" }, { label: "Budgets" }] },
      { label: "Navigate", items: [{ label: "All resource groups", onSelect: () => go({ name: "resource-groups" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else if (resourceScope === "storage") {
    navTitle = STORAGE_ACCOUNT;
    const page = view.name === "resource" ? view.page : "iam";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => openResource("storage", "overview") },
          { label: "Activity log" },
          { label: "Tags" },
          { label: "Diagnose and solve problems" },
          { label: "Access control (IAM)", active: page === "iam", onSelect: () => openResource("storage", "iam") },
          { label: "Data migration" },
          { label: "Storage browser" },
        ],
      },
      { label: "Data storage", items: [{ label: "Containers" }, { label: "File shares" }, { label: "Queues" }, { label: "Tables" }] },
      { label: "Security + networking", items: [{ label: "Networking" }, { label: "Access keys" }, { label: "Shared access signature" }] },
      {
        label: "Navigate",
        items: [
          { label: RESOURCE_GROUP, onSelect: () => openResource("resourceGroup", "overview") },
          { label: "Home", onSelect: () => go({ name: "home" }) },
        ],
      },
    ];
  } else {
    navGroups = [
      {
        label: "Services",
        items: [
          { label: "Home", active: view.name === "home", onSelect: () => go({ name: "home" }) },
          { label: "Microsoft Entra ID", onSelect: () => go({ name: "entra", tab: "overview" }) },
          { label: "Resource groups", active: view.name === "resource-groups", onSelect: () => go({ name: "resource-groups" }) },
          { label: "All resources" },
          { label: "Storage accounts" },
          { label: "Subscriptions" },
          { label: "Virtual machines" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Monitor" }, { label: "Cost Management + Billing" }] },
    ];
  }

  let content: ReactNode;
  switch (view.name) {
    case "home":
      content = <HomeView go={go} />;
      break;
    case "entra":
      content = (
        <EntraOverviewView
          sim={sim}
          tab={view.tab}
          go={go}
          onTab={(tab) => state.setView({ name: "entra", tab })}
          onManage={() => setDialog({ kind: "security-defaults" })}
        />
      );
      break;
    case "entra-properties":
      content = <EntraPropertiesView sim={sim} go={go} onManage={() => setDialog({ kind: "security-defaults" })} />;
      break;
    case "users":
      content = <UsersView sim={sim} go={go} onDelete={(ids) => setDialog({ kind: "delete-users", ids })} />;
      break;
    case "create-user":
      content = (
        <CreateUserView
          sim={sim}
          go={go}
          onCreate={(input) => run(createUser(sim, input, nowIso()), `Successfully created user ${input.displayName.trim()}.`, { name: "users" })}
        />
      );
      break;
    case "user": {
      const user = findUser(sim, view.id);
      content = user ? (
        <UserView sim={sim} userId={user.id} go={go} onDelete={() => setDialog({ kind: "delete-users", ids: [user.id] })} />
      ) : (
        <Alert kind="error">The user no longer exists.</Alert>
      );
      break;
    }
    case "groups":
      content = <GroupsView sim={sim} go={go} />;
      break;
    case "new-group":
      content = (
        <NewGroupView
          sim={sim}
          go={go}
          onCreate={(input) => run(createGroup(sim, input, nowIso()), `Successfully created group ${input.name.trim()}.`, { name: "groups" })}
        />
      );
      break;
    case "group":
      content = group ? (
        <GroupView
          sim={sim}
          groupId={group.id}
          page={view.page}
          go={go}
          onAddMembers={() => setDialog({ kind: "add-members", group: group.id })}
          onRemoveMembers={(ids) => run(removeGroupMembers(sim, group.id, ids), `Removed ${ids.length} member${ids.length === 1 ? "" : "s"} from ${group.name}.`)}
          onDelete={() => setDialog({ kind: "delete-group", group: group.id })}
        />
      ) : (
        <Alert kind="error">The group no longer exists.</Alert>
      );
      break;
    case "resource-groups":
      content = <ResourceGroupsView go={go} />;
      break;
    case "resource":
      content =
        view.page === "overview" ? (
          view.scope === "resourceGroup" ? (
            <ResourceGroupOverview go={go} />
          ) : (
            <StorageOverview go={go} />
          )
        ) : (
          <AccessControlView
            key={view.scope}
            sim={sim}
            scope={view.scope}
            tab={view.iamTab}
            go={go}
            onTab={(iamTab) => state.setView({ ...view, iamTab })}
            onCheck={() => setDialog({ kind: "check-access", scope: view.scope })}
            onRemove={(ids) => setDialog({ kind: "remove-assignments", ids })}
          />
        );
      break;
    case "add-role":
      content = (
        <AddRoleAssignmentView
          sim={sim}
          scope={view.scope}
          go={go}
          onAssign={(input) => {
            const names = input.principalIds.map((id) => findPrincipal(sim, id)?.name ?? id).join(", ");
            return run(
              assignRole(sim, input, nowIso()),
              `Added role assignment. ${names} was added as ${input.role} for ${scopeName(view.scope)}.`,
              iamView(view.scope, "assignments"),
            );
          }}
        />
      );
      break;
  }

  const closeDialog = () => setDialog(null);

  return (
    <LabConsoleFrame
      labId="secure-account"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel="Microsoft Entra ID"
      productIcon={<ShieldGlyph width={14} height={14} />}
      navTitle={navTitle}
      regionLabel={resourceScope ? REGION : "Global"}
      navGroups={navGroups}
      resources={() => entraProjectResources(sim)}
    >
      {content}

      {dialog?.kind === "security-defaults" && (
        <SecurityDefaultsPanel
          enabled={sim.securityDefaults.enabled}
          onClose={closeDialog}
          onSave={(enabled, reason) => {
            const error = run(setSecurityDefaults(sim, enabled, reason), "Successfully saved security defaults.");
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "check-access" && (
        <CheckAccessPanel
          sim={sim}
          scope={dialog.scope}
          onClose={closeDialog}
          onCheck={(principalId) => {
            const result = recordCheckAccess(sim, principalId, dialog.scope, nowIso());
            if (result.ok) {
              setSim(result.state);
            }
          }}
        />
      )}
      {dialog?.kind === "remove-assignments" && (
        <ConfirmPanel
          title="Remove role assignments"
          confirmLabel="Yes"
          cancelLabel="No"
          onClose={closeDialog}
          onConfirm={() => {
            const error = run(removeAssignments(sim, dialog.ids), `Removed ${dialog.ids.length} role assignment${dialog.ids.length === 1 ? "" : "s"}.`);
            setDialog(null);
            if (error) {
              setFlash({ kind: "error", message: error });
            }
          }}
        >
          <p>Do you want to remove the selected role assignments? Members lose the access these roles give them at this scope.</p>
        </ConfirmPanel>
      )}
      {dialog?.kind === "add-members" && (
        <PickerPanel
          title="Add members"
          items={sim.users
            .filter((user) => !findGroup(sim, dialog.group)?.members.includes(user.id))
            .map((user) => ({ id: user.id, label: user.displayName, detail: user.upn }))}
          initial={[]}
          onClose={closeDialog}
          onSelect={(ids) => {
            const error = run(addGroupMembers(sim, dialog.group, ids), `Successfully added ${ids.length} member${ids.length === 1 ? "" : "s"} to the group.`);
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "delete-group" && (
        <ConfirmPanel
          title="Delete group"
          confirmLabel="Yes"
          cancelLabel="No"
          onClose={closeDialog}
          onConfirm={() => {
            const name = findGroup(sim, dialog.group)?.name;
            run(deleteGroup(sim, dialog.group), `Successfully deleted group ${name}.`, { name: "groups" });
            setDialog(null);
          }}
        >
          <p>Are you sure you want to delete {findGroup(sim, dialog.group)?.name}? Its members lose any access the group gives them.</p>
        </ConfirmPanel>
      )}
      {dialog?.kind === "delete-users" && (
        <ConfirmPanel
          title="Delete user"
          confirmLabel="OK"
          cancelLabel="Cancel"
          onClose={closeDialog}
          onConfirm={() => {
            const error = run(deleteUsers(sim, dialog.ids), `Successfully deleted ${dialog.ids.length} user${dialog.ids.length === 1 ? "" : "s"}.`, { name: "users" });
            setDialog(null);
            if (error) {
              setFlash({ kind: "error", message: error });
            }
          }}
        >
          <p>
            Delete {dialog.ids.map((id) => findUser(sim, id)?.displayName).join(", ")}? Deleted users stay in Deleted users for 30 days, then
            they&apos;re removed for good.
          </p>
        </ConfirmPanel>
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Shared pieces                                                          */
/* ---------------------------------------------------------------------- */

/** A command with a dropdown, like "+ New user" or "+ Add". */
function CommandMenu({ label, items }: { label: string; items: Array<{ label: string; onClick?: () => void }> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-[#142d4e] hover:bg-[#edf3ff] hover:text-[#1d42b0]"
      >
        {label}
        <ChevronDownIcon width={14} height={14} />
      </button>
      {open && (
        <div role="menu" aria-label={label} className="absolute left-0 top-full z-20 mt-1 min-w-[220px] rounded-lg border border-[#d7e2f2] bg-white py-1 shadow-lg">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={!item.onClick}
              title={item.onClick ? undefined : "Not part of this lab"}
              onClick={() => {
                setOpen(false);
                item.onClick?.();
              }}
              className="block w-full px-3 py-1.5 text-left text-[13px] text-[#142d4e] hover:bg-[#edf3ff] disabled:cursor-not-allowed disabled:text-[#a7b2c2] disabled:hover:bg-transparent"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const refresh = <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />;

/** A side panel to search and pick users, groups or principals. */
function PickerPanel({
  title,
  items,
  initial,
  onClose,
  onSelect,
  emptyText = "No results found.",
}: {
  title: string;
  items: Array<{ id: string; label: string; detail: string }>;
  initial: string[];
  onClose: () => void;
  onSelect: (ids: string[]) => string | null | void;
  emptyText?: string;
}) {
  const [term, setTerm] = useState("");
  const [chosen, setChosen] = useState<string[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const search = term.trim().toLowerCase();
  const visible = items.filter((item) => `${item.label} ${item.detail}`.toLowerCase().includes(search));

  return (
    <Modal
      title={title}
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(onSelect(chosen) ?? null)}>
            Select
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-3">
        <input
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          aria-label="Search by name or email address"
          placeholder="Search"
          className={inputClass}
        />
        <ul className="space-y-2" aria-label="Search results">
          {visible.map((item) => (
            <li key={item.id} className="rounded-lg border border-[#e4ebf5] px-3 py-2">
              <Checkbox
                label={item.label}
                description={item.detail}
                checked={chosen.includes(item.id)}
                onChange={(on) => setChosen((current) => (on ? [...current, item.id] : current.filter((id) => id !== item.id)))}
              />
            </li>
          ))}
        </ul>
        {visible.length === 0 && <p className="text-[13px] text-[#536780]">{emptyText}</p>}
        <p className="text-[12.5px] font-semibold text-[#334a68]">Selected ({chosen.length})</p>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function ConfirmPanel({
  title,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{cancelLabel}</Button>
          <Button variant="primary" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-[13.5px] leading-6 text-[#334a68]">{children}</div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Home                                                                   */
/* ---------------------------------------------------------------------- */

function HomeView({ go }: { go: Go }) {
  const services: Array<{ label: string; icon: ReactNode; view: View | null }> = [
    { label: "Microsoft Entra ID", icon: <ShieldGlyph width={22} height={22} />, view: { name: "entra", tab: "overview" } },
    { label: "Resource groups", icon: <GridIcon width={22} height={22} />, view: { name: "resource-groups" } },
    { label: "Storage accounts", icon: <StorageGlyph width={22} height={22} />, view: null },
    { label: "Subscriptions", icon: <WalletGlyph width={22} height={22} />, view: null },
    { label: "Virtual machines", icon: <ServerGlyph width={22} height={22} />, view: null },
    { label: "Virtual networks", icon: <NetworkGlyph width={22} height={22} />, view: null },
  ];
  return (
    <div>
      <PageHeading title="Home" description={`Signed in as ${TENANT.name} administrator. Directory: ${TENANT.domain}.`} />
      <Card title="Azure services" className="mb-4">
        <div className="grid grid-cols-2 gap-3 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3 lg:grid-cols-6">
          {services.map((service) => (
            <button
              key={service.label}
              type="button"
              disabled={!service.view}
              title={service.view ? undefined : "Not part of this lab"}
              onClick={() => service.view && go(service.view)}
              className="flex flex-col items-center gap-2 rounded-lg px-2 py-3 text-center text-[12.5px] font-medium text-[#142d4e] hover:bg-[#edf3ff] disabled:cursor-not-allowed disabled:text-[#a7b2c2] disabled:hover:bg-transparent"
            >
              <span className={`grid size-11 place-items-center rounded-lg ${service.view ? "bg-[#2453d4] text-white" : "bg-[#eef2f7] text-[#a7b2c2]"}`}>
                {service.icon}
              </span>
              {service.label}
            </button>
          ))}
        </div>
      </Card>
      <Card title="Resources" description="Recent">
        <div className="overflow-x-auto border-t border-[#eef2f7]">
          <table aria-label="Recent resources" className="w-full min-w-[480px] text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                <th scope="col" className="px-5 py-2">Name</th>
                <th scope="col" className="px-3 py-2">Type</th>
                <th scope="col" className="px-3 py-2">Last viewed</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-[#eef2f7]">
                <td className="px-5 py-2.5">
                  <RowLink onClick={() => go({ name: "resource", scope: "resourceGroup", page: "overview", iamTab: "check" })}>{RESOURCE_GROUP}</RowLink>
                </td>
                <td className="px-3 py-2.5 text-[#334a68]">Resource group</td>
                <td className="px-3 py-2.5 text-[#334a68]">1 day ago</td>
              </tr>
              <tr>
                <td className="px-5 py-2.5">
                  <RowLink onClick={() => go({ name: "resource", scope: "storage", page: "overview", iamTab: "check" })}>{STORAGE_ACCOUNT}</RowLink>
                </td>
                <td className="px-3 py-2.5 text-[#334a68]">Storage account</td>
                <td className="px-3 py-2.5 text-[#334a68]">1 day ago</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Tenant overview, properties and security defaults                      */
/* ---------------------------------------------------------------------- */

function tenantItems() {
  return [
    { label: "Name", value: TENANT.name },
    { label: "Country or region", value: TENANT.country },
    { label: "Data location", value: TENANT.dataLocation },
    { label: "Notification language", value: TENANT.notificationLanguage },
    { label: "Tenant ID", value: <span className="font-mono text-[12.5px]">{TENANT.id}</span> },
    { label: "Primary domain", value: TENANT.domain },
  ];
}

function SecurityDefaultsSection({ enabled, onManage }: { enabled: boolean; onManage: () => void }) {
  return (
    <Card title="Security defaults" className="mb-4">
      <div className="space-y-2 border-t border-[#eef2f7] px-5 py-4 text-[13px] leading-5 text-[#334a68]">
        <p>
          Security defaults are basic identity security settings recommended by Microsoft. When they&apos;re on, they&apos;re enforced for
          everyone in the organization.
        </p>
        {enabled ? (
          <StatusIndicator tone="ok">Security defaults are enabled.</StatusIndicator>
        ) : (
          <>
            <StatusIndicator tone="error">Security defaults are disabled.</StatusIndicator>
            <p className="text-[12.5px] text-[#536780]">
              This tenant was created with security defaults turned off, so nobody is asked for multifactor authentication yet.
            </p>
          </>
        )}
        <div>
          <Button variant="link" onClick={onManage}>
            Manage security defaults
          </Button>
        </div>
      </div>
    </Card>
  );
}

function EntraOverviewView({
  sim,
  tab,
  go,
  onTab,
  onManage,
}: {
  sim: EntraState;
  tab: "overview" | "properties";
  go: Go;
  onTab: (tab: "overview" | "properties") => void;
  onManage: () => void;
}) {
  return (
    <div>
      <ResourceHeader
        title={`${TENANT.name} | Overview`}
        subtitle="Microsoft Entra ID"
        icon={<ShieldGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), { label: TENANT.name }]}
      />
      <CommandBar>
        <Command label="+ Add" />
        <Command label="Manage tenants" />
        <Command label="What's new" />
        {refresh}
        <Command label="Got feedback?" />
      </CommandBar>
      <Tabs
        label="Overview tabs"
        active={tab}
        onChange={(id) => (id === "overview" || id === "properties") && onTab(id)}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "monitoring", label: "Monitoring", disabled: true },
          { id: "properties", label: "Properties" },
          { id: "recommendations", label: "Recommendations", disabled: true },
          { id: "tutorials", label: "Tutorials", disabled: true },
        ]}
      />
      {tab === "overview" ? (
        <>
          <DetailsCard
            title="Basic information"
            columns={2}
            items={[
              { label: "Name", value: TENANT.name },
              { label: "Users", value: sim.users.length },
              { label: "Tenant ID", value: <span className="font-mono text-[12.5px]">{TENANT.id}</span> },
              { label: "Groups", value: sim.groups.length },
              { label: "Primary domain", value: TENANT.domain },
              { label: "Applications", value: 0 },
              { label: "License", value: TENANT.license },
              { label: "Devices", value: 0 },
            ]}
          />
          <Card title="My feed">
            <div className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#334a68]">
              <p className="font-semibold">Sandbox Learner</p>
              <p className="text-[12.5px] text-[#536780]">Global Administrator and 1 other role</p>
            </div>
          </Card>
        </>
      ) : (
        <>
          <DetailsCard title="Tenant properties" columns={2} items={tenantItems()} />
          <SecurityDefaultsSection enabled={sim.securityDefaults.enabled} onManage={onManage} />
        </>
      )}
    </div>
  );
}

function EntraPropertiesView({ sim, go, onManage }: { sim: EntraState; go: Go; onManage: () => void }) {
  return (
    <div>
      <ResourceHeader
        title={`${TENANT.name} | Properties`}
        subtitle="Microsoft Entra ID"
        icon={<ShieldGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), tenantCrumb(go), { label: "Properties" }]}
      />
      <CommandBar>
        <Command label="Save" />
        <Command label="Discard" />
      </CommandBar>
      <DetailsCard
        title="Tenant properties"
        columns={2}
        items={[
          ...tenantItems(),
          { label: "Technical contact", value: ADMIN_UPN },
          { label: "Global privacy contact", value: "Not set" },
          { label: "Privacy statement URL", value: "Not set" },
        ]}
      />
      <Card title="Access management for Azure resources" className="mb-4">
        <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] leading-5 text-[#334a68]">
          Sandbox Learner can manage access to all Azure subscriptions and management groups in this tenant: <strong>No</strong>
        </p>
      </Card>
      <SecurityDefaultsSection enabled={sim.securityDefaults.enabled} onManage={onManage} />
    </div>
  );
}

function SecurityDefaultsPanel({
  enabled,
  onClose,
  onSave,
}: {
  enabled: boolean;
  onClose: () => void;
  onSave: (enabled: boolean, reason: DisableReason | null) => string | null;
}) {
  const [value, setValue] = useState(enabled ? "enabled" : "disabled");
  const [reason, setReason] = useState<DisableReason | null>(null);
  const [error, setError] = useState<string | null>(null);
  const turningOff = enabled && value === "disabled";

  return (
    <Modal
      title="Security defaults"
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(onSave(value === "enabled", reason))}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4 text-[13px] leading-5 text-[#334a68]">
        <p>
          Security defaults are a set of basic identity security mechanisms recommended by Microsoft. When enabled, they&apos;re
          enforced automatically, so administrators and users are better protected from common identity attacks.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Requires all users to register for multifactor authentication (MFA)</li>
          <li>Requires administrators to do multifactor authentication</li>
          <li>Requires users to do multifactor authentication when necessary</li>
          <li>Blocks legacy authentication protocols</li>
          <li>Protects privileged activities like access to the Azure portal</li>
        </ul>
        <Field id="security-defaults" label="Security defaults">
          <Select
            id="security-defaults"
            value={value}
            onChange={(next) => {
              setValue(next);
              setError(null);
            }}
            options={[
              { value: "enabled", label: "Enabled (recommended)" },
              { value: "disabled", label: "Disabled (not recommended)" },
            ]}
          />
        </Field>
        {turningOff && (
          <>
            <Alert kind="warning">Disabling security defaults removes the MFA requirement for everyone in your organization.</Alert>
            <fieldset>
              <legend className="text-[13px] font-semibold text-[#142d4e]">Reason for disabling</legend>
              <div className="mt-2 space-y-1.5">
                {DISABLE_REASONS.map((option) => (
                  <label key={option.value} className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="disable-reason"
                      checked={reason === option.value}
                      onChange={() => setReason(option.value)}
                      className="mt-0.5 size-4 accent-[#2453d4]"
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Users                                                                  */
/* ---------------------------------------------------------------------- */

function UsersView({ sim, go, onDelete }: { sim: EntraState; go: Go; onDelete: (ids: string[]) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const chosen = sim.users.filter((user) => selected.includes(user.upn));
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), tenantCrumb(go), { label: "Users" }]} />
      <PageHeading title="All users" description={`${TENANT.name} · Microsoft Entra ID`} />
      <CommandBar>
        <CommandMenu
          label="+ New user"
          items={[{ label: "Create new user", onClick: () => go({ name: "create-user" }) }, { label: "Invite external user" }]}
        />
        <Command label="Download users" />
        <Command label="Bulk operations" />
        {refresh}
        <Command label="Manage view" />
        <Command label="Delete" disabled={chosen.length === 0} onClick={() => onDelete(chosen.map((user) => user.id))} />
        <Command label="Per-user MFA" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Users"
        rows={sim.users}
        rowKey={(user) => user.upn}
        selectable
        multiSelect
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Search"
        minWidth={760}
        columns={[
          { header: "Display name", text: (user) => user.displayName, cell: (user) => <RowLink onClick={() => go({ name: "user", id: user.id })}>{user.displayName}</RowLink> },
          { header: "User principal name", text: (user) => user.upn, cell: (user) => user.upn },
          { header: "User type", cell: (user) => user.userType },
          { header: "On-premises sync enabled", cell: () => "No" },
          { header: "Identities", cell: () => TENANT.domain },
        ]}
      />
    </div>
  );
}

type UserTab = "basics" | "properties" | "assignments" | "review";

function CreateUserView({ sim, go, onCreate }: { sim: EntraState; go: Go; onCreate: (input: CreateUserInput) => string | null }) {
  const [tab, setTab] = useState<UserTab>("basics");
  const [input, setInput] = useState<CreateUserInput>({
    alias: "",
    domain: TENANT.domain,
    deriveMailNickname: true,
    mailNickname: "",
    displayName: "",
    autoPassword: true,
    password: "",
    accountEnabled: true,
    firstName: "",
    lastName: "",
    jobTitle: "",
    department: "",
    usageLocation: "",
    groups: [],
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [picking, setPicking] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateCreateUser(input);
  const valid = Object.keys(errors).length === 0;
  const update = (patch: Partial<CreateUserInput>) => {
    setInput((current) => ({ ...current, ...patch }));
    setSubmitError(null);
  };
  const cancel = () => go({ name: "users" });
  const err = (field: keyof typeof errors) => (showErrors ? (errors[field] ?? null) : null);
  const upn = `${input.alias.trim()}@${input.domain}`;
  const chosenGroups = input.groups.map((id) => findGroup(sim, id)).filter((group) => group !== undefined);

  return (
    <>
      <AzureCreateWizard
        title="Create new user"
        breadcrumbs={[homeCrumb(go), { label: "Users", onClick: cancel }, { label: "Create new user" }]}
        tabs={[
          { id: "basics", label: "Basics", enabled: true },
          { id: "properties", label: "Properties", enabled: true },
          { id: "assignments", label: "Assignments", enabled: true },
          { id: "review", label: "Review + create", enabled: true },
        ]}
        tab={tab}
        onTab={(next) => {
          if (next === "review") {
            setShowErrors(true);
          }
          setTab(next);
        }}
        valid={valid}
        onCreate={() => setSubmitError(onCreate(input))}
        onCancel={cancel}
      >
        <p className="text-[13px] text-[#536780]">Create a new internal user in your organization.</p>
        {tab === "basics" && (
          <FormSection title="Identity">
            <Field
              id="upn-alias"
              label="User principal name *"
              description="The name the user signs in with. For example, mia."
              error={err("alias")}
            >
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-[160px] flex-1">
                  <TextInput
                    id="upn-alias"
                    value={input.alias}
                    onChange={(event) => update({ alias: event.target.value })}
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={Boolean(err("alias"))}
                  />
                </div>
                <span aria-hidden="true">@</span>
                <select
                  aria-label="Domain"
                  className={`${inputClass} w-auto min-w-[220px] flex-1`}
                  value={input.domain}
                  onChange={(event) => update({ domain: event.target.value })}
                >
                  <option value={TENANT.domain}>{TENANT.domain}</option>
                </select>
              </div>
            </Field>
            <Field id="mail-nickname" label="Mail nickname *" error={err("mailNickname")}>
              <TextInput
                id="mail-nickname"
                value={input.deriveMailNickname ? input.alias : input.mailNickname}
                disabled={input.deriveMailNickname}
                onChange={(event) => update({ mailNickname: event.target.value })}
                autoComplete="off"
                className={`${inputClass} disabled:bg-[#f5f7fb] disabled:text-[#536780]`}
              />
              <div className="mt-2">
                <Checkbox
                  label="Derive from user principal name"
                  checked={input.deriveMailNickname}
                  onChange={(checked) => update({ deriveMailNickname: checked, mailNickname: checked ? "" : input.alias })}
                />
              </div>
            </Field>
            <Field id="display-name" label="Display name *" error={err("displayName")}>
              <TextInput
                id="display-name"
                value={input.displayName}
                onChange={(event) => update({ displayName: event.target.value })}
                autoComplete="off"
                aria-invalid={Boolean(err("displayName"))}
              />
            </Field>
            <Field id="password" label="Password *" error={err("password")}>
              <div className="flex items-center gap-2">
                <TextInput
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={input.autoPassword ? AUTO_PASSWORD : input.password}
                  readOnly={input.autoPassword}
                  onChange={(event) => update({ password: event.target.value })}
                  autoComplete="new-password"
                  aria-invalid={Boolean(err("password"))}
                />
                <Button aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}>
                  {showPassword ? "Hide" : "Show"}
                </Button>
              </div>
              <div className="mt-2">
                <Checkbox
                  label="Auto-generate password"
                  description="The user changes this password the first time they sign in."
                  checked={input.autoPassword}
                  onChange={(checked) => update({ autoPassword: checked })}
                />
              </div>
            </Field>
            <Checkbox
              label="Account enabled"
              description="When unchecked, the user can't sign in."
              checked={input.accountEnabled}
              onChange={(checked) => update({ accountEnabled: checked })}
            />
          </FormSection>
        )}
        {tab === "properties" && (
          <>
            <FormSection title="Identity">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="first-name" label="First name">
                  <TextInput id="first-name" value={input.firstName} onChange={(event) => update({ firstName: event.target.value })} />
                </Field>
                <Field id="last-name" label="Last name">
                  <TextInput id="last-name" value={input.lastName} onChange={(event) => update({ lastName: event.target.value })} />
                </Field>
              </div>
              <Field id="user-type" label="User type">
                <Select
                  id="user-type"
                  value="Member"
                  onChange={() => undefined}
                  options={[
                    { value: "Member", label: "Member" },
                    { value: "Guest", label: "Guest", disabled: true },
                  ]}
                />
              </Field>
            </FormSection>
            <FormSection title="Job information">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="job-title" label="Job title">
                  <TextInput id="job-title" value={input.jobTitle} onChange={(event) => update({ jobTitle: event.target.value })} />
                </Field>
                <Field id="department" label="Department">
                  <TextInput id="department" value={input.department} onChange={(event) => update({ department: event.target.value })} />
                </Field>
              </div>
            </FormSection>
            <FormSection title="Settings">
              <Field id="usage-location" label="Usage location" description="Needed before you can assign licenses.">
                <Select
                  id="usage-location"
                  value={input.usageLocation}
                  onChange={(usageLocation) => update({ usageLocation })}
                  options={[{ value: "", label: "Select a location" }, ...USAGE_LOCATIONS.map((value) => ({ value, label: value }))]}
                />
              </Field>
            </FormSection>
          </>
        )}
        {tab === "assignments" && (
          <Card title="Assignments" description="Add the user to groups, or assign Microsoft Entra roles.">
            <div className="flex flex-wrap gap-2 border-t border-[#eef2f7] px-5 py-3">
              <Button disabled title="Not part of this lab">
                + Add administrative unit
              </Button>
              <Button onClick={() => setPicking(true)}>+ Add group</Button>
              <Button disabled title="Not part of this lab">
                + Add role
              </Button>
            </div>
            {chosenGroups.length === 0 ? (
              <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#536780]">No assignments selected.</p>
            ) : (
              <ul className="divide-y divide-[#eef2f7] border-t border-[#eef2f7]">
                {chosenGroups.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[13px]">
                    <span>
                      {item.name} <span className="text-[#536780]">· Group</span>
                    </span>
                    <Button variant="link" onClick={() => update({ groups: input.groups.filter((id) => id !== item.id) })}>
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
        {tab === "review" && (
          <>
            <Card title="Basics">
              <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
                <KeyValue label="User principal name">{upn}</KeyValue>
                <KeyValue label="Display name">{input.displayName.trim() || "--"}</KeyValue>
                <KeyValue label="Mail nickname">{(input.deriveMailNickname ? input.alias : input.mailNickname).trim() || "--"}</KeyValue>
                <KeyValue label="Password">{input.autoPassword ? "Auto-generated" : "••••••••"}</KeyValue>
                <KeyValue label="Account enabled">{input.accountEnabled ? "Yes" : "No"}</KeyValue>
              </dl>
            </Card>
            <Card title="Properties">
              <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
                <KeyValue label="User type">Member</KeyValue>
                <KeyValue label="First name">{input.firstName || "--"}</KeyValue>
                <KeyValue label="Last name">{input.lastName || "--"}</KeyValue>
                <KeyValue label="Job title">{input.jobTitle || "--"}</KeyValue>
                <KeyValue label="Department">{input.department || "--"}</KeyValue>
                <KeyValue label="Usage location">{input.usageLocation || "--"}</KeyValue>
              </dl>
            </Card>
            <Card title="Assignments">
              <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#334a68]">
                {chosenGroups.length ? `Groups: ${chosenGroups.map((item) => item.name).join(", ")}` : "No assignments"}
              </p>
            </Card>
            {submitError && <Alert kind="error" title="Failed to create user">{submitError}</Alert>}
          </>
        )}
      </AzureCreateWizard>
      {picking && (
        <PickerPanel
          title="Add group"
          items={sim.groups.map((item) => ({ id: item.id, label: item.name, detail: `${item.type} group` }))}
          initial={input.groups}
          emptyText="No groups found. Create a group first, or add the user to one later."
          onClose={() => setPicking(false)}
          onSelect={(ids) => {
            update({ groups: ids });
            setPicking(false);
          }}
        />
      )}
    </>
  );
}

function UserView({ sim, userId, go, onDelete }: { sim: EntraState; userId: string; go: Go; onDelete: () => void }) {
  const user = findUser(sim, userId)!;
  const memberships = groupsOf(sim, user.id);
  return (
    <div>
      <ResourceHeader
        title={user.displayName}
        subtitle="User"
        icon={<ShieldGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), { label: "Users", onClick: () => go({ name: "users" }) }, { label: user.displayName }]}
      />
      <CommandBar>
        <Command label="Edit properties" />
        <Command label="Delete" onClick={onDelete} />
        {refresh}
        <Command label="Reset password" />
        <Command label="Revoke sessions" />
      </CommandBar>
      <Tabs
        label="User tabs"
        active="overview"
        onChange={() => undefined}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "monitoring", label: "Monitoring", disabled: true },
          { id: "properties", label: "Properties", disabled: true },
        ]}
      />
      <DetailsCard
        title="Basic info"
        columns={2}
        items={[
          { label: "User principal name", value: user.upn },
          { label: "Object ID", value: <span className="font-mono text-[12.5px]">{user.id}</span> },
          { label: "Created date time", value: formatDate(user.createdAt) },
          { label: "User type", value: user.userType },
          { label: "Account enabled", value: user.accountEnabled ? "Yes" : "No" },
          { label: "Identities", value: TENANT.domain },
          { label: "Job title", value: user.jobTitle || "--" },
          { label: "Usage location", value: user.usageLocation || "--" },
        ]}
      />
      <Card title="Group memberships" count={memberships.length}>
        {memberships.length === 0 ? (
          <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#536780]">This user isn&apos;t a member of any groups.</p>
        ) : (
          <ul className="divide-y divide-[#eef2f7] border-t border-[#eef2f7]">
            {memberships.map((item) => (
              <li key={item.id} className="flex items-center justify-between px-5 py-2.5 text-[13px]">
                <RowLink onClick={() => go({ name: "group", id: item.id, page: "overview" })}>{item.name}</RowLink>
                <span className="text-[#536780]">{item.type}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Groups                                                                 */
/* ---------------------------------------------------------------------- */

function GroupsView({ sim, go }: { sim: EntraState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), tenantCrumb(go), { label: "Groups" }]} />
      <PageHeading title="All groups" description={`${TENANT.name} · Microsoft Entra ID`} />
      <CommandBar>
        <Command label="New group" onClick={() => go({ name: "new-group" })} />
        <Command label="Download groups" />
        {refresh}
        <Command label="Manage view" />
        <Command label="Got feedback?" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Groups"
        rows={sim.groups}
        rowKey={(group) => group.id}
        filterPlaceholder="Search"
        minWidth={760}
        emptyTitle="No groups found"
        emptyBody="Groups let you manage access for many users at once."
        columns={[
          { header: "Name", text: (group) => group.name, cell: (group) => <RowLink onClick={() => go({ name: "group", id: group.id, page: "overview" })}>{group.name}</RowLink> },
          { header: "Object Id", cell: (group) => <span className="font-mono text-[12px]">{group.id}</span> },
          { header: "Group type", text: (group) => group.type, cell: (group) => group.type },
          { header: "Membership type", cell: () => "Assigned" },
          { header: "Email", cell: (group) => group.email ?? "" },
          { header: "Source", cell: () => "Cloud" },
        ]}
      />
    </div>
  );
}

function NewGroupView({ sim, go, onCreate }: { sim: EntraState; go: Go; onCreate: (input: NewGroupInput) => string | null }) {
  const [type, setType] = useState<GroupType>("Security");
  const [name, setName] = useState("");
  const [email, setEmail] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [rolesAssignable, setRolesAssignable] = useState(false);
  const [owners, setOwners] = useState<string[]>([]);
  const [members, setMembers] = useState<string[]>([]);
  const [picker, setPicker] = useState<"owners" | "members" | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input: NewGroupInput = { type, name, email: email ?? suggestGroupEmail(name), description, rolesAssignable, owners, members };
  const errors = validateNewGroup(sim, input);
  const cancel = () => go({ name: "groups" });
  const users = sim.users.map((user) => ({ id: user.id, label: user.displayName, detail: user.upn }));
  const selectedText = (ids: string[], noun: string) =>
    ids.length === 0 ? `No ${noun}s selected` : `${ids.length} ${noun}${ids.length === 1 ? "" : "s"} selected`;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setShowErrors(true);
        if (errors.name || errors.email) {
          return;
        }
        setError(onCreate(input));
      }}
    >
      <Breadcrumbs items={[homeCrumb(go), { label: "Groups", onClick: cancel }, { label: "New Group" }]} />
      <PageHeading title="New Group" />
      <Card>
        <div className="space-y-5 px-5 py-5">
          <Field id="group-type" label="Group type">
            <Select
              id="group-type"
              value={type}
              onChange={(value) => setType(value as GroupType)}
              options={[
                { value: "Security", label: "Security" },
                { value: "Microsoft 365", label: "Microsoft 365" },
              ]}
            />
          </Field>
          <Field id="group-name" label="Group name *" error={showErrors ? errors.name : null}>
            <TextInput
              id="group-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Enter the name of the group"
              autoComplete="off"
              aria-invalid={Boolean(showErrors && errors.name)}
            />
          </Field>
          {type === "Microsoft 365" && (
            <Field id="group-email" label="Group email address *" error={showErrors ? errors.email : null}>
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-[160px] flex-1">
                  <TextInput id="group-email" value={input.email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" />
                </div>
                <span className="text-[13px] text-[#536780]">@{TENANT.domain}</span>
              </div>
            </Field>
          )}
          <Field id="group-description" label="Group description">
            <TextInput
              id="group-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Enter a description for the group"
            />
          </Field>
          <Toggle
            label="Microsoft Entra roles can be assigned to the group"
            checked={rolesAssignable}
            onChange={setRolesAssignable}
            onLabel="Yes"
            offLabel="No"
          />
          <Field id="membership-type" label="Membership type">
            <Select
              id="membership-type"
              value="Assigned"
              onChange={() => undefined}
              options={[
                { value: "Assigned", label: "Assigned" },
                { value: "Dynamic User", label: "Dynamic User", disabled: true },
                { value: "Dynamic Device", label: "Dynamic Device", disabled: true },
              ]}
            />
          </Field>
          <div>
            <p className="text-[13px] font-semibold text-[#142d4e]">Owners</p>
            <Button variant="link" onClick={() => setPicker("owners")}>
              {selectedText(owners, "owner")}
            </Button>
          </div>
          <div>
            <p className="text-[13px] font-semibold text-[#142d4e]">Members</p>
            <Button variant="link" onClick={() => setPicker("members")}>
              {selectedText(members, "member")}
            </Button>
            {members.length > 0 && (
              <p className="text-[12.5px] text-[#536780]">{members.map((id) => findUser(sim, id)?.displayName).join(", ")}</p>
            )}
          </div>
        </div>
      </Card>
      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-5 flex gap-2">
        <Button type="submit" variant="primary">
          Create
        </Button>
      </div>
      {picker && (
        <PickerPanel
          title={picker === "owners" ? "Add owners" : "Add members"}
          items={users}
          initial={picker === "owners" ? owners : members}
          onClose={() => setPicker(null)}
          onSelect={(ids) => {
            if (picker === "owners") {
              setOwners(ids);
            } else {
              setMembers(ids);
            }
            setPicker(null);
          }}
        />
      )}
    </form>
  );
}

function GroupView({
  sim,
  groupId,
  page,
  go,
  onAddMembers,
  onRemoveMembers,
  onDelete,
}: {
  sim: EntraState;
  groupId: string;
  page: GroupPage;
  go: Go;
  onAddMembers: () => void;
  onRemoveMembers: (ids: string[]) => void;
  onDelete: () => void;
}) {
  const group = findGroup(sim, groupId)!;
  const [selected, setSelected] = useState<string[]>([]);
  const members = group.members.map((id) => findUser(sim, id)).filter((user) => user !== undefined);
  const pageTitle = page === "overview" ? "Overview" : page === "members" ? "Members" : "Azure role assignments";
  const header = (
    <ResourceHeader
      title={`${group.name} | ${pageTitle}`}
      subtitle="Group"
      icon={<ShieldGlyph width={20} height={20} />}
      crumbs={[homeCrumb(go), { label: "Groups", onClick: () => go({ name: "groups" }) }, { label: group.name }]}
    />
  );

  if (page === "members") {
    const chosen = members.filter((user) => selected.includes(user.upn));
    return (
      <div>
        {header}
        <CommandBar>
          <Command label="+ Add members" onClick={onAddMembers} />
          <Command
            label="Remove"
            disabled={chosen.length === 0}
            onClick={() => {
              onRemoveMembers(chosen.map((user) => user.id));
              setSelected([]);
            }}
          />
          {refresh}
          <Command label="Bulk operations" />
          <Command label="Columns" />
        </CommandBar>
        <DataTable
          variant="azure"
          label="Direct members"
          rows={members}
          rowKey={(user) => user.upn}
          selectable
          multiSelect
          selected={selected}
          onSelect={setSelected}
          filterPlaceholder="Search"
          emptyTitle="No members found"
          emptyBody="Add members to give them the group's access."
          columns={[
            { header: "Name", text: (user) => user.displayName, cell: (user) => user.displayName },
            { header: "Type", cell: () => "User" },
            { header: "Email", text: (user) => user.upn, cell: (user) => user.upn },
            { header: "User type", cell: (user) => user.userType },
          ]}
        />
      </div>
    );
  }

  if (page === "azure-roles") {
    const rows = sim.assignments.filter((assignment) => assignment.principalId === group.id);
    return (
      <div>
        {header}
        <DataTable
          variant="azure"
          label="Azure role assignments"
          rows={rows}
          rowKey={(assignment) => assignment.id}
          emptyTitle="No role assignments found"
          emptyBody="Assign roles from a resource's Access control (IAM) page."
          columns={[
            { header: "Role", cell: (assignment) => assignment.role },
            { header: "Resource Name", cell: (assignment) => scopeName(assignment.scope) },
            { header: "Resource Type", cell: (assignment) => scopeType(assignment.scope) },
            { header: "Assigned To", cell: () => group.name },
            { header: "Condition", cell: () => "None" },
          ]}
        />
      </div>
    );
  }

  return (
    <div>
      {header}
      <CommandBar>
        <Command label="Delete" onClick={onDelete} />
        {refresh}
        <Command label="Got feedback?" />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        columns={2}
        items={[
          { label: "Membership type", value: "Assigned" },
          { label: "Source", value: "Cloud" },
          { label: "Type", value: group.type },
          { label: "Object Id", value: <span className="font-mono text-[12.5px]">{group.id}</span> },
          { label: "Created on", value: formatDate(group.createdAt) },
          { label: "Microsoft Entra roles can be assigned", value: group.rolesAssignable ? "Yes" : "No" },
          { label: "Email", value: group.email ?? "--" },
          { label: "Description", value: group.description || "--" },
        ]}
      />
      <Card title="Members">
        <dl className="grid grid-cols-3 gap-4 border-t border-[#eef2f7] px-5 py-4">
          <KeyValue label="Direct members">{members.length}</KeyValue>
          <KeyValue label="Owners">{group.owners.length}</KeyValue>
          <KeyValue label="Group memberships">0</KeyValue>
        </dl>
        <div className="border-t border-[#eef2f7] px-5 py-3">
          <Button variant="link" onClick={() => go({ name: "group", id: group.id, page: "members" })}>
            View members
          </Button>
        </div>
      </Card>
    </div>
  );
}

const scopeType = (scope: ScopeKind) => (scope === "subscription" ? "Subscription" : scope === "resourceGroup" ? "Resource group" : "Storage account");

/* ---------------------------------------------------------------------- */
/* Resource groups and the storage account                                */
/* ---------------------------------------------------------------------- */

function ResourceGroupsView({ go }: { go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Resource groups" }]} />
      <PageHeading title="Resource groups" description={`${TENANT.name} (${TENANT.domain})`} />
      <CommandBar>
        <Command label="+ Create" />
        <Command label="Manage view" />
        {refresh}
        <Command label="Export to CSV" />
        <Command label="Assign tags" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Resource groups"
        rows={[{ name: RESOURCE_GROUP }]}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        columns={[
          {
            header: "Name",
            text: (row) => row.name,
            cell: (row) => <RowLink onClick={() => go({ name: "resource", scope: "resourceGroup", page: "overview", iamTab: "check" })}>{row.name}</RowLink>,
          },
          { header: "Subscription", cell: () => SUBSCRIPTION_NAME },
          { header: "Location", cell: () => REGION },
        ]}
      />
    </div>
  );
}

function ResourceGroupOverview({ go }: { go: Go }) {
  return (
    <div>
      <ResourceHeader title={RESOURCE_GROUP} subtitle="Resource group" icon={<GridIcon width={20} height={20} />} crumbs={[homeCrumb(go), { label: "Resource groups", onClick: () => go({ name: "resource-groups" }) }, { label: RESOURCE_GROUP }]} />
      <CommandBar>
        <Command label="+ Create" />
        <Command label="Manage view" />
        <Command label="Delete resource group" />
        {refresh}
        <Command label="Export to CSV" />
        <Command label="Move" />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        columns={2}
        items={[
          { label: "Subscription", value: SUBSCRIPTION_NAME },
          { label: "Deployments", value: "1 Succeeded" },
          { label: "Subscription ID", value: <span className="font-mono text-[12.5px]">{SUBSCRIPTION_ID}</span> },
          { label: "Location", value: REGION },
          { label: "Tags", value: "project : portfolio" },
        ]}
      />
      <Tabs
        label="Resource group tabs"
        active="resources"
        onChange={() => undefined}
        tabs={[
          { id: "resources", label: "Resources" },
          { id: "recommendations", label: "Recommendations", disabled: true },
        ]}
      />
      <DataTable
        variant="azure"
        label="Resources"
        rows={[{ name: STORAGE_ACCOUNT }]}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        columns={[
          {
            header: "Name",
            text: (row) => row.name,
            cell: (row) => <RowLink onClick={() => go({ name: "resource", scope: "storage", page: "overview", iamTab: "check" })}>{row.name}</RowLink>,
          },
          { header: "Type", cell: () => "Storage account" },
          { header: "Location", cell: () => REGION },
        ]}
      />
    </div>
  );
}

function StorageOverview({ go }: { go: Go }) {
  return (
    <div>
      <ResourceHeader title={STORAGE_ACCOUNT} subtitle="Storage account" crumbs={resourceCrumbs(go, "storage").slice(0, -1).concat({ label: STORAGE_ACCOUNT })} />
      <CommandBar>
        <Command label="Open in Explorer" />
        <Command label="Delete" />
        <Command label="Move" />
        {refresh}
        <Command label="Feedback" />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        columns={2}
        items={[
          {
            label: "Resource group",
            value: <RowLink onClick={() => go({ name: "resource", scope: "resourceGroup", page: "overview", iamTab: "check" })}>{RESOURCE_GROUP}</RowLink>,
          },
          { label: "Performance", value: "Standard" },
          { label: "Location", value: REGION },
          { label: "Replication", value: "Locally-redundant storage (LRS)" },
          { label: "Subscription", value: SUBSCRIPTION_NAME },
          { label: "Account kind", value: "StorageV2 (general purpose v2)" },
          { label: "Subscription ID", value: <span className="font-mono text-[12.5px]">{SUBSCRIPTION_ID}</span> },
          { label: "Disk state", value: "Available" },
        ]}
      />
      <Card title="Blob service">
        <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
          <KeyValue label="Containers">$web (website files: index.html, styles.css)</KeyValue>
          <KeyValue label="Static website">Enabled</KeyValue>
        </dl>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Access control (IAM)                                                   */
/* ---------------------------------------------------------------------- */

function AccessControlView({
  sim,
  scope,
  tab,
  go,
  onTab,
  onCheck,
  onRemove,
}: {
  sim: EntraState;
  scope: ResourceKind;
  tab: IamTab;
  go: Go;
  onTab: (tab: IamTab) => void;
  onCheck: () => void;
  onRemove: (ids: string[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const name = scopeName(scope);
  const rows = assignmentsAt(sim, scope);
  const chosen = selected.filter((id) => rows.some((row) => row.id === id && row.scope === scope));
  const addRole = () => go({ name: "add-role", scope });

  return (
    <div>
      <ResourceHeader
        title={`${name} | Access control (IAM)`}
        subtitle={scope === "resourceGroup" ? "Resource group" : "Storage account"}
        icon={scope === "resourceGroup" ? <GridIcon width={20} height={20} /> : undefined}
        crumbs={resourceCrumbs(go, scope)}
      />
      <CommandBar>
        <CommandMenu label="+ Add" items={[{ label: "Add role assignment", onClick: addRole }, { label: "Add co-administrator" }, { label: "Add custom role" }]} />
        <Command label="Download role assignments" />
        <Command label="Edit columns" />
        {refresh}
        <Command label="Remove" disabled={tab !== "assignments" || chosen.length === 0} onClick={() => onRemove(chosen)} />
        <Command label="Feedback" />
      </CommandBar>
      <Tabs
        label="Access control tabs"
        active={tab}
        onChange={(id) => id !== "classic" && onTab(id)}
        tabs={[
          { id: "check", label: "Check access" },
          { id: "assignments", label: "Role assignments" },
          { id: "roles", label: "Roles" },
          { id: "deny", label: "Deny assignments" },
          { id: "classic", label: "Classic administrators", disabled: true },
        ]}
      />

      {tab === "check" && (
        <div className="space-y-4">
          <Card title="My access" description="View my level of access to this resource.">
            <div className="border-t border-[#eef2f7] px-5 py-3">
              <Button disabled title="Not part of this lab">
                View my access
              </Button>
            </div>
          </Card>
          <Card title="Check access" description="Review the level of access a user, group, service principal, or managed identity has to this resource.">
            <div className="border-t border-[#eef2f7] px-5 py-3">
              <Button variant="primary" onClick={onCheck}>
                Check access
              </Button>
            </div>
          </Card>
          <div className="grid gap-4 md:grid-cols-3">
            <Card title="Grant access to this resource" description="Grant access to resources by assigning a role." headingLevel={3}>
              <div className="border-t border-[#eef2f7] px-5 py-3">
                <Button onClick={addRole}>Add role assignment</Button>
              </div>
            </Card>
            <Card title="View access to this resource" description="View the role assignments that grant access to this and other resources." headingLevel={3}>
              <div className="border-t border-[#eef2f7] px-5 py-3">
                <Button aria-label="View role assignments" onClick={() => onTab("assignments")}>
                  View
                </Button>
              </div>
            </Card>
            <Card title="View deny assignments" description="View the role assignments that have been denied access to specific actions at this scope." headingLevel={3}>
              <div className="border-t border-[#eef2f7] px-5 py-3">
                <Button aria-label="View deny assignments" onClick={() => onTab("deny")}>
                  View
                </Button>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "assignments" && (
        <RoleAssignmentsTable
          sim={sim}
          scope={scope}
          rows={rows}
          filter={filter}
          onFilter={setFilter}
          selected={chosen}
          onSelect={setSelected}
        />
      )}

      {tab === "roles" && (
        <DataTable
          variant="azure"
          label="Roles"
          rows={ROLES}
          rowKey={(role) => role.name}
          filterPlaceholder="Search by role name, description, permission, or ID"
          minWidth={760}
          columns={[
            { header: "Name", text: (role) => role.name, cell: (role) => <span className="font-medium text-[#142d4e]">{role.name}</span> },
            { header: "Description", text: (role) => role.description, cell: (role) => <span className="whitespace-normal">{role.description}</span>, className: "min-w-[280px]" },
            { header: "Type", cell: () => "BuiltInRole" },
            { header: "Category", cell: (role) => role.category },
          ]}
        />
      )}

      {tab === "deny" && (
        <Card title="Deny assignments" count={0} description="Deny assignments block users from doing specific actions, even if a role assignment grants them access.">
          <p className="border-t border-[#eef2f7] px-5 py-8 text-center text-[13px] text-[#536780]">No deny assignments found at this scope.</p>
        </Card>
      )}
    </div>
  );
}

function RoleAssignmentsTable({
  sim,
  scope,
  rows,
  filter,
  onFilter,
  selected,
  onSelect,
}: {
  sim: EntraState;
  scope: ResourceKind;
  rows: RoleAssignment[];
  filter: string;
  onFilter: (value: string) => void;
  selected: string[];
  onSelect: (ids: string[]) => void;
}) {
  const term = filter.trim().toLowerCase();
  const visible = rows.filter((row) => {
    const principal = findPrincipal(sim, row.principalId);
    return `${principal?.name} ${principal?.detail} ${row.role}`.toLowerCase().includes(term);
  });
  const roles = ROLES.map((role) => role.name).filter((name) => visible.some((row) => row.role === name));

  return (
    <div>
      <p className="mb-3 text-[12.5px] text-[#536780]">
        Number of role assignments for this subscription: {sim.assignments.length} / 4000
      </p>
      <div className="mb-3 max-w-sm">
        <input
          type="search"
          value={filter}
          onChange={(event) => onFilter(event.target.value)}
          aria-label="Search by name or email"
          placeholder="Search by name or email"
          className={inputClass}
        />
      </div>
      <p className="mb-2 text-[12.5px] text-[#536780]">
        Showing {visible.length} of {rows.length} records.
      </p>
      <div className="overflow-x-auto rounded-xl border border-[#d7e2f2] bg-white">
        <table aria-label="Role assignments" className="w-full min-w-[760px] text-left text-[13.5px]">
          <thead>
            <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
              <th scope="col" className="w-10 px-4 py-2">
                <span className="sr-only">Select</span>
              </th>
              {["Name", "Type", "Role", "Scope", "Condition"].map((heading) => (
                <th key={heading} scope="col" className="whitespace-nowrap px-3 py-2">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          {roles.map((role) => {
            const group = visible.filter((row) => row.role === role);
            return (
              <tbody key={role}>
                <tr className="border-b border-[#eef2f7] bg-[#f8fafd]">
                  <th scope="colgroup" colSpan={6} className="px-4 py-2 text-[13px] font-semibold text-[#142d4e]">
                    {role} ({group.length})
                  </th>
                </tr>
                {group.map((row) => {
                  const principal = findPrincipal(sim, row.principalId);
                  const inherited = row.scope !== scope;
                  return (
                    <tr key={row.id} className="border-b border-[#eef2f7]">
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${principal?.name} ${role}`}
                          disabled={inherited}
                          title={inherited ? "Inherited role assignments can only be removed at the scope where they were assigned." : undefined}
                          checked={selected.includes(row.id)}
                          onChange={(event) => onSelect(event.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id))}
                          className="size-4 accent-[#2453d4]"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-[#142d4e]">{principal?.name ?? "Identity not found"}</p>
                        <p className="text-[12px] text-[#536780]">{principal?.detail}</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{principal?.type}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{role}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">{scopeLabel(row.scope, scope)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#334a68]">None</td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
        {visible.length === 0 && <p className="px-5 py-8 text-center text-[13px] text-[#536780]">No role assignments found.</p>}
      </div>
    </div>
  );
}

type RoleTab = "role" | "members" | "review";

function AddRoleAssignmentView({
  sim,
  scope,
  go,
  onAssign,
}: {
  sim: EntraState;
  scope: ResourceKind;
  go: Go;
  onAssign: (input: { role: string; principalIds: string[]; scope: ScopeKind; description: string }) => string | null;
}) {
  const [tab, setTab] = useState<RoleTab>("role");
  const [roleTab, setRoleTab] = useState<"job" | "privileged">("job");
  const [role, setRole] = useState<string | null>(null);
  const [members, setMembers] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const order: RoleTab[] = ["role", "members", "review"];
  const index = order.indexOf(tab);
  const cancel = () => go(iamView(scope));
  const definition = role ? findRole(role) : undefined;

  function problem(target: RoleTab): string | null {
    if (order.indexOf(target) > 0 && !role) return "Select a role to continue.";
    if (target === "review" && members.length === 0) return "Select at least one member.";
    return null;
  }

  function goTo(target: RoleTab) {
    const issue = order.indexOf(target) > index ? problem(target) : null;
    setError(issue);
    if (!issue) {
      setTab(target);
      window.scrollTo?.({ top: 0 });
    }
  }

  return (
    <div>
      <Breadcrumbs items={[...resourceCrumbs(go, scope), { label: "Access control (IAM)", onClick: cancel }, { label: "Add role assignment" }]} />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">Add role assignment</h1>
      <div role="tablist" aria-label="Add role assignment" className="no-scrollbar mt-3 flex overflow-x-auto border-b border-[#d7e2f2]">
        {[
          { id: "role", label: "Role" },
          { id: "members", label: "Members" },
          { id: "conditions", label: "Conditions" },
          { id: "review", label: "Review + assign" },
        ].map((item) => {
          const enabled = item.id !== "conditions";
          const selected = item.id === tab;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-disabled={!enabled}
              title={enabled ? undefined : "Conditions aren't part of this lab"}
              onClick={() => enabled && goTo(item.id as RoleTab)}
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

      <div className="mt-4 space-y-4">
        {tab === "role" && (
          <>
            <p className="text-[13px] leading-5 text-[#334a68]">
              A role definition is a collection of permissions. You can use the built-in roles or you can create your own custom roles.
            </p>
            <Tabs
              label="Role type"
              active={roleTab}
              onChange={setRoleTab}
              tabs={[
                { id: "job", label: "Job function roles" },
                { id: "privileged", label: "Privileged administrator roles" },
              ]}
            />
            <p className="text-[12.5px] text-[#536780]">
              {roleTab === "job"
                ? "Grant access to Azure resources based on job function, such as the ability to create virtual machines."
                : "Grant privileged administrator access, such as the ability to assign roles to other users."}
            </p>
            {roleTab === "privileged" && (
              <Alert kind="info">
                Privileged administrator roles give broad access. Use a job function role whenever it covers what the person needs.
              </Alert>
            )}
            <DataTable
              key={roleTab}
              variant="azure"
              label={roleTab === "job" ? "Job function roles" : "Privileged administrator roles"}
              rows={ROLES.filter((item) => item.privileged === (roleTab === "privileged"))}
              rowKey={(item) => item.name}
              selectable
              selected={role ? [role] : []}
              onSelect={(keys) => setRole(keys[0] ?? null)}
              filterPlaceholder="Search by role name, description, permission, or ID"
              minWidth={760}
              columns={[
                { header: "Name", text: (item) => item.name, cell: (item) => <span className="font-medium text-[#142d4e]">{item.name}</span> },
                { header: "Description", text: (item) => item.description, cell: (item) => <span className="whitespace-normal">{item.description}</span>, className: "min-w-[280px]" },
                { header: "Type", cell: () => "BuiltInRole" },
                { header: "Category", text: (item) => item.category, cell: (item) => item.category },
                { header: "Details", cell: () => <span className="text-[#a7b2c2]">View</span> },
              ]}
            />
          </>
        )}

        {tab === "members" && (
          <Card>
            <div className="space-y-5 px-5 py-5">
              <KeyValue label="Selected role">{role}</KeyValue>
              <fieldset>
                <legend className="text-[13px] font-semibold text-[#142d4e]">Assign access to</legend>
                <div className="mt-1.5 space-y-1.5 text-[13px]">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="assign-to" checked readOnly className="size-4 accent-[#2453d4]" />
                    User, group, or service principal
                  </label>
                  <label className="flex items-center gap-2 text-[#a7b2c2]" title="Not part of this lab">
                    <input type="radio" name="assign-to" disabled className="size-4" />
                    Managed identity
                  </label>
                </div>
              </fieldset>
              <div>
                <p className="text-[13px] font-semibold text-[#142d4e]">Members</p>
                <Button variant="link" onClick={() => setPicking(true)}>
                  + Select members
                </Button>
                {members.length > 0 && (
                  <div className="mt-2 overflow-x-auto rounded-lg border border-[#d7e2f2]">
                    <table aria-label="Selected members" className="w-full min-w-[520px] text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                          <th scope="col" className="px-3 py-2">Name</th>
                          <th scope="col" className="px-3 py-2">Object ID</th>
                          <th scope="col" className="px-3 py-2">Type</th>
                          <th scope="col" className="px-3 py-2"><span className="sr-only">Remove</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {members.map((id) => {
                          const principal = findPrincipal(sim, id);
                          return (
                            <tr key={id} className="border-b border-[#eef2f7] last:border-b-0">
                              <td className="px-3 py-2">{principal?.name}</td>
                              <td className="px-3 py-2 font-mono text-[12px]">{id}</td>
                              <td className="px-3 py-2">{principal?.type}</td>
                              <td className="px-3 py-2">
                                <Button variant="link" aria-label={`Remove ${principal?.name}`} onClick={() => setMembers(members.filter((item) => item !== id))}>
                                  Remove
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <Field id="assignment-description" label="Description">
                <TextInput id="assignment-description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Optional" />
              </Field>
            </div>
          </Card>
        )}

        {tab === "review" && (
          <Card>
            <dl className="space-y-4 px-5 py-5">
              <KeyValue label="Role">{role}</KeyValue>
              <KeyValue label="Scope">
                <span className="break-all font-mono text-[12.5px]">{scopePath(scope)}</span>
              </KeyValue>
              <KeyValue label="Members">
                <span className="block space-y-1">
                  {members.map((id) => {
                    const principal = findPrincipal(sim, id);
                    return (
                      <span key={id} className="block">
                        {principal?.name} <span className="text-[#536780]">· {principal?.type} · </span>
                        <span className="font-mono text-[12px] text-[#536780]">{id}</span>
                      </span>
                    );
                  })}
                </span>
              </KeyValue>
              <KeyValue label="Description">{description.trim() || "No description"}</KeyValue>
              <KeyValue label="Condition">None</KeyValue>
            </dl>
            {definition?.privileged && (
              <div className="px-5 pb-4">
                <Alert kind="warning">{definition.name} is a privileged administrator role.</Alert>
              </div>
            )}
          </Card>
        )}

        {error && <Alert kind="error">{error}</Alert>}
      </div>

      <div className="sticky bottom-0 mt-5 flex flex-wrap gap-2 border-t border-[#d7e2f2] bg-[#f5f5f5] py-3">
        {tab === "review" ? (
          <Button
            key="assign"
            variant="primary"
            onClick={() => setError(onAssign({ role: role ?? "", principalIds: members, scope, description }))}
          >
            Review + assign
          </Button>
        ) : (
          <Button key="to-review" variant="primary" onClick={() => goTo("review")}>
            Review + assign
          </Button>
        )}
        <Button disabled={index === 0} onClick={() => goTo(order[index - 1])}>
          Previous
        </Button>
        <Button disabled={index === order.length - 1} onClick={() => goTo(order[index + 1])}>
          Next
        </Button>
        <Button variant="ghost" onClick={cancel}>
          Cancel
        </Button>
      </div>

      {picking && (
        <PickerPanel
          title="Select members"
          items={allPrincipals(sim).map((principal) => ({ id: principal.id, label: principal.name, detail: principal.detail }))}
          initial={members}
          onClose={() => setPicking(false)}
          onSelect={(ids) => {
            setMembers(ids);
            setError(null);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}

function CheckAccessPanel({
  sim,
  scope,
  onClose,
  onCheck,
}: {
  sim: EntraState;
  scope: ResourceKind;
  onClose: () => void;
  onCheck: (principalId: string) => void;
}) {
  const [term, setTerm] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const search = term.trim().toLowerCase();
  const results = search ? allPrincipals(sim).filter((item) => `${item.name} ${item.detail}`.toLowerCase().includes(search)) : [];
  const principal = chosen ? findPrincipal(sim, chosen) : undefined;
  const entries = principal ? accessFor(sim, principal.id, scope) : [];

  return (
    <Modal title={principal ? `${principal.name} assignments - ${scopeName(scope)}` : "Check access"} side onClose={onClose}>
      {!principal ? (
        <div className="space-y-4 text-[13px]">
          <fieldset>
            <legend className="font-semibold text-[#142d4e]">Find</legend>
            <div className="mt-1.5 space-y-1.5">
              <label className="flex items-center gap-2">
                <input type="radio" name="check-find" checked readOnly className="size-4 accent-[#2453d4]" />
                User, group, or service principal
              </label>
              <label className="flex items-center gap-2 text-[#a7b2c2]" title="Not part of this lab">
                <input type="radio" name="check-find" disabled className="size-4" />
                Managed identity
              </label>
            </div>
          </fieldset>
          <input
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            aria-label="Search by name or email address"
            placeholder="Search by name or email address"
            className={inputClass}
          />
          {!search && <p className="text-[#536780]">Type a name or email address to search.</p>}
          {search && results.length === 0 && <p className="text-[#536780]">No results found.</p>}
          <ul className="space-y-1" aria-label="Search results">
            {results.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setChosen(item.id);
                    onCheck(item.id);
                  }}
                  className="w-full rounded-lg border border-[#e4ebf5] px-3 py-2 text-left hover:border-[#2453d4] hover:bg-[#edf3ff]"
                >
                  <span className="block font-semibold text-[#142d4e]">{item.name}</span>
                  <span className="block text-[12px] text-[#536780]">{item.detail}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="space-y-4 text-[13px]">
          <Tabs
            label="Assignment type"
            active="current"
            onChange={() => undefined}
            tabs={[
              { id: "current", label: "Current role assignments" },
              { id: "eligible", label: "Eligible assignments", disabled: true },
            ]}
          />
          <section aria-labelledby="check-roles">
            <h3 id="check-roles" className="font-semibold text-[#142d4e]">
              Role assignments ({entries.length})
            </h3>
            {entries.length === 0 ? (
              <p className="mt-1 text-[#536780]">No role assignments found for {principal.name} at this scope.</p>
            ) : (
              <>
                <ul className="mt-1.5 space-y-1">
                  {entries.map((entry) => (
                    <li key={entry.assignment.id}>
                      <StatusPill tone="neutral">{`${entry.assignment.role} · ${entry.via}`}</StatusPill>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 overflow-x-auto rounded-lg border border-[#d7e2f2]">
                  <table aria-label="Check access role assignments" className="w-full min-w-[560px] text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[#d7e2f2] font-semibold text-[#334a68]">
                        <th scope="col" className="px-3 py-2">Role</th>
                        <th scope="col" className="px-3 py-2">Description</th>
                        <th scope="col" className="px-3 py-2">Scope</th>
                        <th scope="col" className="px-3 py-2">Group assignment</th>
                        <th scope="col" className="px-3 py-2">Condition</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entries.map((entry) => (
                        <tr key={entry.assignment.id} className="border-b border-[#eef2f7] last:border-b-0">
                          <td className="px-3 py-2 font-medium">{entry.assignment.role}</td>
                          <td className="px-3 py-2">{findRole(entry.assignment.role)?.description}</td>
                          <td className="px-3 py-2">{scopeLabel(entry.assignment.scope, scope)}</td>
                          <td className="px-3 py-2">{entry.group?.name ?? "--"}</td>
                          <td className="px-3 py-2">None</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
          <section aria-labelledby="check-deny">
            <h3 id="check-deny" className="font-semibold text-[#142d4e]">
              Deny assignments (0)
            </h3>
            <p className="mt-1 text-[#536780]">No deny assignments found.</p>
          </section>
          <Button
            variant="link"
            onClick={() => {
              setChosen(null);
              setTerm("");
            }}
          >
            Check another user or group
          </Button>
        </div>
      )}
    </Modal>
  );
}
