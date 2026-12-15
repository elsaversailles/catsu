"use client";

import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import type { ReactNode } from "react";
import { findService, type CloudService } from "@/lib/cloud/services";
import { ServiceBadge } from "@/components/console/service-picker";

export interface HomeProps {
  services: CloudService[];
  allowed: string[];
  /** Service ids the learner opened, most recent first. */
  recent: string[];
  onOpen: (service: CloudService) => void;
}

const NOT_IN_LAB = "Not part of this lab";

function Widget({ title, actions, footer, children }: { title: string; actions?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <Container
      fitHeight
      header={
        <Header variant="h2" info={<Link variant="info">Info</Link>} actions={actions}>
          {title}
        </Header>
      }
      footer={footer && <Box textAlign="center">{footer}</Box>}
    >
      {children}
    </Container>
  );
}

function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box textAlign="center" color="inherit" padding={{ vertical: "l" }}>
      <Box variant="strong">{title}</Box>
      <Box variant="p" color="text-body-secondary">
        {children}
      </Box>
    </Box>
  );
}

/** A link that opens a service, with its official icon in front. */
function ServiceLink({ service, onOpen }: { service: CloudService; onOpen: (service: CloudService) => void }) {
  return (
    <SpaceBetween direction="horizontal" size="xs" alignItems="center">
      <ServiceBadge service={service} allowed size="sm" />
      <Link
        href="#"
        onFollow={(event) => {
          event.preventDefault();
          onOpen(service);
        }}
      >
        {service.name}
      </Link>
    </SpaceBetween>
  );
}

/** Console Home for the AWS version of every lab, built with Cloudscape. */
export function AwsHome({ services, allowed, recent, onOpen }: HomeProps) {
  const labServices = allowed.map((id) => services.find((service) => service.id === id)).filter(Boolean) as CloudService[];
  const recentServices = recent.map((id) => services.find((service) => service.id === id)).filter(Boolean) as CloudService[];
  const billing = findService("aws", "billing")!;

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          info={<Link variant="info">Info</Link>}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button disabled disabledReason={NOT_IN_LAB}>
                Reset to default layout
              </Button>
              <Button variant="primary" iconName="add-plus" disabled disabledReason={NOT_IN_LAB}>
                Add widgets
              </Button>
            </SpaceBetween>
          }
        >
          Console Home
        </Header>
      }
    >
      <Grid
        gridDefinition={[
          { colspan: { default: 12, m: 4 } },
          { colspan: { default: 12, m: 4 } },
          { colspan: { default: 12, m: 4 } },
          { colspan: { default: 12, m: 8 } },
          { colspan: { default: 12, m: 4 } },
          { colspan: { default: 12, m: 4 } },
          { colspan: { default: 12, m: 8 } },
        ]}
      >
        <Widget title="Recently visited">
          {recentServices.length === 0 ? (
            <Empty title="No recently visited services">Services you open appear here, so you can get back to them.</Empty>
          ) : (
            <SpaceBetween size="s">
              {recentServices.map((service) => (
                <ServiceLink key={service.id} service={service} onOpen={onOpen} />
              ))}
            </SpaceBetween>
          )}
        </Widget>

        <Widget title="Get started">
          <SpaceBetween size="s">
            <Box color="text-body-secondary">The services this lab uses. Open one to begin.</Box>
            {labServices.map((service) => (
              // The tour spotlights this tile on small screens, where search is hidden.
              <div key={service.id} data-service-tile={service.id} style={{ position: "relative" }}>
                <SpaceBetween direction="horizontal" size="s" alignItems="center">
                  <ServiceBadge service={service} allowed />
                  <div>
                    <Button
                      variant="inline-link"
                      ariaLabel={service.name}
                      onClick={() => onOpen(service)}
                    >
                      {service.name}
                    </Button>
                    <Box variant="small" display="block">
                      {service.description}
                    </Box>
                  </div>
                </SpaceBetween>
              </div>
            ))}
          </SpaceBetween>
        </Widget>

        <Widget title="AWS Health" footer={<Box color="text-status-inactive">Go to AWS Health</Box>}>
          <ColumnLayout columns={3} variant="text-grid">
            {[
              ["Open issues", "0"],
              ["Scheduled changes", "0"],
              ["Other notifications", "0"],
            ].map(([label, value]) => (
              <div key={label}>
                <Box variant="awsui-key-label">{label}</Box>
                <Box variant="awsui-value-large">{value}</Box>
              </div>
            ))}
          </ColumnLayout>
        </Widget>

        <Widget title="Cost and usage" actions={<Button onClick={() => onOpen(billing)}>Go to Billing and Cost Management</Button>}>
          <SpaceBetween size="m">
            <ColumnLayout columns={4} variant="text-grid">
              {[
                ["Current month costs", "$0.00"],
                ["Forecasted month end costs", "$0.00"],
                ["Last month costs", "$0.00"],
                ["Savings opportunities", "None"],
              ].map(([label, value]) => (
                <div key={label}>
                  <Box variant="awsui-key-label">{label}</Box>
                  <Box variant="awsui-value-large">{value}</Box>
                </div>
              ))}
            </ColumnLayout>
            <Box variant="small">Simulated. A new sandbox account starts with no charges.</Box>
          </SpaceBetween>
        </Widget>

        <Widget title="Security" footer={<Box color="text-status-inactive">Go to Security Hub</Box>}>
          <Empty title="No findings">Security checks haven&apos;t found anything in this sandbox.</Empty>
        </Widget>

        <Widget title="Trusted Advisor" footer={<Box color="text-status-inactive">Go to Trusted Advisor</Box>}>
          <Empty title="No recommendations">Recommendations appear once the account has resources to review.</Empty>
        </Widget>

        <Widget
          title="Learn with Tutorials Dojo"
          footer={
            <Link href="https://tutorialsdojo.com/" external>
              Browse certification practice tests
            </Link>
          }
        >
          <ColumnLayout columns={2}>
            {[
              ["AWS Certified Cloud Practitioner", "Practice exams and cheat sheets for CLF-C02."],
              ["Hands-on labs", "Each lab here becomes a project page in your portfolio."],
            ].map(([title, body]) => (
              <div key={title}>
                <Box variant="h4">{title}</Box>
                <Box variant="p" color="text-body-secondary">
                  {body}
                </Box>
              </div>
            ))}
          </ColumnLayout>
        </Widget>
      </Grid>
    </ContentLayout>
  );
}
