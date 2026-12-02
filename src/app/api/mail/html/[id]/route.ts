import { getMe } from "@/lib/dal";
import { isUuid } from "@/lib/staff";
import { escapeHtml, getMessage } from "@/lib/webmail";

// Muestra el cuerpo de un mail dentro de un iframe aislado (sandbox, sin scripts).
// La CSP de esta ruta la arma src/proxy.ts: nada de scripts ni formularios; imágenes y estilos sí.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await getMe();
  if (!me.isAdmin || !isUuid(id)) return new Response("No encontrado", { status: 404 });
  const m = await getMessage(id);
  if (!m) return new Response("No encontrado", { status: 404 });
  const body = m.html_body
    ? m.html_body.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<base[^>]*>/gi, "")
    : `<pre style="white-space:pre-wrap;font:14px/1.55 Arial,Helvetica,sans-serif;margin:0">${escapeHtml(m.text_body ?? "")}</pre>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{margin:0;padding:4px 2px;font:14px/1.55 Arial,Helvetica,sans-serif;color:#1f2a2e;word-wrap:break-word}img{max-width:100%;height:auto}blockquote{margin:8px 0;padding-left:12px;border-left:3px solid #d9dfe1;color:#5b6b70}</style></head><body>${body}</body></html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
