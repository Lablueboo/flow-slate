export type Favorites = { values: Set<string>; saved: boolean };
export function readFavorites(key: string, storage: () => Pick<Storage, 'getItem'>): Favorites {
  try {
    const raw: unknown = JSON.parse(storage().getItem(key) ?? '[]');
    if (!Array.isArray(raw) || !raw.every((value) => typeof value === 'string'))
      return { values: new Set(), saved: false };
    return { values: new Set(raw), saved: true };
  } catch {
    return { values: new Set(), saved: false };
  }
}
export function writeFavorites(
  key: string,
  values: Set<string>,
  storage: () => Pick<Storage, 'setItem'>,
): boolean {
  try {
    storage().setItem(key, JSON.stringify([...values]));
    return true;
  } catch {
    return false;
  }
}
