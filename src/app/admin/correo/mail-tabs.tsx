import { Tabs } from "../tabs";

// Correo y Calendario: dos pestañas de la misma sección
export function MailTabs() {
  return (
    <div className="mt-5 max-w-fit">
      <Tabs
        tabs={[
          { href: "/admin/correo", label: "Correo", icon: "mail", exact: true },
          { href: "/admin/correo/calendario", label: "Calendario", icon: "calendario" },
        ]}
      />
    </div>
  );
}
