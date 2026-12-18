import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

/** A worker node: Lucidchart draws it as a dashed box without an icon. */
function NodeBox({ x, y, width, height, label }: { x: number; y: number; width: number; height: number; label: string }) {
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill="none" stroke="#00a4a6" strokeWidth={1.25} strokeDasharray="5 3" />
      <text x={x + 7} y={y + 14} fontSize={10} fontWeight={600} fill="#007a7c">
        {label}
      </text>
    </g>
  );
}

function AwsDiagram() {
  return (
    <Canvas
      width={360}
      height={600}
      title="AWS architecture: users reach an internet-facing Application Load Balancer, which forwards to the App Mesh virtual gateway ingress-gw in the shop EKS cluster. App Mesh routes through the checkout virtual service and checkout-router to stable checkout v1 and canary checkout v2 pods, while checkout calls catalog through its virtual service. The pods run on two worker nodes in private subnets across two Availability Zones. ECR supplies the images and CloudWatch tracks CPU and canary error rates. Network policies allow only the gateway to checkout and checkout to catalog, and the HPA scales checkout from 2 to 10 replicas at 60 percent CPU."
    >
      <ServiceShape href="/icons/aws/users.svg" cx={48} y={4} size={32} label="Users" detail="shop.example.com" />
      <Connector d="M68 20 H148" />
      <ServiceShape href="/icons/aws/application-load-balancer.svg" cx={180} y={4} size={32} label="Internet-facing ALB" detail="ingress-gw" />

      <GroupShape x={4} y={76} width={352} height={516} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape x={12} y={100} width={336} height={488} stroke="#00a4a6" dashed icon="/icons/aws/group-region.svg" iconStyle="corner" label="Region · us-east-1" labelColor="#007a7c" />
      <GroupShape x={20} y={124} width={320} height={456} stroke="#8c4fff" icon="/icons/aws/group-vpc.svg" iconStyle="corner" label="VPC · 10.0.0.0/16 · 2 private subnets" labelColor="#6b21a8" />

      <Connector d="M180 72 V170" />
      <ConnectorLabel x={188} y={116} text="gateway route /" />
      <ServiceShape href="/icons/aws/app-mesh.svg" cx={180} y={170} size={32} label="App Mesh · shop-mesh" detail="Virtual services and router" />

      <GroupShape x={30} y={150} width={300} height={320} stroke="#ed7100" dashed icon="/icons/aws/eks.svg" iconStyle="corner" label="Amazon EKS cluster · shop" labelColor="#b45309" />
      <NodeBox x={40} y={250} width={135} height={210} label="Node · us-east-1a" />
      <NodeBox x={185} y={250} width={135} height={210} label="Node · us-east-1b" />

      <Connector d="M165 238 H107 V286" />
      <ConnectorLabel x={112} y={282} text="90%" />
      <Connector d="M195 238 H252 V286" />
      <ConnectorLabel x={257} y={282} text="10%" />

      <ServiceShape href="/icons/aws/ecs-task.svg" cx={107} y={290} size={26} label="checkout v1" detail="stable" />
      <ServiceShape href="/icons/aws/ecs-task.svg" cx={252} y={290} size={26} label="checkout v2" detail="canary" />
      <Connector d="M107 352 V366" dashed />
      <Connector d="M252 352 V366" dashed />
      <ServiceShape href="/icons/aws/ecs-task.svg" cx={107} y={370} size={26} label="catalog" detail="v1 · pod 1" />
      <ServiceShape href="/icons/aws/ecs-task.svg" cx={252} y={370} size={26} label="catalog" detail="v1 · pod 2" />

      <ServiceShape href="/icons/aws/ecr.svg" cx={96} y={482} size={30} label="Amazon ECR" detail="catalog v1 · checkout v1/v2" />
      <Connector d="M96 482 V472" dashed />
      <ConnectorLabel x={104} y={479} text="pull images" />
      <NoteShape
        x={186}
        y={482}
        width={146}
        height={62}
        tone="info"
        lines={["CloudWatch · Container Insights", "HPA target 60% CPU", "Rollback above 2% errors"]}
      />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: an internet-facing ALB and App Mesh virtual gateway route to catalog and checkout on EKS, with ECR images, network policies, HPA and a guarded canary",
  Diagram: AwsDiagram,
  legend: [
    { tone: "ok", text: "Users reach the ALB and ingress-gw, then the checkout router sends 90% to v1 and 10% to the v2 canary; checkout calls catalog" },
    { tone: "blocked", text: "Network policies deny direct catalog-to-checkout calls, and a broken canary rolls back before v2 is promoted" },
    { tone: "setting", text: "Probes and CPU requests protect rollouts, while the HPA scales checkout from 2 to 10 replicas at 60% CPU" },
  ],
};