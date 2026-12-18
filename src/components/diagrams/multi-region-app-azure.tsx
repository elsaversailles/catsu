import { Canvas, Connector, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AzureDiagram() {
  return (
    <Canvas
      width={340}
      height={526}
      title="Azure architecture in resource group rg-global-shop. Shoppers reach shop.example through Azure Front Door points of presence. Front Door balances HTTPS requests across an origin group with app-eastus in East US and app-westeurope in West Europe, both priority 1 with weight 100 and HTTPS health probes on /health every 30 seconds. The apps write to Cosmos DB with multi-region writes, Session consistency and Last Writer Wins conflict resolution, and keep assets in a GRS storage account with object replication. During a game day, the East US origin goes unhealthy and Front Door sends all traffic to West Europe with no lost orders."
    >
      <ServiceShape href="/icons/azure/browser.svg" cx={170} y={4} size={30} label="Shoppers" detail="shop.example" />
      <Connector d="M170 66 V96" />
      <GroupShape x={4} y={76} width={332} height={434} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="rg-global-shop" />

      <ServiceShape href="/icons/azure/front-door.svg" cx={170} y={100} size={32} label="Azure Front Door" detail="PoPs · HTTPS · /health 30s" />
      <GroupShape x={12} y={176} width={316} height={160} stroke="#8a8886" dashed iconStyle="inset" label="Origin group · og-shop" />
      <Connector d="M170 166 V204 H80 V238" />
      <Connector d="M170 166 V204 H252 V238" />

      <GroupShape x={24} y={210} width={144} height={112} stroke="#8a8886" dashed iconStyle="inset" label="East US" />
      <ServiceShape href="/icons/azure/app-services.svg" cx={80} y={240} size={28} label="app-eastus" detail="App Service · priority 1" />
      <GroupShape x={172} y={210} width={144} height={112} stroke="#8a8886" dashed iconStyle="inset" label="West Europe" />
      <ServiceShape href="/icons/azure/app-services.svg" cx={252} y={240} size={28} label="app-westeurope" detail="App Service · priority 1" />

      <Connector d="M80 300 V356" dashed />
      <Connector d="M252 300 V356" dashed />
      <ServiceShape href="/icons/azure/cosmos-db.svg" cx={80} y={360} size={30} label="Cosmos DB" detail="Global · multi-region writes" />
      <ServiceShape href="/icons/azure/storage-accounts.svg" cx={252} y={360} size={30} label="Storage account" detail="GRS · object replication" />
      <NoteShape x={18} y={438} width={140} height={52} tone="info" lines={["Cosmos DB", "Session consistency", "Last Writer Wins"]} />
      <NoteShape x={182} y={438} width={140} height={52} tone="info" lines={["Storage GRS", "Geo-redundant copy", "Paired Region"]} />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: shoppers reach an active-active shop through Azure Front Door, which balances East US and West Europe App Service origins backed by global Cosmos DB and GRS storage",
  Diagram: AzureDiagram,
  legend: [
    { tone: "ok", text: "Front Door sends each shopper to the nearest healthy origin, and both Regions serve traffic" },
    { tone: "blocked", text: "When the East US health probe fails, every request goes to West Europe with zero lost orders" },
    { tone: "setting", text: "Cosmos DB uses multi-region writes, Session consistency and Last Writer Wins; storage uses GRS" },
  ],
};