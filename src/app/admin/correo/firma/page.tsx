import Link from "next/link";
import { getMailbox } from "@/lib/webmail";
import { PageHeader } from "../../page-header";
import { MailboxForm } from "../mailbox-form";

export const metadata = { title: "Firma · Correo · Admin" };

export default async function SignaturePage() {
  const box = await getMailbox();
  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <Link href="/admin/correo" className="text-sm text-muted hover:text-ink">
        ← Correo
      </Link>
      <div className="mt-3">
        <PageHeader icon="lapiz" eyebrow="Correo" title="Firma y casilla" lead="Datos de la casilla y la firma que va al final de cada mail." />
      </div>
      <div className="mt-8">
        <MailboxForm mailbox={box} />
      </div>
    </div>
  );
}
