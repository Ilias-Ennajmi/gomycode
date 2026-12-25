import { describe, expect, it } from 'vitest';
import { onDuty } from '@/core/referees';

const ref = (id: string, over: Record<string, unknown> = {}) => ({ id, teamId: 'A', extraTeamIds: null, active: true, sort: 0, reserve: false, ...over });

describe("l'arbitre au tapis", () => {
  const main = ref('main');
  const sub = ref('sub', { reserve: true, sort: 1 });
  it('par défaut, le titulaire, même si le remplaçant est classé avant', () => {
    expect(onDuty([ref('sub', { reserve: true, sort: 0 }), ref('main', { sort: 5 })], [], 'A')).toBe('main');
  });
  it('le dernier qui a pris le tapis', () => {
    const acts = [{ kind: 'duty', teamId: 'A', holderId: 'sub' }];
    expect(onDuty([main, sub], acts, 'A')).toBe('sub');
    expect(onDuty([main, sub], [...acts, { kind: 'duty', teamId: 'A', holderId: 'main' }], 'A')).toBe('main');
  });
  it("une prise de tapis d'un autre tapis ou annulée ne compte pas", () => {
    expect(onDuty([main, sub], [{ kind: 'duty', teamId: 'B', holderId: 'sub' }], 'A')).toBe('main');
    expect(onDuty([main, sub], [{ kind: 'duty', teamId: 'A', holderId: 'sub', voided: true }], 'A')).toBe('main');
  });
  it('désactivé, il rend le tapis au titulaire', () => {
    expect(onDuty([main, { ...sub, active: false }], [{ kind: 'duty', teamId: 'A', holderId: 'sub' }], 'A')).toBe('main');
  });
  it('sans titulaire, le remplaçant ; sans personne, null', () => {
    expect(onDuty([sub], [], 'A')).toBe('sub');
    expect(onDuty([sub], [], 'B')).toBeNull();
  });
  it('un remplaçant de plusieurs tapis peut tenir un tapis de secours', () => {
    const floating = ref('f', { teamId: 'B', extraTeamIds: ['A'], reserve: true });
    expect(onDuty([main, floating], [{ kind: 'duty', teamId: 'A', holderId: 'f' }], 'A')).toBe('f');
  });
});
