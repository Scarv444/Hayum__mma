/* The customer's saved default delivery address (stored in profiles.default_address).
   Plain module with no imports, so it is easy to test and safe to use anywhere.
   Per-order notes are deliberately not part of it. */
export type SavedAddress = { name: string; phone: string; house: string; city: string; address: string; landmark: string; pin: string };

const KEYS = ['name', 'phone', 'house', 'address', 'landmark', 'pin'] as const;   // required
/* city is optional when reading: addresses saved before the City field existed have none (the customer just fills it in) */

/** Turns whatever the database returned into a SavedAddress, or null if it is missing or malformed (the form is then simply empty). */
export function parseSavedAddress(raw: unknown): SavedAddress | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const out = { city: '' } as SavedAddress;
  for (const k of KEYS) {
    if (typeof o[k] !== 'string') return null;
    out[k] = (o[k] as string).slice(0, 300);
  }
  out.city = typeof o.city === 'string' ? o.city.slice(0, 300) : '';
  return out;
}
