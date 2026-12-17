/**
 * Builds a Directus update payload from an API patch. A key the caller did not
 * send stays ABSENT; a key sent as null stays null. Directus treats the two
 * differently — nulling an untouched field would silently clear it.
 */
export function toRowPatch<P extends Record<string, unknown>>(
  patch: P,
  columns: { [K in keyof P]?: string },
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(columns) as [keyof P & string, string][]) {
    if (Object.prototype.hasOwnProperty.call(patch, key) && patch[key] !== undefined) row[column] = patch[key];
  }
  return row;
}
