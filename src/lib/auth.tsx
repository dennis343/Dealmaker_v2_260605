import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";
import { requestSignupAccess } from "@/lib/signup.functions";

export type Membership = {
  organization_id: string;
  role_id: string | null;
  status: string;
  role_name: string | null;
  permissions: string[];
};

type AuthCtx = {
  user: User | null;
  session: Session | null;
  membership: Membership | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMembership = async (uid: string) => {
    const { data } = await supabase
      .from("organization_members")
      .select("organization_id, role_id, status, roles(name, permissions)")
      .eq("user_id", uid)
      .eq("status", "active")
      .maybeSingle();
    if (!data) {
      // No active membership → ensure a pending waitlist row exists
      try { await requestSignupAccess(); } catch { /* ignore */ }
      setMembership(null);
      try { if (typeof localStorage !== "undefined") localStorage.removeItem("pvb:active-org"); } catch { /* ignore */ }
      return;
    }
    const role = (data as any).roles;
    setMembership({
      organization_id: data.organization_id,
      role_id: data.role_id,
      status: data.status,
      role_name: role?.name ?? null,
      permissions: Array.isArray(role?.permissions) ? role.permissions : [],
    });
    try { if (typeof localStorage !== "undefined") localStorage.setItem("pvb:active-org", data.organization_id); } catch { /* ignore */ }
  };

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s); setUser(s?.user ?? null);
      if (s?.user) setTimeout(() => loadMembership(s.user.id), 0);
      else setMembership(null);
    });
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session); setUser(data.session?.user ?? null);
      if (data.session?.user) loadMembership(data.session.user.id).finally(() => setLoading(false));
      else setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  };
  const signOut = async () => { await supabase.auth.signOut(); };
  const hasPermission = (perm: string) => {
    if (!membership) return false;
    const p = membership.permissions;
    return p.includes("all") || p.includes(perm) || membership.role_name === "Super Admin";
  };

  return <Ctx.Provider value={{ user, session, membership, loading, signIn, signOut, hasPermission }}>{children}</Ctx.Provider>;
}

export const useAuth = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
};
