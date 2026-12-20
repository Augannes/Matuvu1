/** Formatting helpers. Money is always handled as integer cents. */

const LOCALES: Record<string, string> = { fr: "fr-FR", ht: "fr-HT", en: "en-US" };

export function locale(lang: string): string {
  return LOCALES[lang] ?? "fr-FR";
}

export function money(cents: number | null | undefined, currency = "HTG"): string {
  if (cents === null || cents === undefined) return "—";
  const negative = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const units = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
  const frac = (abs % 100).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${units},${frac} ${currency}`;
}

/** Parse a user-typed amount ("1 234,56", "1234.5") to integer cents. Returns null when invalid. */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  const s = String(input).trim().replace(/[\s\u202f\u00a0]/g, "").replace(/HTG|USD|\$/gi, "");
  if (!s) return null;
  if (!/^-?\d+([.,]\d{0,2})?$/.test(s)) return null;
  const [int, dec = ""] = s.replace(",", ".").split(".");
  const sign = int.startsWith("-") ? -1 : 1;
  const whole = Math.abs(parseInt(int, 10));
  return sign * (whole * 100 + parseInt((dec + "00").slice(0, 2), 10));
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  const negative = cents < 0;
  const abs = Math.abs(cents);
  return `${negative ? "-" : ""}${Math.floor(abs / 100)},${(abs % 100).toString().padStart(2, "0")}`;
}

/** Weight in lb ×100 <-> text. */
export function parseWeight(input: string): number | null {
  const s = input.trim().replace(",", ".");
  if (!s) return 0;
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}

export function weight(x100: number | null | undefined): string {
  if (x100 === null || x100 === undefined) return "—";
  return `${(x100 / 100).toFixed(2).replace(".", ",")} lb`;
}

export function rate(x10000: number): string {
  return (x10000 / 10000).toFixed(2).replace(".", ",");
}

export function date(iso: string | null | undefined, lang = "fr"): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale(lang), { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function dateTime(iso: string | null | undefined, lang = "fr"): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale(lang), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function percentFromBp(bp: number): string {
  return `${(bp / 100).toString().replace(".", ",")} %`;
}
