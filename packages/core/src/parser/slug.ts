/**
 * Deterministic slug for ids derived from titles.
 *
 * Rules:
 *  - lowercase ASCII
 *  - replace runs of non-[a-z0-9] with single `_`
 *  - trim leading/trailing `_`
 *  - prepend `n_` if first char is a digit (to satisfy ID_PATTERN)
 *  - empty input -> `unit`
 */
export function slug(input: string): string {
  const cleaned = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (cleaned.length === 0) return "unit";
  if (/^[0-9]/.test(cleaned)) return `n_${cleaned}`;
  return cleaned;
}

/** Make `slug` unique within `taken` by appending `_2`, `_3`, ... */
export function uniqueSlug(base: string, taken: Set<string>): string {
  if (!taken.has(base)) {
    taken.add(base);
    return base;
  }
  let i = 2;
  while (taken.has(`${base}_${i}`)) i++;
  const out = `${base}_${i}`;
  taken.add(out);
  return out;
}
