/** Trim + lowercase one tag. Non-strings pass through so the validators can reject them. */
export function normalizeTag(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

/** Normalize every tag, then drop duplicates (["Egypt", " egypt "] -> ["egypt"]). */
export function normalizeTags(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return [...new Set(value.map(normalizeTag))];
}

export const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
