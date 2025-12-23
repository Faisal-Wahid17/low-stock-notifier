import { Form, useActionData, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session?.shop;
  const setting = shop ? await db.setting.findUnique({ where: { shop } }) : null;
  return { setting };
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session?.shop;
  const form = await request.formData();
  const thresholdRaw = form.get("threshold");
  const accentColor = form.get("accentColor") || "#008060";
  const slackWebhookUrl = form.get("slackWebhookUrl") || null;
  const discordWebhookUrl = form.get("discordWebhookUrl") || null;
  const threshold = Number.isFinite(Number(thresholdRaw)) ? Number(thresholdRaw) : 5;
  const intent = form.get("intent") || "save";

  if (!shop) return { error: "Missing shop context" };
  if (intent === "test") {
    const existing = await db.setting.findUnique({ where: { shop } });
    const slack = (existing?.slackWebhookUrl ?? slackWebhookUrl) || null;
    const discord = (existing?.discordWebhookUrl ?? discordWebhookUrl) || null;
    const th = existing?.threshold ?? threshold;
    const message = `Test: Low Stock Notifier connected\nShop: ${shop}\nThreshold: ${th}`;
    const accent = existing?.accentColor ?? accentColor ?? "#008060";
    try {
      if (slack) {
        await fetch(slack, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: message,
            blocks: [
              { type: "section", text: { type: "mrkdwn", text: `*Low Stock Notifier test*\n*Shop:* ${shop}` } },
              { type: "context", elements: [ { type: "mrkdwn", text: `Threshold: ${th}` } ] },
            ],
            attachments: [ { color: accent, fields: [ { title: "Threshold", value: String(th), short: true } ] } ],
          }),
        });
      }
      if (discord) {
        const colorInt = accent.startsWith("#") ? parseInt(accent.slice(1), 16) : 0x108043;
        await fetch(discord, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: message,
            embeds: [ { title: "Low Stock Notifier test", description: `Shop: ${shop}\nThreshold: ${th}` , color: colorInt } ],
          }),
        });
      }
      return { success: true, tested: true };
    } catch (err) {
      return { error: "Delivery failed", details: String(err) };
    }
  } else {
    await db.setting.upsert({
      where: { shop },
      create: { shop, threshold, accentColor, slackWebhookUrl, discordWebhookUrl },
      update: { threshold, accentColor, slackWebhookUrl, discordWebhookUrl },
    });
    return { success: true };
  }
};

export default function Settings() {
  const { setting } = useLoaderData();
  const actionData = useActionData();
  const success = actionData?.success;

  return (
    <s-page heading="Settings">
      <s-section heading="Notifications">
        <Form method="post">
          <s-stack>
            <s-text-field name="threshold" label="Low stock threshold" type="number" defaultValue={setting?.threshold ?? 5}></s-text-field>
            <s-text-field name="accentColor" label="Accent color" type="text" defaultValue={setting?.accentColor ?? "#008060"}></s-text-field>
            <s-text-field name="slackWebhookUrl" label="Slack webhook URL" defaultValue={setting?.slackWebhookUrl ?? ""}></s-text-field>
            <s-text-field name="discordWebhookUrl" label="Discord webhook URL" defaultValue={setting?.discordWebhookUrl ?? ""}></s-text-field>
            <s-button type="submit" variant="primary">Save</s-button>
            {success ? <s-text>Saved</s-text> : null}
          </s-stack>
        </Form>
        <Form method="post">
          <input type="hidden" name="intent" value="test" />
          <s-stack>
            <s-button type="submit" variant="secondary">Send test notification</s-button>
            {actionData?.tested ? <s-text>Test sent</s-text> : null}
            {actionData?.error ? <s-text>{actionData.error}</s-text> : null}
          </s-stack>
        </Form>
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
