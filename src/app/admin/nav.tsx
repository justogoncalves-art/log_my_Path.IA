"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logout } from "@/app/actions/auth";
import { Brand, BrandMark } from "@/components/brand";
import { Icon } from "@/components/icon";

const GROUPS = [
  { title: "General", items: [{ href: "/admin", label: "Resumen", icon: "resumen" }, { href: "/admin/correo", label: "Correo", icon: "mail" }, { href: "/admin/estado", label: "Estado", icon: "estado" }] },
  { title: "Gestión", items: [{ href: "/admin/organizaciones", label: "Organizaciones", icon: "orgs" }, { href: "/admin/alta", label: "Alta de personas", icon: "alta" }] },
  { title: "Contenido", items: [{ href: "/admin/programas", label: "Programas", icon: "programas" }, { href: "/admin/campus", label: "Campus", icon: "campus" }] },
];

// Menú lateral del admin. En pantallas medianas o más grandes se puede minimizar a una columna de íconos;
// la preferencia queda en la cookie admin_nav para que la página ya cargue así.
export function AdminSidebar({ badges, collapsed: initial, user }: { badges: Record<string, number>; collapsed: boolean; user: { first: string; last: string } }) {
  const [collapsed, setCollapsed] = useState(initial);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `admin_nav=${next ? "min" : "full"}; path=/; max-age=31536000; samesite=lax`;
  };
  const mini = collapsed ? "md:hidden" : "";
  return (
    <nav
      aria-label="Administración"
      className={`flex shrink-0 flex-col gap-6 bg-opulent px-4 py-6 text-oat transition-[width] duration-200 md:sticky md:top-0 md:h-screen ${collapsed ? "md:w-[76px] md:px-3" : "md:w-64"}`}
    >
      <div className={`flex items-center justify-between gap-2 ${collapsed ? "md:flex-col md:gap-4" : ""}`}>
        <Link href="/admin" className="px-2" title="Resumen">
          <span className={mini}>
            <Brand compact />
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.25em] text-[#9fb7bf]">Administración</p>
          </span>
          {collapsed ? (
            <span className="hidden md:inline">
              <BrandMark size={34} />
            </span>
          ) : null}
        </Link>
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Mostrar menú" : "Minimizar menú"}
          aria-expanded={!collapsed}
          title={collapsed ? "Mostrar menú" : "Minimizar menú"}
          className="hidden size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#9fb7bf] hover:bg-white/10 hover:text-white md:inline-flex"
        >
          <Icon name={collapsed ? "der" : "izq"} size={18} />
        </button>
      </div>
      <AdminNav badges={badges} collapsed={collapsed} />
      <div className={`mt-auto flex items-center gap-3 rounded-xl bg-white/5 px-3 py-3 ${collapsed ? "md:flex-col md:px-0 md:py-2" : ""}`}>
        <span title={`${user.first} ${user.last}`} className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-celeste/25 font-display text-sm font-bold text-white">
          {user.first.slice(0, 1)}
          {user.last.slice(0, 1)}
        </span>
        <span className={`min-w-0 ${mini}`}>
          <span className="block truncate font-display text-sm text-white">
            {user.first} {user.last}
          </span>
          <span className="block text-xs text-[#9fb7bf]">Admin de My Path</span>
        </span>
        <form action={logout} className={collapsed ? "md:ml-0 ml-auto" : "ml-auto"}>
          <button type="submit" title="Salir" className="cursor-pointer rounded-md px-2 py-1 font-display text-xs text-[#9fb7bf] hover:bg-white/10 hover:text-white">
            <span className={mini}>Salir</span>
            {collapsed ? (
              <span className="hidden md:inline">
                <Icon name="salir" size={17} />
              </span>
            ) : null}
          </button>
        </form>
      </div>
    </nav>
  );
}

export function AdminNav({ badges = {}, collapsed = false }: { badges?: Record<string, number>; collapsed?: boolean }) {
  const path = usePathname();
  const mini = collapsed ? "md:hidden" : "";
  const isActive = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <div className="flex flex-col gap-5">
      {GROUPS.map((g) => (
        <div key={g.title}>
          <p className={`mb-1.5 px-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#7f9ba4] ${mini}`}>{g.title}</p>
          {collapsed ? <hr className="mb-2 hidden border-white/10 md:block" /> : null}
          <ul className="flex flex-col gap-0.5">
            {g.items.map((n) => {
              const active = isActive(n.href);
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? n.label : undefined}
                    className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 font-display text-sm transition-colors ${collapsed ? "md:justify-center md:px-0" : ""} ${
                      active ? "bg-white text-opulent shadow-sm" : "text-[#d6e3e7] hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <Icon name={n.icon} />
                    <span className={mini}>{n.label}</span>
                    {badges[n.href] ? (
                      <span
                        className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${active ? "bg-opulent text-white" : "bg-celeste text-white"} ${
                          collapsed ? "md:absolute md:-right-1 md:-top-1 md:ml-0 md:px-1.5 md:text-[10px]" : ""
                        }`}
                      >
                        {badges[n.href] > 99 ? "99+" : badges[n.href]}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function NavIcon({ name }: { name: string }) {
  return <Icon name={name} />;
}
