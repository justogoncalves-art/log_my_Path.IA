"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { mailStamp } from "./correo/actions";

// Revisa cada 20 s (solo con la pestaña visible) si entró un mail o cambiaron los no leídos;
// si cambió, refresca la pantalla para que aparezca solo (lista del correo y número del menú).
export function MailWatch() {
  const router = useRouter();
  const last = useRef<string | null>(null);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const s = await mailStamp().catch(() => null);
      if (!alive || !s) return;
      if (last.current !== null && s !== last.current) router.refresh();
      last.current = s;
    };
    check();
    const id = window.setInterval(check, 20_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      alive = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);
  return null;
}
