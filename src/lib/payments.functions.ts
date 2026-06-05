import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { type StripeEnv, createStripeClient } from "@/lib/stripe.server";

async function resolveOrCreateCustomer(
  stripe: ReturnType<typeof createStripeClient>,
  options: { email?: string; userId?: string; orgId?: string },
): Promise<string> {
  if (options.userId && !/^[a-zA-Z0-9_-]+$/.test(options.userId)) {
    throw new Error("Invalid userId");
  }
  if (options.userId) {
    const found = await stripe.customers.search({
      query: `metadata['userId']:'${options.userId}'`,
      limit: 1,
    });
    if (found.data.length) return found.data[0].id;
  }
  if (options.email) {
    const existing = await stripe.customers.list({ email: options.email, limit: 1 });
    if (existing.data.length) {
      const customer = existing.data[0];
      if (options.userId && customer.metadata?.userId !== options.userId) {
        await stripe.customers.update(customer.id, {
          metadata: { ...customer.metadata, userId: options.userId, ...(options.orgId && { orgId: options.orgId }) },
        });
      }
      return customer.id;
    }
  }
  const created = await stripe.customers.create({
    ...(options.email && { email: options.email }),
    metadata: {
      ...(options.userId && { userId: options.userId }),
      ...(options.orgId && { orgId: options.orgId }),
    },
  });
  return created.id;
}

export const createCheckoutSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      priceId: string;
      quantity?: number;
      orgId?: string;
      returnUrl: string;
      environment: StripeEnv;
    }) => {
      if (!/^[a-zA-Z0-9_-]+$/.test(data.priceId)) throw new Error("Invalid priceId");
      if (data.quantity != null && (data.quantity < 1 || data.quantity > 500)) {
        throw new Error("Invalid quantity");
      }
      return data;
    },
  )
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;
    const { data: { user } } = await supabase.auth.getUser();
    const stripe = createStripeClient(data.environment);

    const prices = await stripe.prices.list({ lookup_keys: [data.priceId] });
    if (!prices.data.length) throw new Error("Price not found");
    const stripePrice = prices.data[0];
    const isRecurring = stripePrice.type === "recurring";

    const customerId = await resolveOrCreateCustomer(stripe, {
      email: user?.email ?? undefined,
      userId,
      orgId: data.orgId,
    });

    const session = await stripe.checkout.sessions.create({
      line_items: [{ price: stripePrice.id, quantity: data.quantity || 1 }],
      mode: isRecurring ? "subscription" : "payment",
      ui_mode: "embedded_page",
      return_url: data.returnUrl,
      customer: customerId,
      automatic_tax: { enabled: true },
      metadata: {
        userId,
        ...(data.orgId && { orgId: data.orgId }),
        priceId: data.priceId,
      },
      ...(isRecurring && {
        subscription_data: {
          metadata: {
            userId,
            ...(data.orgId && { orgId: data.orgId }),
            priceId: data.priceId,
          },
        },
      }),
    });

    return session.client_secret;
  });

// ─── Add-on Checkout (Flat + ggf. Overage über 5 User hinaus) ─────────

const ADDON_KINDS = ["marketing_analytics", "call_intelligence"] as const;
type AddonKind = (typeof ADDON_KINDS)[number];

export const createAddonCheckoutSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      addonKind: AddonKind;
      tier: "basis" | "erweitert" | "voll";
      returnUrl: string;
      environment: StripeEnv;
    }) => {
      if (!ADDON_KINDS.includes(data.addonKind)) throw new Error("Invalid addonKind");
      if (!["basis", "erweitert", "voll"].includes(data.tier)) throw new Error("Invalid tier");
      return data;
    },
  )
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;
    const { data: { user } } = await supabase.auth.getUser();

    // Org auflösen + Adminrechte prüfen + Sitzanzahl bestimmen
    const { data: membership } = await supabase
      .from("organization_members")
      .select("organization_id, roles!inner(name, permissions)")
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle();
    const orgId = (membership as any)?.organization_id as string | undefined;
    if (!orgId) throw new Response("No org", { status: 403 });
    const role = (membership as any)?.roles;
    const perms = (role?.permissions ?? []) as string[];
    const isAdmin =
      role?.name === "Super Admin" ||
      perms.includes("all") ||
      perms.includes("manage_organization") ||
      perms.includes("manage_billing");
    if (!isAdmin) throw new Response("Forbidden", { status: 403 });

    const { count: seatCount } = await supabase
      .from("organization_members")
      .select("user_id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "active");
    const seats = seatCount ?? 1;
    const overageSeats = Math.max(0, seats - 5);

    const flatLookup = `${data.addonKind}_${data.tier}_flat`;
    const overageLookup = `${data.addonKind}_${data.tier}_overage`;

    const stripe = createStripeClient(data.environment);
    const flatPrices = await stripe.prices.list({ lookup_keys: [flatLookup] });
    if (!flatPrices.data.length) throw new Error(`Price not found: ${flatLookup}`);
    const flatPrice = flatPrices.data[0];

    const lineItems: Array<{ price: string; quantity: number }> = [
      { price: flatPrice.id, quantity: 1 },
    ];
    if (overageSeats > 0) {
      const ovPrices = await stripe.prices.list({ lookup_keys: [overageLookup] });
      if (ovPrices.data.length) {
        lineItems.push({ price: ovPrices.data[0].id, quantity: overageSeats });
      }
    }

    const customerId = await resolveOrCreateCustomer(stripe, {
      email: user?.email ?? undefined,
      userId,
      orgId,
    });

    const session = await stripe.checkout.sessions.create({
      line_items: lineItems,
      mode: "subscription",
      ui_mode: "embedded_page",
      return_url: data.returnUrl,
      customer: customerId,
      automatic_tax: { enabled: true },
      metadata: {
        userId,
        orgId,
        addonKind: data.addonKind,
        addonTier: data.tier,
        priceId: flatLookup,
      },
      subscription_data: {
        metadata: {
          userId,
          orgId,
          addonKind: data.addonKind,
          addonTier: data.tier,
          priceId: flatLookup,
        },
      },
    });

    return session.client_secret;
  });

export const createPortalSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { returnUrl?: string; environment: StripeEnv }) => data)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: sub, error } = await supabase
      .from("subscriptions")
      .select("stripe_customer_id")
      .eq("user_id", userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !sub?.stripe_customer_id) throw new Error("No subscription found");

    const stripe = createStripeClient(data.environment);
    const portal = await stripe.billingPortal.sessions.create({
      customer: sub.stripe_customer_id as string,
      ...(data.returnUrl && { return_url: data.returnUrl }),
    });
    return portal.url;
  });

// ─── Org-Billing-Read (Subscriptions + Invoices aus Stripe) ───────────

const ZERO_DECIMAL = new Set(["bif","clp","djf","gnf","jpy","kmf","krw","mga","pyg","rwf","ugx","vnd","vuv","xaf","xof","xpf"]);
const THREE_DECIMAL = new Set(["bhd","jod","kwd","omr","tnd"]);
function toMajorUnit(amount: number | null | undefined, currency: string): number {
  const v = amount ?? 0;
  const c = (currency ?? "").toLowerCase();
  if (ZERO_DECIMAL.has(c)) return v;
  if (THREE_DECIMAL.has(c)) return v / 1000;
  return v / 100;
}
function isoFromUnix(s: number | null | undefined): string | null {
  return s ? new Date(s * 1000).toISOString() : null;
}
function priceLookup(p: any): string | null {
  return p?.lookup_key ?? p?.metadata?.lovable_external_id ?? null;
}

export const getOrgBillingData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment: StripeEnv }) => data)
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;

    // Org + Adminrecht prüfen
    const { data: membership } = await supabase
      .from("organization_members")
      .select("organization_id, roles!inner(name, permissions)")
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle();
    const orgId = (membership as any)?.organization_id as string | undefined;
    if (!orgId) throw new Response("No org", { status: 403 });
    const role = (membership as any)?.roles;
    const perms = (role?.permissions ?? []) as string[];
    const isAdmin =
      role?.name === "Super Admin" ||
      perms.includes("all") ||
      perms.includes("manage_organization") ||
      perms.includes("manage_billing") ||
      perms.includes("manage_users");
    if (!isAdmin) throw new Response("Forbidden", { status: 403 });

    if (!/^[a-zA-Z0-9-]+$/.test(orgId)) throw new Error("Invalid orgId");

    const stripe = createStripeClient(data.environment);

    // Alle Customer-IDs der Org einsammeln (Subscriptions + Customers nach orgId)
    const ids = new Set<string>();
    const subSearch = await stripe.subscriptions.search({
      query: `metadata['orgId']:'${orgId}'`,
      limit: 100,
    });
    for (const s of subSearch.data) {
      const c = typeof s.customer === "string" ? s.customer : s.customer?.id;
      if (c) ids.add(c);
    }
    const custSearch = await stripe.customers.search({
      query: `metadata['orgId']:'${orgId}'`,
      limit: 100,
    });
    for (const c of custSearch.data) ids.add(c.id);

    if (ids.size === 0) {
      return { subscriptions: [], invoices: [] };
    }

    const subscriptions: Array<{
      id: string; status: string; plan: string | null;
      current_period_end: string | null; cancel_at_period_end: boolean;
      customer_id: string;
    }> = [];
    const invoices: Array<{
      id: string; number: string | null; status: string | null;
      amount_paid: number; amount_due: number; currency: string;
      created: string | null; hosted_invoice_url: string | null;
      pdf_url: string | null; plan: string | null; customer_id: string;
    }> = [];

    for (const customerId of ids) {
      const subs = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 });
      for (const s of subs.data) {
        const item = s.items?.data?.[0];
        const pe = item?.current_period_end ?? (s as any).current_period_end;
        subscriptions.push({
          id: s.id,
          status: s.status,
          plan: priceLookup(item?.price),
          current_period_end: isoFromUnix(pe),
          cancel_at_period_end: s.cancel_at_period_end ?? false,
          customer_id: customerId,
        });
      }
      const invs = await stripe.invoices.list({ customer: customerId, limit: 100 });
      for (const inv of invs.data) {
        const line = inv.lines?.data?.[0];
        invoices.push({
          id: inv.id ?? "",
          number: inv.number ?? null,
          status: inv.status ?? null,
          amount_paid: toMajorUnit(inv.amount_paid, inv.currency),
          amount_due: toMajorUnit(inv.amount_due, inv.currency),
          currency: inv.currency,
          created: isoFromUnix(inv.created),
          hosted_invoice_url: inv.hosted_invoice_url ?? null,
          pdf_url: inv.invoice_pdf ?? null,
          plan: priceLookup((line as any)?.price),
          customer_id: customerId,
        });
      }
    }

    invoices.sort((a, b) => (b.created ?? "").localeCompare(a.created ?? ""));
    subscriptions.sort((a, b) => (a.status === "active" ? -1 : 1) - (b.status === "active" ? -1 : 1));

    return { subscriptions, invoices };
  });
