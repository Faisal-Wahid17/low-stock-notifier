import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);
  const thresholdRaw = url.searchParams.get("threshold");
  const threshold = Number.isFinite(Number(thresholdRaw)) ? Number(thresholdRaw) : 5;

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
                  inventoryItem {
                    inventoryLevels(first: 20) {
                      edges {
                        node {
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

  const resp = await admin.graphql(query, { variables: { first: 50 } });
  const json = await resp.json();

  const products = (json?.data?.products?.edges || []).map((edge) => {
    const p = edge.node;
    const total = (p.variants?.edges || []).reduce((sum, vEdge) => {
      const levels = vEdge.node?.inventoryItem?.inventoryLevels?.edges || [];
      const available = levels.reduce((s, l) => {
        const qs = l.node?.quantities || [];
        const avail = qs.reduce((acc, q) => acc + (q?.name?.toLowerCase() === "available" ? (q?.quantity ?? 0) : 0), 0);
        return s + avail;
      }, 0);
      return sum + available;
    }, 0);
    return { id: p.id, title: p.title, inventory: total };
  });

  const lowStock = products.filter((p) => Number(p.inventory) <= Number(threshold));

  return new Response(JSON.stringify(lowStock), {
    headers: { "Content-Type": "application/json" },
  });
};