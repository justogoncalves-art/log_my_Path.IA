import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getMe } from "@/lib/dal";
import { unreadCount } from "@/lib/webmail";
import { MailWatch } from "./mail-watch";
import { AdminSidebar } from "./nav";

// El panel de administración solo lo usa My Path: por ahora en español.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (me.mustChangePassword) redirect("/cambiar-contrasena");
  if (!me.isAdmin) notFound();
  const unread = await unreadCount();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <AdminSidebar badges={{ "/admin/correo": unread }} collapsed={(await cookies()).get("admin_nav")?.value === "min"} user={{ first: me.firstName, last: me.lastName }} />
      <MailWatch />
      <main className="min-w-0 flex-1 px-5 py-8 md:px-10">{children}</main>
    </div>
  );
}
