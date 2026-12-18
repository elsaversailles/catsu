import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas
      height={340}
      title="AWS architecture: the shop's client sends HTTPS requests to the products-api REST API in Amazon API Gateway, deployed to the prod stage in us-east-1. Each method uses a Lambda proxy integration with the products-api function, which reads and writes the Products table in Amazon DynamoDB. The function's execution role, products-api-dynamodb-role, allows only the five item actions it needs on that one table."
    >
      <ServiceShape href="/icons/aws/client.svg" cx={58} y={4} size={36} label="Shop client" detail="HTTPS requests" />
      <Connector d="M58 74 V166" />
      <ConnectorLabel x={66} y={92} text="POST, GET, PUT, DELETE /products" />
      <GroupShape x={4} y={100} width={292} height={234} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape
        x={14}
        y={130}
        width={272}
        height={198}
        stroke="#00a4a6"
        dashed
        icon="/icons/aws/group-region.svg"
        iconStyle="corner"
        label="Region · us-east-1"
        labelColor="#007a7c"
      />
      <ServiceShape href="/icons/aws/api-gateway.svg" cx={58} y={168} size={40} label="API Gateway" detail="REST · stage prod" />
      <Connector d="M80 188 H128" />
      <ConnectorLabel x={84} y={182} text="proxy" />
      <ServiceShape href="/icons/aws/lambda-function.svg" cx={150} y={168} size={40} label="products-api" detail="Node.js 22.x" />
      <Connector d="M172 188 H220" />
      <ConnectorLabel x={177} y={182} text="items" />
      <ServiceShape href="/icons/aws/dynamodb-table.svg" cx={242} y={168} size={40} label="Products" detail="PK productId" />
      <Connector d="M150 244 V258" dashed arrow={false} />
      <image href="/icons/aws/iam-permissions.svg" x={60} y={264} width={28} height={28} />
      <NoteShape x={94} y={258} width={164} height={50} tone="info" lines={["Execution role", "products-api-dynamodb-role", "5 item actions on Products"]} />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: API Gateway sends each request to a Lambda function that reads and writes a DynamoDB table",
  Diagram: AwsDiagram,
  legend: [
    { tone: "ok", text: "The prod stage serves the latest deployment of all five methods through a Lambda proxy integration" },
    { tone: "blocked", text: "A role with only basic Lambda permissions gets AccessDeniedException from DynamoDB, so the API returns 502" },
    { tone: "setting", text: "TABLE_NAME tells the function which table to use, and the role allows only that table" },
  ],
};
