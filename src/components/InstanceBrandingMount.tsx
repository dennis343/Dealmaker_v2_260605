// Phase 1.5 — Branding Hook.
// Wendet Instanz-Branding (Farben, App-Titel) auf das Dokument an,
// sobald eine aktive Org-Membership vorliegt.
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { loadInstanceConfig } from "@/lib/instanceConfig";

function hexToOklch(hex: string): string | null {
  // Lightweight hex → oklch fallback: keep hex for CSS color-mix; oklch parsing is browser-side.
  // Returns the original hex which is valid in modern browsers as a CSS color value.
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
  return hex;
}

export function InstanceBrandingMount() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;

  const { data: cfg } = useQuery({
    queryKey: ["instance-config", orgId],
    enabled: !!orgId,
    queryFn: () => loadInstanceConfig(orgId!),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!cfg) return;
    const root = document.documentElement;
    const primary = hexToOklch(cfg.brandColorPrimary);
    const accent = hexToOklch(cfg.brandColorAccent);
    if (primary) {
      root.style.setProperty("--brand-primary", primary);
      // Tatsächlich aktive Tailwind-Tokens überschreiben
      root.style.setProperty("--primary", primary);
      root.style.setProperty("--sidebar-primary", primary);
      root.style.setProperty("--ring", primary);
    }
    if (accent) {
      root.style.setProperty("--brand-accent", accent);
      root.style.setProperty("--accent", accent);
    }
    if (cfg.brandAppTitle && typeof document !== "undefined") {
      const meta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
      if (meta) meta.setAttribute("content", cfg.brandAppTitle);
    }
  }, [cfg]);

  return null;
}
