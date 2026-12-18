import { describe, it, expect, vi } from 'vitest';
import { slugOrId, escapeIlike, fetchBySlugOrId } from './slug';

describe('slug utilities', () => {
  it('normalizes mixed-case slugs to lowercase while keeping UUIDs intact', () => {
    expect(slugOrId('Odunlade-Adekola')).toEqual({
      col: 'slug',
      val: 'odunlade-adekola',
      raw: 'Odunlade-Adekola',
    });
    expect(slugOrId(' Kafayat-Oluwatoyin-Shafau ')).toEqual({
      col: 'slug',
      val: 'kafayat-oluwatoyin-shafau',
      raw: 'Kafayat-Oluwatoyin-Shafau',
    });
    const uuid = '4EFFD006-70BF-4878-B410-473C2B17CCCA';
    expect(slugOrId(uuid)).toEqual({ col: 'id', val: uuid, raw: uuid });
  });

  it('escapes ILIKE wildcards cleanly', () => {
    expect(escapeIlike('a_b%c\\d')).toBe('a\\_b\\%c\\\\d');
  });

  it('uses lowercase .eq() first and falls back to .ilike() if needed', async () => {
    const queryMock = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: { id: 'p-1', slug: 'Odunlade-Adekola' }, error: null });

    const res = await fetchBySlugOrId(queryMock, 'Odunlade-Adekola');
    expect(res.data).toEqual({ id: 'p-1', slug: 'Odunlade-Adekola' });
    expect(queryMock).toHaveBeenNthCalledWith(1, 'slug', 'odunlade-adekola', false);
    expect(queryMock).toHaveBeenNthCalledWith(2, 'slug', 'Odunlade-Adekola', true);
  });
});
