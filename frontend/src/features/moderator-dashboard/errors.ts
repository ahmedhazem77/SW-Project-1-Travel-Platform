import { ApiError } from "@/lib/api";

export interface FormErrors {
  fields: Record<string, string>;
  general: string | null;
}

interface ValidationNode {
  property?: string;
  constraints?: Record<string, string>;
  children?: ValidationNode[];
}

function flatten(node: ValidationNode, prefix: string, out: [string, string][]) {
  const path = node.property ? (prefix ? `${prefix}.${node.property}` : node.property) : prefix;
  for (const message of Object.values(node.constraints ?? {})) out.push([path, message]);
  for (const child of node.children ?? []) flatten(child, path, out);
}

/**
 * Turns a backend error into per-field messages (GEN-02). Handles class-validator
 * strings ("departureLocal must be ...") and ValidationError objects; anything
 * that does not name a known field becomes the general message.
 */
export function parseError(error: unknown, known: string[] = []): FormErrors {
  if (!(error instanceof ApiError)) {
    return { fields: {}, general: "Something went wrong. Check your connection and try again." };
  }
  const raw =
    error.details && typeof error.details === "object" && "message" in error.details
      ? (error.details as { message: unknown }).message
      : error.message;
  const pairs: [string | null, string][] = [];
  const items = Array.isArray(raw) ? raw : [raw];
  for (const item of items) {
    if (typeof item === "string") {
      const root = item.split(" ")[0].split(".")[0].replace(/\[\d+\]$/, "");
      pairs.push([known.includes(root) ? root : null, item]);
    } else if (item && typeof item === "object") {
      const flat: [string, string][] = [];
      flatten(item as ValidationNode, "", flat);
      for (const [path, message] of flat) {
        const root = path.split(".")[0];
        pairs.push([known.includes(root) ? root : null, message]);
      }
    }
  }
  const fields: Record<string, string> = {};
  const general: string[] = [];
  for (const [field, message] of pairs) {
    if (field) fields[field] = fields[field] ? `${fields[field]}; ${message}` : message;
    else general.push(message);
  }
  if (pairs.length === 0) general.push(error.message);
  return { fields, general: general.length ? general.join(" ") : null };
}

export const NO_ERRORS: FormErrors = { fields: {}, general: null };

/** Whole major units to minor units without float drift ("12.34" -> 1234). */
export function toMinor(value: string): number | null {
  const text = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, cents = ""] = text.split(".");
  return Number(whole) * 100 + Number(cents.padEnd(2, "0"));
}

export function fromMinor(minor: number): string {
  return (minor / 100).toFixed(2);
}
