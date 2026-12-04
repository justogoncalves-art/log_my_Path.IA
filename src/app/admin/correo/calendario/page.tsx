import { redirect } from "next/navigation";
import { hasVideo, listEvents } from "@/lib/calendar";
import { getMailbox } from "@/lib/webmail";
import { PageHeader } from "../../page-header";
import { MailTabs } from "../mail-tabs";
import { CalendarView } from "./calendar";

export const metadata = { title: "Calendario · Admin" };

const todayUtc = () => new Date().toISOString().slice(0, 10);

// Calendario de la casilla: semana Dom–Sáb de 05:00 a 24:00, mes chico y reuniones con videollamada
export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const box = await getMailbox();
  if (!box) redirect("/admin/correo");
  const sp = await searchParams;
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? "") && !Number.isNaN(Date.parse(sp.d!)) ? sp.d! : null;
  // Ventana amplia alrededor de la fecha (la semana y el mes chico se arman en el navegador con su zona horaria)
  const center = new Date(`${anchor ?? todayUtc()}T12:00:00Z`).getTime();
  const events = await listEvents(box.id, new Date(center - 50 * 86400_000).toISOString(), new Date(center + 50 * 86400_000).toISOString());
  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <PageHeader icon="calendario" eyebrow="General" title="Calendario" lead={`Reuniones y videollamadas de ${box.address}`} />
      <MailTabs />
      <CalendarView events={events} anchor={anchor} hasVideo={hasVideo()} />
    </div>
  );
}
