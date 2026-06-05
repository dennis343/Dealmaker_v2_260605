// Server-Function für Vertriebsanfragen aus dem Demo-Modus.
// Demo-User klicken in der App auf „Ich will das auch" und füllen ein
// kurzes Formular aus. Wir schreiben das in `demo_sales_inquiries`,
// damit der Eskalator-Vertrieb sich kümmern kann.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { withSupabaseAuthHeaders } from "@/lib/supabase-auth-function-middleware";

const InquirySchema = z.object({
  contactName: z.string().trim().min(2).max(120),
  company: z.string().trim().max(160).optional().or(z.literal("")),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(60).optional().or(z.literal("")),
  message: z.string().trim().max(2000).optional().or(z.literal("")),
});

export const submitDemoSalesInquiry = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator((d: z.input<typeof InquirySchema>) => InquirySchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Active Org herausfinden
    const { data: member } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle();

    const { error } = await supabase.from("demo_sales_inquiries").insert({
      organization_id: member?.organization_id ?? null,
      user_id: userId,
      contact_name: data.contactName,
      company: data.company || null,
      email: data.email,
      phone: data.phone || null,
      message: data.message || null,
    });

    if (error) throw new Error(error.message);
    return { ok: true };
  });
