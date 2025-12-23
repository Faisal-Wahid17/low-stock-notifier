import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  try {
    const { admin } = await authenticate.admin(request);
    const url = new URL(request.url);
    const firstRaw = url.searchParams.get("first");
    const first = Number.isFinite(Number(firstRaw)) ? Number(firstRaw) : 10;

    const query = `#graphql
      query Ids($first: Int!) {
        products(first: $first) {
          edges {
            node {
              title
              variants(first: 20) {
                edges {
                  node {
                    id
                    inventoryItem {
                      id
                      inventoryLevels(first: 20) {
                        edges {
                          node {
                            location { id }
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

    const resp = await admin.graphql(query, { variables: { first } });
    const json = await resp.json();

    if (json?.errors) {
      return new Response(JSON.stringify({ error: json.errors }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const products = (json?.data?.products?.edges || []).map((pEdge) => {
      const p = pEdge.node;
      const variants = (p.variants?.edges || []).map((vEdge) => {
        const v = vEdge.node;
        const levels = (v.inventoryItem?.inventoryLevels?.edges || []).map((lEdge) => {
          const l = lEdge.node;
          const qty = (l?.quantities || []).find((q) => q?.name?.toLowerCase() === "available");
          return {
            locationId: l?.location?.id,
            available: qty?.quantity ?? 0,
          };
        });
        return {
          variantId: v.id,
          inventoryItemId: v.inventoryItem?.id,
          locations: levels,
        };
      });
      return { title: p.title, variants };
    });

    return new Response(JSON.stringify({ products }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: "Unauthorized or failed", details: String(err) }),
      { status: 401, headers: { "Content-Type": "application/json" } },
    );
  }
};
