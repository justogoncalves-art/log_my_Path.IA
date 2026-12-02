// Formato de los mails (sin datos del servidor): lo usan el envío y la vista previa de la firma.

export type Signature = { name?: string; role?: string; org?: string; phone?: string; web?: string; email?: string; linkedin?: string; note?: string };

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// Texto escrito en el editor → HTML (párrafos, saltos y links)
export function textToHtml(text: string) {
  return escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#399ab8">$1</a>')
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

export function signatureHtml(s: Signature) {
  if (!s.name) return "";
  const e = (v?: string) => escapeHtml((v ?? "").trim());
  const line = (label: string, value: string) => `<span style="color:#6b7f86">${label}</span> ${value}`;
  const contact = [
    s.phone ? line("T", `<a href="tel:${e(s.phone).replace(/\s/g, "")}" style="color:#1f2a2e;text-decoration:none">${e(s.phone)}</a>`) : "",
    s.email ? line("E", `<a href="mailto:${e(s.email)}" style="color:#1f2a2e;text-decoration:none">${e(s.email)}</a>`) : "",
    s.web ? line("W", `<a href="${e(safeUrl(s.web))}" style="color:#399ab8;text-decoration:none">${e(s.web.replace(/^https?:\/\//, ""))}</a>`) : "",
    s.linkedin ? `<a href="${e(safeUrl(s.linkedin))}" style="color:#399ab8;text-decoration:none">LinkedIn</a>` : "",
  ].filter(Boolean);
  return `<table cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:#1f2a2e">
<tr><td style="border-left:3px solid #399ab8;padding-left:12px">
<div style="font-size:15px;font-weight:bold;color:#133039">${e(s.name)}</div>
${s.role ? `<div style="color:#4a5d63">${e(s.role)}</div>` : ""}
<div style="margin-top:6px;font-weight:bold;letter-spacing:1px;color:#133039">${e(s.org || "MY PATH")}<span style="color:#399ab8">.IA</span></div>
${contact.length ? `<div style="margin-top:4px">${contact.join(" &nbsp;·&nbsp; ")}</div>` : ""}
</td></tr>
${s.note ? `<tr><td style="padding-top:10px;font-size:11px;color:#8a9aa0">${e(s.note)}</td></tr>` : ""}
</table>`;
}

export function composeHtml(bodyText: string, signature: string, quoted: string) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#1f2a2e">${textToHtml(bodyText)}${signature}${quoted}</div>`;
}

