import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { env } from "@/lib/env";
import { sessionCookieOptions } from "@/lib/supabase/cookies";

// /api/cron valida su propio secreto; /api/mail/inbound, la firma del webhook de Resend
const PUBLIC_PATHS = ["/login", "/recuperar", "/auth/recuperar", "/api/cron/", "/api/health/", "/api/mail/inbound", "/r/"];

// Cuerpo de un mail recibido (se muestra en un iframe aislado del admin): sin scripts, formularios ni
// conexiones; imágenes y estilos del remitente sí. Solo se puede enmarcar desde nuestro propio sitio.
const MAIL_VIEW_CSP = [
  "default-src 'none'",
  "img-src https: data: cid:",
  "style-src 'unsafe-inline' https:",
  "font-src https: data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
  "sandbox allow-popups allow-popups-to-escape-sandbox",
].join("; ");

function buildCsp(nonce: string) {
  const isDev = process.env.NODE_ENV === "development";
  const supabase = new URL(env.supabaseUrl).origin;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // Mux: video (HLS), miniaturas y el reproductor
    "img-src 'self' blob: data: https://image.mux.com",
    "media-src 'self' blob: https://*.mux.com",
    "worker-src 'self' blob:",
    "font-src 'self'",
    `connect-src 'self' ${supabase} https://*.mux.com`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = request.nextUrl.pathname.startsWith("/api/mail/html/") ? MAIL_VIEW_CSP : buildCsp(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  // Refresca la sesión de Supabase y la propaga en las cookies de la respuesta.
  const supabase = createServerClient(env.supabaseUrl, env.supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request: { headers: requestHeaders } });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, sessionCookieOptions(options));
        }
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const isPublic = PUBLIC_PATHS.some((p) => request.nextUrl.pathname.startsWith(p));

  if (!data?.claims && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    redirect.headers.set("Content-Security-Policy", csp);
    return redirect;
  }

  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico|img/|fonts/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
