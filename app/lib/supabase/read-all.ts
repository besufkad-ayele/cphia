// The database API returns at most 1,000 rows per request, including rows embedded in
// another table's results, and it cuts the rest without any error. Anything that can pass
// 1,000 people (a shift, a team, an event) must be read page by page with readAll.

export const pageSize = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/**
 * Reads every row. `page(from, to)` must return the same query with `.range(from, to)` and
 * an ORDER BY that ends in a unique column (such as id), so pages never overlap or skip.
 */
export async function readAll<T>(page: (from: number, to: number) => Page<T>) {
  const data: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const result = await page(from, from + pageSize - 1);
    if (result.error) return { data, error: result.error as { message: string; code?: string } };
    const rows = result.data ?? [];
    data.push(...rows);
    if (rows.length < pageSize) return { data, error: null };
  }
}

/** Splits a long id list so `.in()` filters stay within URL length limits. */
export function chunks<T>(items: T[], size = 100) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
