import { createInitialCicdState as f1 } from "@/lib/console/wave2/container-cicd-aws-sim";
import { createInitialCicdState as f2 } from "@/lib/console/wave2/container-cicd-azure-sim";
import { createInitialFilePipelineState as f3 } from "@/lib/console/wave2/file-pipeline-aws-sim";
import { createInitialFilePipelineState as f4 } from "@/lib/console/wave2/file-pipeline-azure-sim";
import { createInitialIncidentState as f5 } from "@/lib/console/wave2/incident-response-aws-sim";
import { createInitialIncidentState as f6 } from "@/lib/console/wave2/incident-response-azure-sim";
import { createInitialServerlessState as f7 } from "@/lib/console/wave2/serverless-api-aws-sim";
import { createInitialServerlessState as f8 } from "@/lib/console/wave2/serverless-api-azure-sim";
import { createInitialThreeTierState as f9 } from "@/lib/console/wave2/three-tier-app-aws-sim";
import { createInitialThreeTierState as f10 } from "@/lib/console/wave2/three-tier-app-azure-sim";
import { createInitialKubernetesMicroservicesAwsState as f11 } from "@/lib/console/wave3/kubernetes-microservices-aws-sim";
import { createInitialKubernetesMicroservicesAzureState as f12 } from "@/lib/console/wave3/kubernetes-microservices-azure-sim";
import { createInitialLandingZoneState as f13 } from "@/lib/console/wave3/landing-zone-aws-sim";
import { createInitialLandingZoneState as f14 } from "@/lib/console/wave3/landing-zone-azure-sim";
import { createInitialMultiRegionState as f15 } from "@/lib/console/wave3/multi-region-app-aws-sim";
import { createInitialMultiRegionState as f16 } from "@/lib/console/wave3/multi-region-app-azure-sim";
import { createInitialSagaState as f17 } from "@/lib/console/wave3/saga-orchestration-aws-sim";
import { createInitialSagaState as f18 } from "@/lib/console/wave3/saga-orchestration-azure-sim";
import { createInitialStreamingAnalyticsState as f19 } from "@/lib/console/wave3/streaming-analytics-aws-sim";
import { createInitialStreamingAnalyticsState as f20 } from "@/lib/console/wave3/streaming-analytics-azure-sim";
import { createInitialAsgState as f21 } from "@/lib/console/asg-sim";
import { createInitialBlobState as f22 } from "@/lib/console/blob-sim";
import { createInitialBudgetsState as f23 } from "@/lib/console/budgets-sim";
import { createInitialCosmosState as f24 } from "@/lib/console/cosmos-sim";
import { createInitialCostState as f25 } from "@/lib/console/cost-sim";
import { createInitialDynamoState as f26 } from "@/lib/console/dynamodb-sim";
import { createInitialEc2State as f27 } from "@/lib/console/ec2-sim";
import { createInitialEntraState as f28 } from "@/lib/console/entra-sim";
import { createInitialIamState as f29 } from "@/lib/console/iam-sim";
import { createInitialSimState as f30 } from "@/lib/console/s3-sim";
import { createInitialVmState as f31 } from "@/lib/console/vm-sim";
import { createInitialVmssState as f32 } from "@/lib/console/vmss-sim";
import { describe, expect, it } from "vitest";
import { SNAPSHOT_MAX_BYTES } from "./lab-snapshot";

const creators: Array<[string, () => unknown]> = [
  ["wave2/container-cicd-aws-sim", f1],
  ["wave2/container-cicd-azure-sim", f2],
  ["wave2/file-pipeline-aws-sim", f3],
  ["wave2/file-pipeline-azure-sim", f4],
  ["wave2/incident-response-aws-sim", f5],
  ["wave2/incident-response-azure-sim", f6],
  ["wave2/serverless-api-aws-sim", f7],
  ["wave2/serverless-api-azure-sim", f8],
  ["wave2/three-tier-app-aws-sim", f9],
  ["wave2/three-tier-app-azure-sim", f10],
  ["wave3/kubernetes-microservices-aws-sim", f11],
  ["wave3/kubernetes-microservices-azure-sim", f12],
  ["wave3/landing-zone-aws-sim", f13],
  ["wave3/landing-zone-azure-sim", f14],
  ["wave3/multi-region-app-aws-sim", f15],
  ["wave3/multi-region-app-azure-sim", f16],
  ["wave3/saga-orchestration-aws-sim", f17],
  ["wave3/saga-orchestration-azure-sim", f18],
  ["wave3/streaming-analytics-aws-sim", f19],
  ["wave3/streaming-analytics-azure-sim", f20],
  ["asg-sim", f21],
  ["blob-sim", f22],
  ["budgets-sim", f23],
  ["cosmos-sim", f24],
  ["cost-sim", f25],
  ["dynamodb-sim", f26],
  ["ec2-sim", f27],
  ["entra-sim", f28],
  ["iam-sim", f29],
  ["s3-sim", f30],
  ["vm-sim", f31],
  ["vmss-sim", f32],
];

describe("lab sim states", () => {
  it("covers all 32 lab consoles", () => {
    expect(creators).toHaveLength(32);
  });

  it.each(creators)("%s starts JSON-safe and under the snapshot limit", (_name, create) => {
    const state = create();
    const json = JSON.stringify(state);
    expect(JSON.parse(json)).toEqual(state);
    expect(json.length).toBeLessThan(SNAPSHOT_MAX_BYTES);
  });

  it("reports the largest initial size", () => {
    const sizes = creators.map(([name, create]) => [name, JSON.stringify(create()).length] as const);
    const [name, size] = sizes.reduce((best, item) => (item[1] > best[1] ? item : best));
    console.info(`Largest initial sim state: ${name} at ${size} bytes (limit ${SNAPSHOT_MAX_BYTES}).`);
    expect(size).toBeLessThan(SNAPSHOT_MAX_BYTES);
  });
});