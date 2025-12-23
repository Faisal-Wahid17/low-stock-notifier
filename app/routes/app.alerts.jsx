import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { useLoaderData } from "react-router";

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const thresholdRaw = url.searchParams.get("threshold");
  const shop = session?.shop;
  const setting = shop ? await db.setting.findUnique({ where: { shop } }) : null;
  const defaultThreshold = setting?.threshold ?? 5;
  const threshold =
    typeof thresholdRaw === "string" && thresholdRaw.trim() !== "" && Number.isFinite(Number(thresholdRaw))
      ? Number(thresholdRaw)
      : defaultThreshold;
  const accentColor = setting?.accentColor ?? "#008060";

  const query = `#graphql
    query LowStock($first: Int!) {
      products(first: $first) {
        edges {
          node {
            id
            title
            variants(first: 20) {
              edges {
                node {
                  id
                  title
                  inventoryItem {
                    id
                    inventoryLevels(first: 10) {
                      edges {
                        node {
                          location { id name }
                          quantities(names: ["available"]) { name quantity }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  `;

  const resp = await admin.graphql(query, { variables: { first: 20 } });
  const json = await resp.json();

  const products = (json?.data?.products?.edges || []).map((edge) => {
    const p = edge.node;
    const variants = (p.variants?.edges || []).map((vEdge) => {
      const v = vEdge.node;
      const levels = v.inventoryItem?.inventoryLevels?.edges || [];
      const locations = levels.map((lEdge) => {
        const node = lEdge.node;
        const qty = (node?.quantities || []).find((q) => q?.name?.toLowerCase() === "available");
        return {
          locationId: node?.location?.id,
          locationName: node?.location?.name,
          available: qty?.quantity ?? 0,
        };
      });
      const totalVariant = locations.reduce((s, l) => s + Number(l.available || 0), 0);
      return { id: v.id, title: v.title, inventoryItemId: v.inventoryItem?.id, locations, totalVariant };
    });
    const total = variants.reduce((sum, v) => sum + v.totalVariant, 0);
    return { id: p.id, title: p.title, totalInventory: total, variants };
  });

  const lowStock = products.filter((p) => p.totalInventory <= threshold);
  return { threshold, lowStock, accentColor };
};

export default function Alerts() {
  const { threshold, lowStock, accentColor } = useLoaderData();
  return (
    <s-page heading="Alerts">
      <s-section heading="Current low stock">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued" style={{ borderLeft: `6px solid ${accentColor}` }}>
          <s-paragraph>
            <s-text>Threshold: {threshold}</s-text>
          </s-paragraph>
          <s-paragraph>
            <s-text>Items low: {(lowStock || []).length}</s-text>
          </s-paragraph>
        </s-box>
        {(lowStock || []).map((p) => (
          <s-box key={p.id} padding="base" borderWidth="base" borderRadius="base" background="subdued" style={{ borderLeft: `6px solid ${accentColor}` }}>
            <s-stack>
              <s-paragraph>
                <s-text>{p.title}</s-text>
                <s-text> — Total: {p.totalInventory}</s-text>
              </s-paragraph>
              {(p.variants || []).map((v) => (
                <s-box key={v.id} padding="base" borderRadius="base" background="subdued">
                  <s-text>{v.title}</s-text>
                  {(v.locations || []).map((l) => (
                    <s-paragraph key={l.locationId}>
                      <s-text>Location: {l.locationName || l.locationId.split("/").pop()}</s-text>
                      <s-text> — Available: {l.available}</s-text>
                    </s-paragraph>
                  ))}
                </s-box>
              ))}
            </s-stack>
          </s-box>
        ))}
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
