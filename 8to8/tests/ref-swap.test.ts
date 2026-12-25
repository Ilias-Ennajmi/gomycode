import { describe, expect, it } from 'vitest';
import { onDuty, swapPosts } from '@/core/referees';
import type { Referee } from '@/core/types';

const ref = (id: string, teamId: string, more: Partial<Referee> = {}): Referee => ({ id, name: id, teamId, codeHash: 'h' + id, codeSeal: 's' + id, active: true, sort: 0, gen: 1, ...more } as Referee);

describe("échange de poste entre deux arbitres", () => {
  it('deux titulaires échangent leur tapis et gardent nom et code', () => {
    const [a, b] = swapPosts(ref('A', 't1'), ref('B', 't3'), 1000);
    expect([a.teamId, b.teamId]).toEqual(['t3', 't1']);
    expect([a.name, a.codeHash, b.name, b.codeHash]).toEqual(['A', 'hA', 'B', 'hB']);
    expect([a.prevTeamId, a.movedAt, b.prevTeamId]).toEqual(['t1', 1000, 't3']);
  });
  it('un remplaçant devient titulaire, avec les tapis de secours qui suivent le poste', () => {
    const [a, b] = swapPosts(ref('A', 't1'), ref('R', 't2', { reserve: true, extraTeamIds: ['t1', 't3'] }), 1000);
    expect([a.reserve, a.teamId, a.extraTeamIds]).toEqual([true, 't2', ['t1', 't3']]);
    expect([!!b.reserve, b.teamId, b.extraTeamIds ?? []]).toEqual([false, 't1', []]);
  });
  it("après l'échange, l'arbitre au tapis est le nouveau titulaire, même si l'ancien l'avait pris", () => {
    const [a, b] = swapPosts(ref('A', 't1'), ref('B', 't3'), 1000);
    expect(onDuty([a, b], [{ kind: 'duty', teamId: 't1', holderId: 'A' }], 't1')).toBe('B');
    expect(onDuty([a, b], [], 't3')).toBe('A');
  });
});
