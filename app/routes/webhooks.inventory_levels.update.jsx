import { authenticate, unauthenticated } from "../shopify.server";
import process from "node:process";
import db from "../db.server";

export const action = async ({ request }) => {
  const { payload, shop } = await authenticate.webhook(request);

  const setting = shop ? await db.setting.findUnique({ where: { shop } }) : null;
  const threshold = Number.isFinite(Number(setting?.threshold))
    ? Number(setting?.threshold)
    : (Number.isFinite(Number(process.env.LOW_STOCK_THRESHOLD)) ? Number(process.env.LOW_STOCK_THRESHOLD) : 5);
  const available = payload?.available ?? null;
  const itemId = payload?.inventory_item_id;
  const locationId = payload?.location_id;

  let names = { locationName: null, sku: null };
  try {
    const admin = await unauthenticated.admin(shop);
    const nameQuery = `#graphql
      query Names($locationId: ID!, $itemId: ID!) {
        loc: node(id: $locationId) { ... on Location { id name } }
        item: node(id: $itemId) { ... on InventoryItem { id sku tracked } }
      }
    `;
    const resp = await admin.graphql(nameQuery, { variables: { locationId, itemId } });
    const j = await resp.json();
    names.locationName = j?.data?.loc?.name || null;
    names.sku = j?.data?.item?.sku || null;
  } catch (e) {
    // ignore lookup failures and continue with IDs
  }

  if (typeof available === "number" && available < threshold) {
    console.log(`Low stock: ${itemId} at ${locationId} on ${shop} — available=${available}`);

    const slack = setting?.slackWebhookUrl || process.env.SLACK_WEBHOOK_URL;
    const discord = setting?.discordWebhookUrl || process.env.DISCORD_WEBHOOK_URL;

  const status = available <= 0 ? "Out" : available <= threshold ? "Low" : "OK";
  const color = status === "Out" ? "#bf0711" : status === "Low" ? "#c05717" : setting?.accentColor || "#008060";
  const message = `Low stock alert\nShop: ${shop}\nInventory item: ${itemId}${names.sku ? ` (SKU: ${names.sku})` : ""}\nLocation: ${locationId}${names.locationName ? ` (${names.locationName})` : ""}\nAvailable: ${available}\nThreshold: ${threshold}\nStatus: ${status}`;
  const productLink = `https://admin.shopify.com/store/${shop}/products?query=${encodeURIComponent(names.sku || String(itemId))}`;
  const locationsLink = `https://admin.shopify.com/store/${shop}/settings/locations`;

    try {
      if (slack) {
        await fetch(slack, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: message,
            blocks: [
              {
                type: "section",
                text: { type: "mrkdwn", text: `*Low stock alert*\n*Shop:* ${shop}\n*Status:* ${status}` },
              },
              {
                type: "context",
                elements: [
                  { type: "mrkdwn", text: "Item: `" + String(itemId) + "`" },
                  { type: "mrkdwn", text: "Location: `" + String(locationId) + "`" },
                  { type: "mrkdwn", text: `Available: ${available}` },
                  { type: "mrkdwn", text: `Threshold: ${threshold}` },
                ],
              },
              {
                type: "actions",
                elements: [
                  { type: "button", text: { type: "plain_text", text: "Open product" }, url: productLink },
                  { type: "button", text: { type: "plain_text", text: "Open locations" }, url: locationsLink },
                ],
              },
            ],
            attachments: [
              {
                color,
                fields: [
                  { title: "Item", value: String(itemId) + (names.sku ? `\nSKU: ${names.sku}` : ""), short: true },
                  { title: "Location", value: String(locationId) + (names.locationName ? `\n${names.locationName}` : ""), short: true },
                  { title: "Available", value: String(available), short: true },
                  { title: "Threshold", value: String(threshold), short: true },
                ],
              },
            ],
          }),
        });
      }
      if (discord) {
        const colorInt = color.startsWith("#") ? parseInt(color.slice(1), 16) : 0x108043;
        await fetch(discord, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: message,
            embeds: [
              {
                title: "Low stock alert",
                description: `Shop: ${shop}\nItem: ${itemId}${names.sku ? ` (SKU: ${names.sku})` : ""}\nLocation: ${locationId}${names.locationName ? ` (${names.locationName})` : ""}\nAvailable: ${available}\nThreshold: ${threshold}\nStatus: ${status}\n\nProduct: ${productLink}\nLocations: ${locationsLink}`,
                color: colorInt,
              },
            ],
          }),
        });
      }
    } catch (err) {
      console.error("Notification delivery failed", err);
    }
  }

  return new Response();
};
