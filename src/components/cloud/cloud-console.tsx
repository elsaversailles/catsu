"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, useRef, useState, type ComponentType } from "react";
import { CloudContext, type CloudContextValue } from "@/components/console/cloud-context";
import { servicesFor, type CloudService } from "@/lib/cloud/services";
import { LABS, PROVIDER_NAMES } from "@/lib/labs/catalog";
import { consoleHref, getLabScript } from "@/lib/labs/scripts";
import type { LabId, Provider } from "@/lib/labs/types";
import { AwsHome } from "./aws-home";
import { AzureHome } from "./azure-home";

function Loading() {
  return (
    <div aria-busy="true" className="space-y-3">
      <div className="h-8 w-56 animate-pulse rounded bg-[#e3eafb]" />
      <div className="h-48 animate-pulse rounded-xl bg-[#e3eafb]" />
    </div>
  );
}

const load = (loader: () => Promise<ComponentType>) => dynamic(loader, { loading: Loading });

/** Each lab's service console, loaded only when its lab opens. */
const LAB_CONSOLES: Record<LabId, Record<Provider, ComponentType>> = {
  "static-website": {
    aws: load(() => import("@/components/console/s3-console").then((m) => m.S3Console)),
    azure: load(() => import("@/components/console/blob-console").then((m) => m.BlobConsole)),
  },
  "secure-account": {
    aws: load(() => import("@/components/console/iam-console").then((m) => m.IamConsole)),
    azure: load(() => import("@/components/console/entra-console").then((m) => m.EntraConsole)),
  },
  "budget-alerts": {
    aws: load(() => import("@/components/console/billing-console").then((m) => m.BillingConsole)),
    azure: load(() => import("@/components/console/cost-console").then((m) => m.CostConsole)),
  },
  "nosql-database": {
    aws: load(() => import("@/components/console/dynamodb-console").then((m) => m.DynamoDbConsole)),
    azure: load(() => import("@/components/console/cosmos-console").then((m) => m.CosmosConsole)),
  },
  "virtual-server": {
    aws: load(() => import("@/components/console/ec2-console").then((m) => m.Ec2Console)),
    azure: load(() => import("@/components/console/vm-console").then((m) => m.VmConsole)),
  },
  "high-availability": {
    aws: load(() => import("@/components/console/asg-console").then((m) => m.AutoScalingConsole)),
    azure: load(() => import("@/components/console/vmss-console").then((m) => m.ScaleSetConsole)),
  },
  "serverless-api": {
    aws: load(() => import("@/components/console/wave2/serverless-api-aws").then((m) => m.ServerlessApiAwsConsole)),
    azure: load(() => import("@/components/console/wave2/serverless-api-azure").then((m) => m.ServerlessApiAzureConsole)),
  },
  "file-pipeline": {
    aws: load(() => import("@/components/console/wave2/file-pipeline-aws").then((m) => m.FilePipelineAwsConsole)),
    azure: load(() => import("@/components/console/wave2/file-pipeline-azure").then((m) => m.FilePipelineAzureConsole)),
  },
  "three-tier-app": {
    aws: load(() => import("@/components/console/wave2/three-tier-app-aws").then((m) => m.ThreeTierAppAwsConsole)),
    azure: load(() => import("@/components/console/wave2/three-tier-app-azure").then((m) => m.ThreeTierAppAzureConsole)),
  },
  "container-cicd": {
    aws: load(() => import("@/components/console/wave2/container-cicd-aws").then((m) => m.ContainerCicdAwsConsole)),
    azure: load(() => import("@/components/console/wave2/container-cicd-azure").then((m) => m.ContainerCicdAzureConsole)),
  },
  "incident-response": {
    aws: load(() => import("@/components/console/wave2/incident-response-aws").then((m) => m.IncidentResponseAwsConsole)),
    azure: load(() => import("@/components/console/wave2/incident-response-azure").then((m) => m.IncidentResponseAzureConsole)),
  },
  "multi-region-app": {
    aws: load(() => import("@/components/console/wave3/multi-region-app-aws").then((m) => m.MultiRegionAppAwsConsole)),
    azure: load(() => import("@/components/console/wave3/multi-region-app-azure").then((m) => m.MultiRegionAppAzureConsole)),
  },
  "streaming-analytics": {
    aws: load(() => import("@/components/console/wave3/streaming-analytics-aws").then((m) => m.StreamingAnalyticsAwsConsole)),
    azure: load(() => import("@/components/console/wave3/streaming-analytics-azure").then((m) => m.StreamingAnalyticsAzureConsole)),
  },
  "kubernetes-microservices": {
    aws: load(() => import("@/components/console/wave3/kubernetes-microservices-aws").then((m) => m.KubernetesMicroservicesAwsConsole)),
    azure: load(() => import("@/components/console/wave3/kubernetes-microservices-azure").then((m) => m.KubernetesMicroservicesAzureConsole)),
  },
  "landing-zone": {
    aws: load(() => import("@/components/console/wave3/landing-zone-aws").then((m) => m.LandingZoneAwsConsole)),
    azure: load(() => import("@/components/console/wave3/landing-zone-azure").then((m) => m.LandingZoneAzureConsole)),
  },
  "saga-orchestration": {
    aws: load(() => import("@/components/console/wave3/saga-orchestration-aws").then((m) => m.SagaOrchestrationAwsConsole)),
    azure: load(() => import("@/components/console/wave3/saga-orchestration-azure").then((m) => m.SagaOrchestrationAzureConsole)),
  },
};

export function isLabId(value: string | null): value is LabId {
  return LABS.some((lab) => lab.id === value);
}

/**
 * One lab in the unified console. It starts on Home; the lab script decides
 * which services can be opened. Everything resets when the lab changes.
 */
export function CloudLab({
  labId,
  provider,
  tour = true,
  console: Console = LAB_CONSOLES[labId][provider],
}: {
  labId: LabId;
  provider: Provider;
  tour?: boolean;
  /** For tests: the service console to render. */
  console?: ComponentType;
}) {
  const script = getLabScript(labId, provider);
  const services = servicesFor(provider);
  const [place, setPlace] = useState<"home" | "service">("home");
  const [recent, setRecent] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const entryHandlers = useRef(new Set<(serviceId: string) => void>());

  const registerEntry = useCallback((handler: (serviceId: string) => void) => {
    entryHandlers.current.add(handler);
    return () => {
      entryHandlers.current.delete(handler);
    };
  }, []);

  const openService = useCallback(
    (service: CloudService) => {
      if (!script.services.includes(service.id)) {
        setNotice(`${service.name} isn't part of this lab. ${script.whereToGo}`);
        window.scrollTo?.({ top: 0 });
        return;
      }
      setNotice(null);
      entryHandlers.current.forEach((handler) => handler(service.id));
      setRecent((current) => [service.id, ...current.filter((id) => id !== service.id)]);
      setPlace("service");
      window.scrollTo?.({ top: 0 });
    },
    [script],
  );

  const goHome = useCallback(() => {
    setNotice(null);
    setPlace("home");
    window.scrollTo?.({ top: 0 });
  }, []);

  const home = useMemo(
    () =>
      provider === "aws" ? (
      <AwsHome services={services} allowed={script.services} recent={recent} onOpen={openService} />
    ) : (
      <AzureHome
        services={services}
        allowed={script.services}
        recent={recent}
        onOpen={openService}
        seedResources={script.seedResources}
      />
      ),
    [openService, provider, recent, script, services],
  );

  const value = useMemo<CloudContextValue>(
    () => ({
      labId,
      provider,
      script,
      currentService: services.find((service) => service.id === recent[0]) ?? null,
      place,
      registerEntry,
      openService,
      goHome,
      home,
      notice,
      clearNotice: () => setNotice(null),
      tour,
    }),
    [goHome, home, labId, notice, openService, place, provider, recent, registerEntry, script, services, tour],
  );

  return (
    <CloudContext.Provider value={value}>
      <Console />
    </CloudContext.Provider>
  );
}

function LabPicker({ provider }: { provider: Provider }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-[family-name:var(--font-inter)] text-[24px] font-bold">Choose a lab</h1>
      <p className="mt-2 text-[14px] text-[#4b607a]">
        This is the simulated {PROVIDER_NAMES[provider]} console. Pick the lab you want to run in it.
      </p>
      <ul className="mt-6 space-y-2">
        {LABS.map((lab) => (
          <li key={lab.id}>
            <Link
              href={consoleHref(lab.id, provider)}
              className="block rounded-xl border border-[#d7e2f2] bg-white px-4 py-3 hover:border-[#2453d4]"
            >
              <span className="text-[12px] font-semibold text-[#2453d4]">Lab {lab.number}</span>
              <span className="block text-[15px] font-semibold">{lab.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

/** `/console/aws` and `/console/azure`. The lab comes from `?lab=`. */
export function CloudConsole({ provider }: { provider: Provider }) {
  const lab = useSearchParams().get("lab");
  if (!isLabId(lab)) {
    return <LabPicker provider={provider} />;
  }
  return <CloudLab key={lab} labId={lab} provider={provider} />;
}
