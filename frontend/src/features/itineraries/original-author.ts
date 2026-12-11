import { serverApiFetch } from "@/lib/api.server";

type AuthorProfile = { author: { id: string; displayName: string | null } };

// Resolve the original author independently of the source itinerary's visibility.
export async function getOriginalAuthorName(id?: string | null): Promise<string | null> {
  if (!id || !/^[a-f\d]{24}$/i.test(id)) return null;
  try {
    const profile = await serverApiFetch<AuthorProfile>(`/authors/${encodeURIComponent(id)}?page=1&limit=1`);
    return profile.author?.id === id ? profile.author.displayName || null : null;
  } catch {
    return null;
  }
}
