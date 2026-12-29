export const FORBIDDEN_RECORD_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

/**
 * Returns `true` when `key` is a non-empty string that cannot collide with
 * `Object.prototype` properties or prototype-mutation keys (`__proto__`,
 * `constructor`, `prototype`).
 */
export function isSafeRecordKey(key: string): boolean {
  if (typeof key !== 'string') return false;
  const trimmed = key.trim();
  if (!trimmed) return false;
  if (FORBIDDEN_RECORD_KEYS.has(trimmed)) return false;
  if (trimmed in Object.prototype) return false;
  return true;
}

/**
 * Safely reads an own property from a plain record, returning `undefined`
 * for inherited `Object.prototype` keys (such as `constructor` or `toString`),
 * missing keys, or nullish records.
 */
export function getOwnRecordValue<T>(
  record: Readonly<Record<string, T>> | null | undefined,
  key: string | null | undefined,
): T | undefined {
  if (!record || typeof key !== 'string') return undefined;
  return Object.hasOwn(record, key) ? record[key] : undefined;
}
