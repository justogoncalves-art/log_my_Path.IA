// Calendario: tipos y colores (se usa en el servidor y en el navegador)

export type Guest = { name: string | null; address: string };
export type CalEvent = {
  id: string; uid: string; title: string; description: string; starts_at: string; ends_at: string; tz: string;
  color: CalColor; guests: Guest[]; video_provider: "daily" | null; video_url: string | null; status: "confirmed" | "cancelled"; sequence: number;
};

export const CAL_COLORS = {
  celeste: { label: "Celeste", bg: "#399ab8", soft: "#399ab81f" },
  opulent: { label: "Azul noche", bg: "#133039", soft: "#1330391f" },
  verde: { label: "Verde", bg: "#2f8f5b", soft: "#2f8f5b1f" },
  coral: { label: "Coral", bg: "#e0664f", soft: "#e0664f1f" },
  ambar: { label: "Ámbar", bg: "#c98a12", soft: "#c98a121f" },
  lila: { label: "Lila", bg: "#7b5cc4", soft: "#7b5cc41f" },
} as const;
export type CalColor = keyof typeof CAL_COLORS;
export const isCalColor = (v: unknown): v is CalColor => typeof v === "string" && v in CAL_COLORS;

// "America/Argentina/Buenos_Aires" → "Buenos Aires"
export const tzLabel = (tz: string) => (tz.split("/").pop() ?? tz).replace(/_/g, " ");
