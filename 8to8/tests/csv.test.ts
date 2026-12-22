import { describe, expect, it } from 'vitest';
import { toCsv } from '@/core/csv';

describe('export CSV', () => {
  it('point-virgule, BOM, en-têtes', () => {
    expect(toCsv([{ equipe: 'Atlas', km: 12.5 }])).toBe('﻿equipe;km\r\nAtlas;12.5\r\n');
  });
  it('protège les points-virgules, guillemets et retours à la ligne', () => {
    expect(toCsv([{ nom: 'A;B "C"\nD' }])).toBe('﻿nom\r\n"A;B ""C""\nD"\r\n');
  });
  it("neutralise une formule de tableur", () => {
    for (const bad of ['=1+1', '+33 6', '-5', '@SUM(A1)']) expect(toCsv([{ x: bad }])).toContain(`'${bad}`);
  });
  it('un nombre négatif reste un nombre', () => {
    expect(toCsv([{ x: -2.5 }])).toBe('﻿x\r\n-2.5\r\n');
  });
  it('liste vide', () => expect(toCsv([])).toBe('﻿'));
});
