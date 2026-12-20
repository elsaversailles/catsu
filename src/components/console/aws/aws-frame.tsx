"use client";

/**
 * The AWS console frame, built with Cloudscape, AWS's open-source design
 * system (Apache-2.0): top navigation, side navigation, flash messages and
 * the app layout. The lab guide sits in the layout's tools panel. The lab
 * logic (write-up, tour, finishing) comes from useLabFrame in ../kit.
 */

import "@cloudscape-design/global-styles/index.css";
import AppLayout from "@cloudscape-design/components/app-layout";
import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Flashbar, { type FlashbarProps } from "@cloudscape-design/components/flashbar";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import SideNavigation, { type SideNavigationProps } from "@cloudscape-design/components/side-navigation";
import SpaceBetween from "@cloudscape-design/components/space-between";
import TopNavigation from "@cloudscape-design/components/top-navigation";
import { useState } from "react";
import { servicesFor, type CloudService } from "@/lib/cloud/services";
import type { NavGroup } from "../console-shell";
import { useLabFrame, type LabFrameProps } from "../kit";
import { CompletionView } from "../page-parts";
import { ServiceBadge } from "../service-picker";
import { AwsServiceSearch } from "./aws-search";

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** Side navigation links. Pages outside the lab get an #off- href, which globals.css greys out. */
function navItems(groups: NavGroup[]): { items: SideNavigationProps.Item[]; active?: string } {
  let active: string | undefined;
  const items = groups.flatMap((group): SideNavigationProps.Item[] => {
    const links = group.items.map((item): SideNavigationProps.Item => {
      const href = `#${item.onSelect ? "nav" : "off"}-${slug(group.label)}-${slug(item.label)}`;
      if (item.active) {
        active = href;
      }
      return { type: "link", text: item.label, href };
    });
    // A group without a label is a list of top-level links, like "EC2 Dashboard".
    return group.label ? [{ type: "section", text: group.label, defaultExpanded: true, items: links }] : links;
  });
  return { items, active };
}

function wideScreen() {
  return typeof window === "undefined" || !window.matchMedia || window.matchMedia("(min-width: 1280px)").matches;
}

/** Every service, by category, like the console's Services menu. */
function ServicesModal({
  services,
  allowed,
  onOpen,
  onClose,
}: {
  services: CloudService[];
  allowed: string[];
  onOpen: (service: CloudService) => void;
  onClose: () => void;
}) {
  const categories = [...new Set(services.map((service) => service.category))];
  return (
    <Modal visible size="large" header="All services" onDismiss={onClose}>
      <ColumnLayout columns={2} variant="text-grid">
        {categories.map((category) => (
          <SpaceBetween key={category} size="xs">
            <Box variant="h4">{category}</Box>
            {services
              .filter((service) => service.category === category)
              .map((service) => {
                const ok = allowed.includes(service.id);
                return (
                  <SpaceBetween key={service.id} direction="horizontal" size="xs" alignItems="center">
                    <ServiceBadge service={service} allowed={ok} size="sm" />
                    {ok ? (
                      <Link
                        onFollow={(event) => {
                          event.preventDefault();
                          onOpen(service);
                          onClose();
                        }}
                        href="#"
                      >
                        {service.name}
                      </Link>
                    ) : (
                      <Box color="text-status-inactive">{service.name}</Box>
                    )}
                    {!ok && <Badge>Not in this lab</Badge>}
                  </SpaceBetween>
                );
              })}
          </SpaceBetween>
        ))}
      </ColumnLayout>
    </Modal>
  );
}

export function AwsConsoleFrame<View>(props: LabFrameProps<View>) {
  const { labId, console: state, navTitle, regionLabel, navGroups, children } = props;
  const { lab, cloud, finished, onHome, guide } = useLabFrame(props);
  const exitLab = cloud?.exitLab;
  // On narrow screens the tools panel covers the page, so it starts closed.
  // The console only renders in the browser (the lab comes from ?lab=), so this can read the viewport.
  const [toolsOpen, setToolsOpen] = useState(wideScreen);
  const [servicesOpen, setServicesOpen] = useState(false);

  const services = servicesFor("aws");
  const allowed = cloud?.script.services ?? [];
  const showNav = !finished && !onHome && navGroups.length > 0;
  const nav = navItems(navGroups);

  const flashItems: FlashbarProps.MessageDefinition[] = [];
  if (cloud?.notice && !finished) {
    flashItems.push({
      id: "notice",
      type: "warning",
      ariaRole: "alert",
      content: cloud.notice,
      dismissible: true,
      dismissLabel: "Dismiss",
      onDismiss: cloud.clearNotice,
    });
  }
  if (state.flash && !onHome && !finished) {
    const { kind, message } = state.flash;
    flashItems.push({
      id: "flash",
      type: kind,
      ariaRole: kind === "success" || kind === "info" ? "status" : "alert",
      content: message,
      dismissible: true,
      dismissLabel: "Dismiss",
      onDismiss: () => state.setFlash(null),
    });
  }

  return (
    <div className="aws-console">
      <div id="aws-top-nav" data-aws-top="" className="sticky top-0 z-[1002]">
        <TopNavigation
          identity={{
            href: "#",
            title: "Cloud Sim",
            logo: { src: "/tutorials-dojo-mark.png", alt: "Tutorials Dojo" },
            onFollow: (event) => {
              event.preventDefault();
              cloud?.goHome();
            },
          }}
          search={
            cloud ? <AwsServiceSearch allowed={allowed} onOpen={cloud.openService} /> : undefined
          }
          utilities={[
            {
              type: "button",
              iconName: "grid-view",
              text: "Services",
              ariaLabel: "Services",
              onClick: () => setServicesOpen(true),
            },
            {
              type: "menu-dropdown",
              text: "Simulated",
              iconName: "status-info",
              description: "This console is a simulation. Nothing here touches a real AWS account.",
              items: [{ id: "about", text: "No real resources are created or billed", disabled: true }],
            },
            {
              type: "menu-dropdown",
              text: regionLabel,
              description: "Region",
              items: [{ id: "regions", text: "Other Regions aren't part of this lab", disabled: true }],
            },
            {
              type: "menu-dropdown",
              text: "Sandbox learner",
              description: "Account 1234-5678-9012 (simulated)",
              iconName: "user-profile",
              items: [{ id: "account", text: "Account settings aren't part of this lab", disabled: true }],
            },
            {
              type: "button",
              text: "Exit lab",
              ariaLabel: `Exit lab and return to Lab ${lab.number}`,
              href: `/labs/${labId}`,
              // Replace the console in the history instead of adding to it. Modified clicks still open a new tab.
              onFollow: (event) => {
                if (exitLab) {
                  event.preventDefault();
                  exitLab(`/labs/${labId}`);
                }
              },
            },
          ]}
          i18nStrings={{ overflowMenuTriggerText: "More", overflowMenuTitleText: "All" }}
        />
      </div>

      <AppLayout
        headerSelector="#aws-top-nav"
        ariaLabels={{
          navigation: `${navTitle} navigation`,
          navigationToggle: "Open service navigation",
          navigationClose: "Close service navigation",
          tools: "Lab guide panel",
          toolsToggle: "Open lab guide",
          toolsClose: "Close lab guide",
          notifications: "Notifications",
        }}
        navigationHide={!showNav}
        navigation={
          showNav ? (
            <div data-tour="service-nav" className="aws-nav">
              <SideNavigation
                header={{ text: navTitle, href: "#" }}
                activeHref={nav.active}
                items={nav.items}
                onFollow={(event) => {
                  event.preventDefault();
                  const href = event.detail.href;
                  for (const group of navGroups) {
                    for (const item of group.items) {
                      if (href === `#nav-${slug(group.label)}-${slug(item.label)}`) {
                        item.onSelect?.();
                      }
                    }
                  }
                }}
              />
            </div>
          ) : undefined
        }
        notifications={flashItems.length > 0 ? <Flashbar items={flashItems} /> : undefined}
        toolsOpen={toolsOpen}
        onToolsChange={({ detail }) => setToolsOpen(detail.open)}
        toolsWidth={360}
        tools={
          <aside
            aria-label="Lab guide"
            data-tour="lab-guide"
            // On a phone the panel covers the page: close it when the learner asks to be shown where to go.
            onClickCapture={(event) => {
              const button = (event.target as HTMLElement).closest("button");
              if (button && /^Show me/.test(button.textContent?.trim() ?? "") && !wideScreen()) {
                setToolsOpen(false);
              }
            }}
          >
            {guide}
          </aside>
        }
        content={
          finished ? (
            <CompletionView project={finished} />
          ) : (
            <>
              {onHome && cloud?.home}
              {/* Hidden, not unmounted, while Home shows: the learner's work stays. */}
              <div hidden={onHome} data-capture="main">
                {children}
              </div>
            </>
          )
        }
      />

      {servicesOpen && cloud && (
        <ServicesModal services={services} allowed={allowed} onOpen={cloud.openService} onClose={() => setServicesOpen(false)} />
      )}
    </div>
  );
}
