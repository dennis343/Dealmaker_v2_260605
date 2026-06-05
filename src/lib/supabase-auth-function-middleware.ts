import { createMiddleware } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";

export const withSupabaseAuthHeaders = createMiddleware({ type: "function" }).client(
  async ({ next }) => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;

    if (!token) return next();

    return next({
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
  },
);
