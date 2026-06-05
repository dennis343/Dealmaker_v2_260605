import { createMiddleware } from "@tanstack/react-start";

/**
 * Global HTTP security headers (Welle 5).
 *
 * CSP is intentionally shipped in Report-Only mode in this iteration so we can
 * surface violations from Stripe / Calendly / Twilio / Supabase / Posthog
 * before flipping to enforce. All other headers are enforced immediately —
 * they are safe defaults that do not break existing flows.
 *
 * To switch CSP to enforce: change `CSP_HEADER_NAME` to `"content-security-policy"`.
 */

const CSP_HEADER_NAME = "content-security-policy-report-only";

// Allowlist for known third-party origins used by the app.
const SUPABASE = "https://*.supabase.co https://*.supabase.in wss://*.supabase.co";
const LOVABLE = "https://*.lovable.app https://*.lovable.dev wss://*.lovable.app";
const STRIPE_SCRIPT = "https://js.stripe.com https://checkout.stripe.com";
const STRIPE_CONNECT = "https://api.stripe.com https://checkout.stripe.com https://*.stripe.com";
const STRIPE_FRAME = "https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com";
const CALENDLY = "https://assets.calendly.com https://calendly.com https://*.calendly.com";
const TWILIO = "https://*.twilio.com wss://*.twilio.com https://media.twiliocdn.com";
const POSTHOG = "https://*.posthog.com https://*.i.posthog.com";

const csp = [
  "default-src 'self'",
  // Vite injects inline bootstrap scripts; Stripe/Calendly load remote scripts.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${STRIPE_SCRIPT} ${CALENDLY} ${POSTHOG}`,
  // Tailwind/runtime style injection requires unsafe-inline.
  `style-src 'self' 'unsafe-inline' ${CALENDLY} https://fonts.googleapis.com`,
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src 'self' data: blob: https: ${SUPABASE}`,
  "media-src 'self' blob: https:",
  `connect-src 'self' ${SUPABASE} ${LOVABLE} ${STRIPE_CONNECT} ${CALENDLY} ${TWILIO} ${POSTHOG} https://api.openai.com`,
  `frame-src ${STRIPE_FRAME} ${CALENDLY}`,
  "frame-ancestors 'none'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "upgrade-insecure-requests",
].join("; ");

const HEADERS: Array<[string, string]> = [
  [CSP_HEADER_NAME, csp],
  ["strict-transport-security", "max-age=63072000; includeSubDomains; preload"],
  ["x-frame-options", "DENY"],
  ["x-content-type-options", "nosniff"],
  ["referrer-policy", "strict-origin-when-cross-origin"],
  [
    "permissions-policy",
    'camera=(self), microphone=(self), geolocation=(), payment=(self "https://js.stripe.com"), usb=(), magnetometer=(), gyroscope=()',
  ],
  ["cross-origin-opener-policy", "same-origin"],
];

/**
 * Request middleware that sets security headers on every server response.
 *
 * Skips /lovable/* (preview iframe – needs to be embeddable) and OAuth popup
 * callbacks which rely on opener access.
 */
export const securityHeadersMiddleware = createMiddleware().server(async ({ next, request }) => {
  const url = new URL(request.url);
  const isExempt =
    url.pathname.startsWith("/lovable/") ||
    url.pathname.startsWith("/api/public/oauth/");

  const result = await next();
  // The middleware result exposes the underlying Response via `response`.
  // Fallback: also handle when result itself is a Response.
  const response: Response | undefined =
    (result as { response?: Response }).response ??
    (result instanceof Response ? result : undefined);

  if (!response || isExempt) return result;

  for (const [name, value] of HEADERS) {
    // Don't clobber if a route explicitly set a header (e.g. webhook needing different COOP).
    if (!response.headers.has(name)) {
      response.headers.set(name, value);
    }
  }

  return result;
});
