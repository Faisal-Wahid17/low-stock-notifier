import { authenticate } from "../shopify.server";

export const action = async ({ request }) => {
  try {
    const { admin } = await authenticate.admin(request);
    const body = await request.json();
    const { inventoryItemId, locationId, availableDelta, quantity, compareQuantity, mode } = body || {};

    if (!inventoryItemId || !locationId || (typeof availableDelta !== "number" && typeof quantity !== "number")) {
      return new Response(
        JSON.stringify({ error: "Missing required fields." }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    if (typeof quantity === "number" || mode === "set") {
      const mutationSet = `#graphql
        mutation Set($input: InventorySetQuantitiesInput!) {
          inventorySetQuantities(input: $input) {
            inventoryAdjustmentGroup { createdAt reason referenceDocumentUri changes { name delta } }
            userErrors { field message }
          }
        }
      `;
      const response = await admin.graphql(mutationSet, {
        variables: {
          input: {
            name: "available",
            reason: "correction",
            ignoreCompareQuantity: typeof compareQuantity !== "number",
            quantities: [
              {
                inventoryItemId,
                locationId,
                quantity,
                ...(typeof compareQuantity === "number" ? { compareQuantity } : {}),
              },
            ],
          },
        },
      });
      const result = await response.json();
      if (result?.data?.inventorySetQuantities?.userErrors?.length) {
        return new Response(
          JSON.stringify({ error: result.data.inventorySetQuantities.userErrors }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ success: true, data: result.data.inventorySetQuantities }),
        { headers: { "Content-Type": "application/json" } },
      );
    }

    const mutationAdjust = `#graphql
      mutation Adjust($input: InventoryAdjustQuantitiesInput!) {
        inventoryAdjustQuantities(input: $input) {
          inventoryAdjustmentGroup { createdAt reason changes { name delta } }
          userErrors { field message }
        }
      }
    `;

    const response = await admin.graphql(mutationAdjust, {
      variables: {
        input: {
          name: "available",
          reason: "correction",
          changes: [
            { inventoryItemId, locationId, delta: availableDelta },
          ],
        },
      },
    });
    const result = await response.json();

    if (result?.data?.inventoryAdjustQuantities?.userErrors?.length) {
      return new Response(
        JSON.stringify({ error: result.data.inventoryAdjustQuantities.userErrors }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ success: true, data: result.data.inventoryAdjustQuantities }),
      { headers: { "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("INVENTORY ADJUST ERROR:", err);
    return new Response(
      JSON.stringify({ error: String(err) }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
};

export const loader = async ({ request }) => {
  try {
    const { admin } = await authenticate.admin(request);
    const url = new URL(request.url);
    const inventoryItemId = url.searchParams.get("inventoryItemId");
    const locationId = url.searchParams.get("locationId");
    const availableDeltaRaw = url.searchParams.get("availableDelta");
    const availableDelta = Number.isFinite(Number(availableDeltaRaw)) ? Number(availableDeltaRaw) : undefined;

    if (!inventoryItemId || !locationId || typeof availableDelta !== "number") {
      return new Response(
        JSON.stringify({ error: "Provide inventoryItemId, locationId, availableDelta" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    const mutation = `#graphql
      mutation Adjust($input: InventoryAdjustQuantitiesInput!) {
        inventoryAdjustQuantities(input: $input) {
          inventoryAdjustmentGroup { createdAt reason changes { name delta } }
          userErrors { field message }
        }
      }
    `;

    const response = await admin.graphql(mutation, {
      variables: {
        input: {
          name: "available",
          reason: "correction",
          changes: [
            { inventoryItemId, locationId, delta: availableDelta },
          ],
        },
      },
    });
    const result = await response.json();

    return new Response(JSON.stringify(result), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("INVENTORY ADJUST GET ERROR:", err);
    return new Response(
      JSON.stringify({ error: String(err) }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
};
