export interface ReferenceParent {
  id: string;
  code: string;
  name: string;
}

export interface Country extends ReferenceParent {
  currency: string;
}

export interface City extends ReferenceParent {
  country: ReferenceParent;
}

interface ReferencePage<T> {
  data?: T[];
  items?: T[];
  pagination?: { totalPages?: number };
  meta?: { totalPages?: number };
  totalPages?: number;
}

// Reference endpoints are paginated independently of itinerary search.
export async function getReferenceList<T extends ReferenceParent>(
  request: (path: string) => Promise<ReferencePage<T>>,
  path: string,
  filters: Record<string, string> = {},
): Promise<T[]> {
  const limit = 10;
  const records: T[] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= 1000; page++) {
    const query = new URLSearchParams({ ...filters, page: String(page), limit: String(limit) });
    const response = await request(`${path}?${query}`);
    const rows = response.data ?? response.items;
    if (!Array.isArray(rows)) throw new Error("Invalid reference data response");
    for (const row of rows) {
      if (seen.has(row.id)) throw new Error("Repeated reference page");
      seen.add(row.id);
      records.push(row);
    }
    const totalPages = response.pagination?.totalPages ?? response.meta?.totalPages ?? response.totalPages;
    if (rows.length === 0 || (typeof totalPages === "number" ? page >= totalPages : rows.length < limit)) {
      return records;
    }
  }
  throw new Error("Reference data pagination exceeded its safety limit");
}