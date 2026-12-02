import { getMe } from "@/lib/dal";
import { isUuid } from "@/lib/staff";
import { serviceClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Descarga un adjunto: solo el admin (la lectura pasa por RLS) y con link firmado de 5 minutos
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await getMe();
  if (!me.isAdmin || !isUuid(id)) return new Response("No encontrado", { status: 404 });
  const supabase = await createClient();
  const { data: att } = await supabase.from("mail_attachments").select("storage_path, filename").eq("id", id).maybeSingle();
  const db = serviceClient();
  if (!att || !db) return new Response("No encontrado", { status: 404 });
  const download = new URL(request.url).searchParams.get("ver") === "1" ? undefined : (att as { filename: string }).filename;
  const { data } = await db.storage.from("mail").createSignedUrl((att as { storage_path: string }).storage_path, 300, download ? { download } : undefined);
  if (!data?.signedUrl) return new Response("No encontrado", { status: 404 });
  return Response.redirect(data.signedUrl, 302);
}
