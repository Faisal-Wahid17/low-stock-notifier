import { Form, useLoaderData, useNavigation } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { useState, useEffect } from "react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import db from "../db.server";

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

  let json;
  try {
    const resp = await admin.graphql(query, { variables: { first: 20 } });
    json = await resp.json();
  } catch (e) {
    return { threshold, lowStock: [], accentColor, permission: "read_inventory" };
  }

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
      return {
        id: v.id,
        title: v.title,
        inventoryItemId: v.inventoryItem?.id,
        locations,
        totalVariant,
      };
    });
    const total = variants.reduce((sum, v) => sum + v.totalVariant, 0);
    return { id: p.id, title: p.title, totalInventory: total, variants };
  });

  const lowStock = products.filter((p) => p.totalInventory <= threshold);

  return { threshold, lowStock, accentColor };
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session?.shop;
  const form = await request.formData();
  const intent = form.get("intent");
  if (intent === "saveAccent" && shop) {
    const accentColor = form.get("accentColor") || "#008060";
    await db.setting.upsert({
      where: { shop },
      create: { shop, accentColor },
      update: { accentColor },
    });
    return { success: true };
  }
  if (intent === "saveThreshold" && shop) {
    const thresholdRaw = form.get("threshold");
    const threshold =
      typeof thresholdRaw === "string" && thresholdRaw.trim() !== "" && Number.isFinite(Number(thresholdRaw))
        ? Number(thresholdRaw)
        : 5;
    await db.setting.upsert({
      where: { shop },
      create: { shop, threshold },
      update: { threshold },
    });
    return { success: true };
  }
  return { ok: true };
};

export default function LowStockPage() {
  const { threshold, lowStock, accentColor, permission } = useLoaderData();
  const navigation = useNavigation();
  const shopify = useAppBridge();
  const isLoading = navigation.state === "loading";
  const [pending, setPending] = useState({});
  const [adjusting, setAdjusting] = useState(null);
  const [mode, setMode] = useState({});
  const [items, setItems] = useState(lowStock);
  const [status, setStatus] = useState({});
  const [accent, setAccent] = useState(accentColor);
  const [sortLowFirst, setSortLowFirst] = useState(true);
  const [expanded, setExpanded] = useState({});
  useEffect(() => {
    setItems(lowStock);
  }, [lowStock]);

  const levelStatus = (available) => {
    if (!Number.isFinite(Number(available))) return { label: "", color: "transparent" };
    if (available <= 0) return { label: "Out", color: "#bf0711" };
    if (available <= threshold) return { label: "Low", color: "#c05717" };
    return { label: "OK", color: accent };
  };

  const levelProgress = (available) => {
    const a = Number(available);
    const base = Math.max(1, Number(threshold) || 1);
    const ratio = Math.max(0, Math.min(1, a / base));
    return Math.round(ratio * 100);
  };

  const adjust = async (inventoryItemId, locationId, deltaOrQty) => {
    try {
      setAdjusting(`${inventoryItemId}:${locationId}`);
      const key = `${inventoryItemId}:${locationId}`;
      const isSet = mode[key] === "set";
      const change = Number(deltaOrQty);
      if (!Number.isFinite(change)) {
        setAdjusting(null);
        return;
      }
      if (isSet && change < 0) {
        setAdjusting(null);
        return;
      }
      const resp = await fetch(`/api/inventory/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isSet
            ? { mode: "set", inventoryItemId, locationId, quantity: change || 0 }
            : { inventoryItemId, locationId, availableDelta: change || 0 },
        ),
      });
      const json = await resp.json();
      setAdjusting(null);
      if (json?.error || json?.data?.userErrors?.length) {
        shopify.toast.show("Update failed");
        return;
      }
      const applied = Number.isFinite(change) ? change : 0;
      setItems((prev) =>
        (prev || []).map((p) => {
          const variants = (p.variants || []).map((v) => {
            if (v.inventoryItemId !== inventoryItemId) return v;
            const locations = (v.locations || []).map((l) => {
              if (l.locationId !== locationId) return l;
              const newAvail = isSet ? applied : Number(l.available || 0) + applied;
              return { ...l, available: newAvail };
            });
            const totalVariant = locations.reduce((s, l) => s + Number(l.available || 0), 0);
            return { ...v, locations, totalVariant };
          });
          const totalInventory = variants.reduce((s, v) => s + Number(v.totalVariant || 0), 0);
          return { ...p, variants, totalInventory };
        }),
      );
      setPending((p) => ({ ...p, [key]: "" }));
      setStatus((s) => ({ ...s, [key]: "success" }));
      setTimeout(() => {
        setStatus((s) => {
          const rest = { ...(s || {}) };
          delete rest[key];
          return rest;
        });
      }, 1500);
      shopify.toast.show("Inventory updated");
    } catch (e) {
      setAdjusting(null);
      shopify.toast.show("Update error");
    }
  };

  return (
    <s-page heading="Low Stock Dashboard">
      <s-section heading="Threshold">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <s-stack>
            <s-paragraph>
              <s-text>Alert threshold</s-text>
            </s-paragraph>
            <Form method="get">
              <s-stack>
                <input type="number" name="threshold" min={0} defaultValue={threshold} style={{ width: 140 }} />
                <s-button type="submit" variant="primary">Apply</s-button>
              </s-stack>
            </Form>
            <Form method="post">
              <input type="hidden" name="intent" value="saveThreshold" />
              <input type="hidden" name="threshold" value={threshold} />
              <s-button type="submit" variant="secondary">Save threshold</s-button>
            </Form>
            <s-paragraph>
              <s-text>Accent</s-text>
            </s-paragraph>
            <s-stack>
              <input type="color" defaultValue={accent} onChange={(e) => setAccent(e.target.value)} />
              <s-text>{accent}</s-text>
              <Form method="post">
                <input type="hidden" name="intent" value="saveAccent" />
                <input type="hidden" name="accentColor" value={accent} />
                <s-button type="submit">Save accent</s-button>
              </Form>
            </s-stack>
          </s-stack>
        </s-box>
      </s-section>

      <s-section heading="Items">
        {permission ? (
          <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
            <s-paragraph>
              <s-text>Access to inventory levels requires the </s-text>
              <s-text>read_inventory</s-text>
              <s-text> permission.</s-text>
            </s-paragraph>
            <s-paragraph>
              <s-text>Reinstall the app from the latest preview link to grant updated scopes.</s-text>
            </s-paragraph>
          </s-box>
        ) : null}
        {isLoading ? (
          <s-paragraph>Loading…</s-paragraph>
        ) : (items || []).length === 0 ? (
          <s-paragraph>All products are sufficiently stocked.</s-paragraph>
        ) : (
          <s-stack>
            <s-box
              padding="base"
              borderWidth="base"
              borderRadius="base"
              background="subdued"
              style={{
                borderLeft: `6px solid ${accent}`,
                backgroundImage: `linear-gradient(90deg, ${accent}15 0%, transparent 40%)`,
              }}
            >
              <s-stack>
                <s-paragraph>
                  <s-text>Threshold: {threshold}</s-text>
                </s-paragraph>
                <s-paragraph>
                  <s-text>Items low: {(items || []).filter((p) => p.totalInventory <= threshold).length}</s-text>
                </s-paragraph>
                <s-stack>
                  <s-button onClick={() => setSortLowFirst((v) => !v)}>
                    {sortLowFirst ? "Sorted by lowest" : "Original order"}
                  </s-button>
                </s-stack>
              </s-stack>
            </s-box>
            {(sortLowFirst ? [...(items || [])].sort((a, b) => a.totalInventory - b.totalInventory) : (items || [])).map((p) => (
              <s-box
                key={p.id}
                padding="base"
                borderWidth="base"
                borderRadius="base"
                background="subdued"
                style={{
                  borderLeft: `6px solid ${p.totalInventory <= threshold ? accent : "transparent"}`,
                  backgroundImage:
                    p.totalInventory <= threshold
                      ? `linear-gradient(90deg, ${accent}12 0%, transparent 50%)`
                      : undefined,
                }}
              >
                <s-stack>
                  <s-paragraph>
                    <s-text>{p.title}</s-text>
                    <s-text> — Total inventory: {p.totalInventory}</s-text>
                  </s-paragraph>
                  <s-stack>
                    <s-button variant="secondary" onClick={() => setExpanded((ex) => ({ ...ex, [p.id]: !(ex[p.id] ?? true) }))}>
                      {(expanded[p.id] ?? true) ? "Hide variants" : "Show variants"}
                    </s-button>
                    {(p.variants || []).map((v) => (
                      <s-box
                        key={v.id}
                        padding="base"
                        borderRadius="base"
                        background="subdued"
                        style={{
                          borderLeft: `6px solid ${v.totalVariant <= threshold ? accent : "transparent"}`,
                          backgroundImage:
                            v.totalVariant <= threshold
                              ? `linear-gradient(90deg, ${accent}10 0%, transparent 60%)`
                              : undefined,
                          }}
                      >
                        <s-text>{v.title}</s-text>
                        {((expanded[p.id] ?? true) ? (v.locations || []) : []).map((loc) => {
                          const key = `${v.inventoryItemId}:${loc.locationId}`;
                          const val = pending[key] ?? "";
                          const badge = levelStatus(loc.available);
                          const percent = levelProgress(loc.available);
                          return (
                            <s-stack key={loc.locationId}>
                              <s-paragraph>
                                <s-text>Location:</s-text>
                                <s-text> {loc.locationName || loc.locationId.split("/").pop()}</s-text>
                                <s-text> — Available: {loc.available}</s-text>
                                <span
                                  style={{
                                    marginLeft: 8,
                                    padding: "2px 8px",
                                    borderRadius: 12,
                                    backgroundColor: badge.color,
                                    color: "#fff",
                                    fontSize: 12,
                                  }}
                                >
                                  {badge.label}
                                </span>
                              </s-paragraph>
                              <div
                                style={{
                                  height: 8,
                                  borderRadius: 6,
                                  background: "#DDDDDD",
                                  overflow: "hidden",
                                }}
                              >
                                <div
                                  style={{
                                    width: `${percent}%`,
                                    height: "100%",
                                    background:
                                      badge.label === "Out"
                                        ? "#bf0711"
                                        : badge.label === "Low"
                                          ? "#c05717"
                                          : accent,
                                  }}
                                />
                              </div>
                              <s-stack>
                                <select
                                  value={mode[key] ?? "delta"}
                                  onChange={(e) => setMode((m) => ({ ...m, [key]: e.target.value }))}
                                >
                                  <option value="delta">Adjust</option>
                                  <option value="set">Set</option>
                                </select>
                                <input
                                  type="number"
                                  placeholder={mode[key] === "set" ? "Qty" : "Δ"}
                                  value={val}
                                  onChange={(e) => setPending((p) => ({ ...p, [key]: e.target.value }))}
                                  style={{ width: 140 }}
                                />
                                <s-button
                                  variant="primary"
                                  disabled={
                                    adjusting === key ||
                                    val === "" ||
                                    !Number.isFinite(Number(val)) ||
                                    ((mode[key] ?? "delta") === "set" && Number(val) < 0)
                                  }
                                  onClick={() => adjust(v.inventoryItemId, loc.locationId, val)}
                                >
                                  {adjusting === key ? "Updating…" : (mode[key] === "set" ? "Set" : "Adjust")}
                                </s-button>
                                {status[key] === "success" ? <s-text>Updated</s-text> : null}
                              </s-stack>
                            </s-stack>
                          );
                        })}
                      </s-box>
                    ))}
                  </s-stack>
                </s-stack>
              </s-box>
            ))}
          </s-stack>
        )}
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
