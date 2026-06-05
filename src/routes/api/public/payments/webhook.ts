import { createFileRoute } from "@tanstack/react-router";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { type StripeEnv, verifyWebhook } from "@/lib/stripe.server";

let _supabase: SupabaseClient<Database> | null = null;
function getSupabase(): SupabaseClient<Database> {
  if (!_supabase) {
    _supabase = createClient<Database>(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );
  }
  return _supabase;
}

function pickPriceLookup(item: any): string {
  return (
    item?.price?.lookup_key ||
    item?.price?.metadata?.lovable_external_id ||
    item?.price?.id ||
    ""
  );
}

function parseAddonPrice(priceId: string): { kind: "marketing_analytics" | "call_intelligence"; tier: "basis" | "erweitert" | "voll" } | null {
  const m = priceId.match(/^(marketing_analytics|call_intelligence)_(basis|erweitert|voll)_flat$/);
  if (!m) return null;
  return { kind: m[1] as any, tier: m[2] as any };
}

const ADDON_TIER_PRICES = {
  basis: { flat_price_eur: 150, per_user_overage_eur: 30, source_limit: 1, retention_days: 30 },
  erweitert: { flat_price_eur: 300, per_user_overage_eur: 60, source_limit: 3, retention_days: 90 },
  voll: { flat_price_eur: 500, per_user_overage_eur: 100, source_limit: 99, retention_days: 365 },
} as const;

async function upsertAddonFromSubscription(subscription: any, status: "active" | "cancelled") {
  const orgId = subscription.metadata?.orgId;
  const addonKind = subscription.metadata?.addonKind as "marketing_analytics" | "call_intelligence" | undefined;
  const tier = subscription.metadata?.addonTier as "basis" | "erweitert" | "voll" | undefined;
  if (!orgId || !addonKind || !tier) return;
  const def = ADDON_TIER_PRICES[tier];
  const now = new Date().toISOString();
  await getSupabase().from("organization_addons").upsert(
    {
      organization_id: orgId,
      addon_key: addonKind as any,
      tier,
      status,
      monthly_surcharge_pct: 0,
      flat_price_eur: def.flat_price_eur,
      per_user_overage_eur: def.per_user_overage_eur,
      included_seats: 5,
      source_limit: def.source_limit,
      retention_days: def.retention_days,
      requested_by: subscription.metadata?.userId ?? null,
      requested_at: now,
      activated_at: status === "active" ? now : null,
      cancelled_at: status === "cancelled" ? now : null,
    },
    { onConflict: "organization_id,addon_key" },
  );
}

async function handleSubscriptionCreated(subscription: any, env: StripeEnv) {
  const userId = subscription.metadata?.userId;
  if (!userId) {
    console.error("No userId in subscription metadata");
    return;
  }
  const item = subscription.items?.data?.[0];
  const priceId = pickPriceLookup(item);
  const productId = item?.price?.product;
  const periodStart = item?.current_period_start ?? subscription.current_period_start;
  const periodEnd = item?.current_period_end ?? subscription.current_period_end;

  await getSupabase().from("subscriptions").upsert(
    {
      user_id: userId,
      organization_id: subscription.metadata?.orgId ?? null,
      stripe_subscription_id: subscription.id,
      stripe_customer_id: subscription.customer,
      product_id: productId,
      price_id: priceId,
      status: subscription.status,
      current_period_start: periodStart ? new Date(periodStart * 1000).toISOString() : null,
      current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
      cancel_at_period_end: subscription.cancel_at_period_end ?? false,
      environment: env,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "stripe_subscription_id" },
  );

  if (parseAddonPrice(priceId) && (subscription.status === "active" || subscription.status === "trialing")) {
    await upsertAddonFromSubscription(subscription, "active");
  }
}

async function handleSubscriptionUpdated(subscription: any, env: StripeEnv) {
  const item = subscription.items?.data?.[0];
  const priceId = pickPriceLookup(item);
  const productId = item?.price?.product;
  const periodStart = item?.current_period_start ?? subscription.current_period_start;
  const periodEnd = item?.current_period_end ?? subscription.current_period_end;

  await getSupabase()
    .from("subscriptions")
    .update({
      status: subscription.status,
      product_id: productId,
      price_id: priceId,
      current_period_start: periodStart ? new Date(periodStart * 1000).toISOString() : null,
      current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
      cancel_at_period_end: subscription.cancel_at_period_end ?? false,
      updated_at: new Date().toISOString(),
    })
    .eq("stripe_subscription_id", subscription.id)
    .eq("environment", env);

  if (parseAddonPrice(priceId)) {
    const next = subscription.status === "active" || subscription.status === "trialing" ? "active" : "cancelled";
    await upsertAddonFromSubscription(subscription, next);
  }
}

async function handleSubscriptionDeleted(subscription: any, env: StripeEnv) {
  await getSupabase()
    .from("subscriptions")
    .update({ status: "canceled", updated_at: new Date().toISOString() })
    .eq("stripe_subscription_id", subscription.id)
    .eq("environment", env);

  const item = subscription.items?.data?.[0];
  const priceId = pickPriceLookup(item);
  if (parseAddonPrice(priceId)) {
    await upsertAddonFromSubscription(subscription, "cancelled");
  }
}

async function handleWebhook(req: Request, env: StripeEnv) {
  const event = await verifyWebhook(req, env);
  switch (event.type) {
    case "customer.subscription.created":
      await handleSubscriptionCreated(event.data.object, env);
      break;
    case "customer.subscription.updated":
      await handleSubscriptionUpdated(event.data.object, env);
      break;
    case "customer.subscription.deleted":
      await handleSubscriptionDeleted(event.data.object, env);
      break;
    default:
      console.log("Unhandled Stripe event:", event.type);
  }
}

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawEnv = new URL(request.url).searchParams.get("env");
        if (rawEnv !== "sandbox" && rawEnv !== "live") {
          console.error("Webhook invalid env:", rawEnv);
          return Response.json({ received: true, ignored: "invalid env" });
        }
        try {
          await handleWebhook(request, rawEnv);
          return Response.json({ received: true });
        } catch (e) {
          console.error("Webhook error:", e);
          return new Response("Webhook error", { status: 400 });
        }
      },
    },
  },
});
