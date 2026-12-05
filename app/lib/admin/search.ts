/**
 * Shared spelling-tolerant person search.
 * Exact / prefix / contains rank highest; small edit-distance typos still match.
 */

export function sanitizeSearch(value: string) {
  return value.replace(/[,.%()\\]/g, ' ').trim().slice(0, 80);
}

/** Lowercase + NFKD + strip combining marks (accents). */
export function normalizeSearchText(value: string) {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9+]+/g, ' ')
    .trim();
}

/** Collapse to alphanumeric only (IDs / phones with different punctuation). */
export function normalizeSearchKey(value: string) {
  return normalizeSearchText(value).replace(/[^a-z0-9]+/g, '');
}

export function tokenizeSearch(value: string) {
  return normalizeSearchText(value).split(/\s+/).filter(Boolean);
}

function editDistance(a: string, b: string) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  // Bound work for desk typing: long mismatches are not useful typo candidates.
  if (Math.abs(a.length - b.length) > 2) return 99;

  const prev = new Array(b.length + 1);
  const cur = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = cur[j];
  }
  return prev[b.length];
}

/**
 * Score one query token against one candidate token.
 * Higher = better. 0 = no useful match.
 */
export function scoreToken(queryToken: string, candidateToken: string) {
  const q = normalizeSearchText(queryToken);
  const c = normalizeSearchText(candidateToken);
  if (!q || !c) return 0;

  if (q === c) return 100;
  if (c.startsWith(q)) return 80;
  if (c.includes(q)) return 60;

  const qKey = normalizeSearchKey(q);
  const cKey = normalizeSearchKey(c);
  if (qKey && cKey) {
    if (qKey === cKey) return 95;
    if (cKey.startsWith(qKey)) return 75;
    if (cKey.includes(qKey) && qKey.length >= 4) return 55;
  }

  const dist = editDistance(qKey || q, cKey || c);
  if (q.length >= 4 && dist <= 1) return 40;
  if (q.length >= 6 && dist <= 2) return 25;
  return 0;
}

function fieldTokens(fields: readonly string[]) {
  const tokens: string[] = [];
  for (const field of fields) {
    const normalized = normalizeSearchText(String(field || ''));
    if (!normalized) continue;
    tokens.push(...normalized.split(/\s+/).filter(Boolean));
    const compact = normalizeSearchKey(normalized);
    if (compact && compact !== normalized.replace(/\s+/g, '')) tokens.push(compact);
  }
  return tokens;
}

/**
 * Score a query against a list of person/string fields.
 * Every query token must match something; returns 0 when any token fails.
 */
export function scoreFields(query: string, fields: readonly string[]) {
  const q = sanitizeSearch(query);
  if (!q) return 1;

  const queryTokens = tokenizeSearch(q);
  if (!queryTokens.length) return 1;

  const candidates = fieldTokens(fields);
  if (!candidates.length) return 0;

  // Whole-query compact match for IDs / phones typed with odd punctuation.
  const queryCompact = normalizeSearchKey(q);
  const fieldCompact = normalizeSearchKey(fields.filter(Boolean).join(' '));
  let bonus = 0;
  if (queryCompact.length >= 4 && fieldCompact.includes(queryCompact)) {
    bonus += 120;
  }

  let total = bonus;
  for (const token of queryTokens) {
    let best = 0;
    for (const candidate of candidates) {
      best = Math.max(best, scoreToken(token, candidate));
      if (best >= 100) break;
    }
    if (best <= 0) return 0;
    total += best;
  }
  return total;
}

export function matchesSearch(query: string, fields: readonly string[]) {
  if (!sanitizeSearch(query)) return true;
  return scoreFields(query, fields) > 0;
}

/** Common registration / person columns used across desk search UIs. */
export function personSearchFields(person: {
  id?: string | null;
  registration_id?: string | null;
  registrationId?: string | null;
  first_name?: string | null;
  firstName?: string | null;
  middle_name?: string | null;
  middleName?: string | null;
  last_name?: string | null;
  lastName?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  secondary_phone?: string | null;
  secondaryPhone?: string | null;
  fan_number?: string | null;
  fanNumber?: string | null;
  sector?: string | null;
}): string[] {
  return [
    person.id,
    person.registration_id ?? person.registrationId,
    person.first_name ?? person.firstName,
    person.middle_name ?? person.middleName,
    person.last_name ?? person.lastName,
    person.name,
    person.email,
    person.phone,
    person.secondary_phone ?? person.secondaryPhone,
    person.fan_number ?? person.fanNumber,
    person.sector,
  ]
    .filter((value): value is string => Boolean(value))
    .map(String);
}

export function filterAndRankBySearch<T>(
  items: readonly T[],
  query: string,
  getFields: (item: T) => readonly string[],
  options?: { limit?: number },
): T[] {
  const q = sanitizeSearch(query);
  if (!q) {
    return options?.limit ? items.slice(0, options.limit) : [...items];
  }

  const scored = items
    .map((item, index) => ({
      item,
      index,
      score: scoreFields(q, getFields(item)),
    }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((row) => row.item);

  return options?.limit ? scored.slice(0, options.limit) : scored;
}
