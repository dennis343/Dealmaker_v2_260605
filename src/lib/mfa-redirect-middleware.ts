// Client-Wrapper: fängt MFA_REQUIRED_AAL2-Fehler aus Server-Functions ab
// (geworfen vom serverseitigen AAL2-Gate, siehe aal2-guard.ts) und schickt
// den Browser zur /auth/mfa-challenge-Route mit Rück-Redirect.
import { createMiddleware } from "@tanstack/react-start";
import { MFA_REQUIRED_MARKER } from "@/lib/aal2-guard";

export const mfaRedirectMiddleware = createMiddleware({ type: "function" }).client(
  async ({ next }) => {
    try {
      return await next();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (typeof window !== "undefined" && msg.includes(MFA_REQUIRED_MARKER)) {
        const here = window.location.pathname + window.location.search;
        const target = `/auth/mfa-challenge?redirect=${encodeURIComponent(here)}`;
        if (window.location.pathname !== "/auth/mfa-challenge") {
          window.location.assign(target);
        }
      }
      throw err;
    }
  },
);
