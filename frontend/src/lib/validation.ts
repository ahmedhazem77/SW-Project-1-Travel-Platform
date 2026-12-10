// Mirrors the backend rule (ACC-01 / ACC-07a / ACC-08).
export function passwordError(value: string): string | null {
  if (value.length < 8) return "Password must be at least 8 characters";
  if (value.length > 72) return "Password must be at most 72 characters";
  if (!/[A-Za-z]/.test(value)) return "Password must include at least one letter";
  if (!/\d/.test(value)) return "Password must include at least one digit";
  return null;
}