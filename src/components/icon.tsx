// Íconos de línea (24×24, trazo actual). Compartidos por el admin y la vista del docente.
export const ICONS: Record<string, React.ReactNode> = {
  resumen: <path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 4v3h6V4z" />,
  estado: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  orgs: <path d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6M9 10h.01M15 10h.01" />,
  alta: <path d="M15 19a6 6 0 0 0-12 0M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M22 11h-6" />,
  programas: <path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM4 21V5M10 8l4 2.5-4 2.5z" />,
  campus: <path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5M22 9v6" />,
  volver: <path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5" />,
  mail: <path d="M3 6h18v12H3zM3 7l9 6 9-6" />,
  clases: <path d="M4 4h16v12H4zM8 20h8M12 16v4" />,
  personas: <path d="M17 20a5 5 0 0 0-10 0M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M21 20a4 4 0 0 0-3-3.9M3 20a4 4 0 0 1 3-3.9" />,
  subir: <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />,
  revisar: <path d="M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11" />,
  globo: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9" />,
  video: <path d="M3 6h12v12H3zM15 10l6-3v10l-6-3" />,
  grafico: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  ia: <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" />,
  libro: <path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z" />,
  archivo: <path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6" />,
  reloj: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2" />,
  check: <path d="M20 6 9 17l-5-5" />,
  alerta: <path d="M12 3 2 20h20zM12 10v4M12 17h.01" />,
  corazon: <path d="M12 20s-7-4.4-9-8.6C1.6 8.3 3.6 5 6.8 5c2 0 3.3 1.1 5.2 3 1.9-1.9 3.2-3 5.2-3 3.2 0 5.2 3.3 3.8 6.4C19 15.6 12 20 12 20z" />,
  brujula: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M15.5 8.5l-2 5-5 2 2-5z" />,
  comparar: <path d="M4 6h10M4 12h16M4 18h7M17 3v6M20 15v6" />,
  bandeja: <path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5" />,
  enviar: <path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" />,
  archivar: <path d="M3 4h18v4H3zM5 8v12h14V8M10 12h4" />,
  papelera: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  clip: <path d="M21 11.5l-8.5 8.5a5 5 0 0 1-7-7L14 4.5a3.5 3.5 0 0 1 5 5L10.5 18a2 2 0 0 1-3-3L15 7.5" />,
  responder: <path d="M10 8 4 13l6 5M4 13h11a5 5 0 0 1 5 5v1" />,
  todos: <path d="M11 8l-6 5 6 5M7 8l-6 5 6 5M5 13h10a5 5 0 0 1 5 5v1" />,
  reenviar: <path d="M14 8l6 5-6 5M20 13H9a5 5 0 0 0-5 5v1" />,
  lapiz: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  bloquear: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M5.6 5.6l12.8 12.8" />,
  sobre: <path d="M3 6h18v12H3zM3 7l9 6 9-6" />,
  calendario: <path d="M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  mas: <path d="M12 5v14M5 12h14" />,
  izq: <path d="M15 18l-6-6 6-6" />,
  der: <path d="M9 18l6-6-6-6" />,
  salir: <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />,
  panel: <path d="M4 4h16v16H4zM9 4v16" />,
};


export function Icon({ name, size = 18, className = "shrink-0" }: { name: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {ICONS[name]}
    </svg>
  );
}
