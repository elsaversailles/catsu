import { Canvas, Connector, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AzureDiagram() {
  return (
    <Canvas
      width={340}
      height={584}
      title="Azure architecture in resource group rg-aks-shop. Shoppers reach the shop through the frontend of Application Gateway for Containers in the virtual network vnet-aks-shop. It forwards requests to the Istio external ingress gateway on the AKS cluster aks-shop. An Istio Gateway and VirtualService split checkout traffic by weight between the stable v1 subset and the v2 canary, defined in a DestinationRule. Checkout calls catalog. Network policies deny all ingress in the shop namespace except ingress to checkout and checkout to catalog on port 8080, and an HPA scales checkout from 2 to 10 pods at 60% CPU. The cluster pulls images from Azure Container Registry with an AcrPull managed identity and sends Container insights to Azure Monitor."
    >
      <ServiceShape href="/icons/azure/browser.svg" cx={170} y={4} size={30} label="Shoppers" detail="HTTP to the frontend URL" />
      <Connector d="M170 70 V118" />
      <GroupShape x={4} y={80} width={332} height={496} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="rg-aks-shop" />
      <GroupShape x={12} y={100} width={316} height={370} stroke="#8a8886" icon="/icons/azure/virtual-networks.svg" iconStyle="inset" label="vnet-aks-shop" />
      <ServiceShape href="/icons/azure/application-gateways.svg" cx={170} y={122} size={30} label="App Gateway for Containers" detail="agc-shop · frontend fe-shop" />
      <Connector d="M170 186 V230" />
      <GroupShape x={20} y={208} width={300} height={252} stroke="#8a8886" dashed icon="/icons/azure/aks.svg" iconStyle="inset" label="aks-shop (AKS)" />
      <NoteShape x={95} y={232} width={150} height={40} tone="info" lines={["Istio ingress gateway", "aks-istio-ingress"]} />
      <Connector d="M170 272 V290" />
      <NoteShape x={70} y={292} width={200} height={40} tone="info" lines={["VirtualService checkout", "v1 90% · v2 10% (canary)"]} />
      <Connector d="M110 332 V340 H71 V350" />
      <Connector d="M170 332 V350" />
      <NoteShape x={28} y={352} width={86} height={40} tone="info" lines={["checkout v1", "stable · 2+ pods"]} />
      <NoteShape x={127} y={352} width={86} height={40} tone="info" lines={["checkout v2", "canary subset"]} />
      <NoteShape x={226} y={352} width={86} height={40} tone="info" lines={["catalog", "v1 · 2 pods"]} />
      <Connector d="M71 392 V402 H269 V394" dashed />
      <Connector d="M170 392 V402" dashed arrow={false} />
      <NoteShape x={40} y={410} width={260} height={42} tone="warning" lines={["Network policies + HPA", "deny all · allow 8080 paths only", "checkout HPA 2-10 at 60% CPU"]} />
      <Connector d="M90 488 V462" dashed />
      <Connector d="M250 460 V486" dashed />
      <ServiceShape href="/icons/azure/container-registries.svg" cx={90} y={490} size={28} label="Container Registry" detail="AcrPull · tagged images" />
      <ServiceShape href="/icons/azure/monitor.svg" cx={250} y={490} size={28} label="Azure Monitor" detail="Container insights" />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label:
    "Architecture: shoppers reach AKS through Application Gateway for Containers and the Istio ingress gateway, where weighted routes split checkout between v1 and a v2 canary, with network policies, an HPA, ACR images and Azure Monitor",
  Diagram: AzureDiagram,
  legend: [
    { tone: "ok", text: "Istio sends most checkout traffic to v1 and a small share to the canary, then v2 is promoted to 100%" },
    { tone: "blocked", text: "Network policies deny every other pod-to-pod call, and a failing canary is rolled back automatically" },
    { tone: "setting", text: "3 Standard_D2s_v5 nodes, Azure CNI, managed identity with AcrPull, HPA 2-10 at 60% CPU" },
  ],
};
