import type { NextConfig } from "next";

// Cabeceras de seguridad para todas las rutas. La CSP (con nonce) la arma src/proxy.ts.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    // El cuerpo de los mails del admin se muestra en un iframe propio: ahí se permite enmarcar desde el mismo sitio
    return [
      { source: "/((?!api/mail/html/).*)", headers: securityHeaders },
      {
        source: "/api/mail/html/:path*",
        headers: [...securityHeaders.filter((h) => h.key !== "X-Frame-Options"), { key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
    ];
  },
};

export default nextConfig;
