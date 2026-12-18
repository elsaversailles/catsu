import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AzureDiagram() {
  return (
    <Canvas
      height={400}
      title="Azure architecture: a client calls the Products API in Azure API Management on the Consumption tier with a subscription key. API Management forwards each request to HTTP-triggered functions in a Function App. The functions sign in with a system-assigned managed identity that has the Cosmos DB Built-in Data Contributor role, and read and write items in the products container of the ShopDB database in a serverless Azure Cosmos DB account, partitioned by /category. Everything is in the resource group rg-products-api."
    >
      <ServiceShape href="/icons/azure/browser.svg" cx={150} y={4} size={36} label="Client" detail="Shop website or app" />
      <Connector d="M150 76 V112" />
      <GroupShape x={4} y={86} width={292} height={310} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="Resource group · rg-products-api" />
      <ServiceShape href="/icons/azure/api-management.svg" cx={150} y={114} size={40} label="API Management" detail="Consumption tier" />
      <Connector d="M172 134 H198" dashed arrow={false} />
      <NoteShape x={198} y={110} width={92} height={50} tone="info" lines={["Products API", "/products-api", "4 operations"]} />
      <Connector d="M150 192 V214" />
      <ServiceShape href="/icons/azure/function-apps.svg" cx={150} y={216} size={40} label="Function App" detail="HTTP triggers" />
      <NoteShape x={8} y={212} width={96} height={50} tone="info" lines={["Managed identity", "Data Contributor", "on Cosmos DB"]} />
      <Connector d="M104 236 H128" dashed arrow={false} />
      <Connector d="M150 294 V318" />
      <ConnectorLabel x={158} y={310} text="Signs in with its identity" />
      <ServiceShape href="/icons/azure/cosmos-db.svg" cx={150} y={320} size={40} label="products container" detail="ShopDB · Serverless" />
      <Connector d="M172 340 H198" dashed arrow={false} />
      <NoteShape x={198} y={316} width={92} height={50} tone="info" lines={["Partition key", "/category", ""]} />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: API Management sends each request to Azure Functions that read and write a serverless Cosmos DB container",
  Diagram: AzureDiagram,
  legend: [
    { tone: "ok", text: "Callers need a subscription key, and the gateway calls the functions with its own function key" },
    { tone: "blocked", text: "Without a Cosmos DB data role, the identity's requests are blocked and the function returns 500" },
    { tone: "setting", text: "Serverless Cosmos DB and a Flex Consumption plan bill per request, so an idle API costs almost nothing" },
  ],
};
