/** Heures des tours de contrôle, du départ à la fin comprise : les lignes pré-remplies de la feuille de secours. */
export function paperSlots(startAt: number, endAt: number, roundMin: number): number[] {
  const step = Math.max(1, roundMin) * 60_000;
  const out: number[] = [];
  for (let t = startAt; t < endAt; t += step) out.push(t);
  out.push(endAt);
  return out;
}

/** Coupe une liste en colonnes de même hauteur, la première prenant le surplus. */
export function columns<T>(list: T[], n: number): T[][] {
  const per = Math.ceil(list.length / n);
  return Array.from({ length: n }, (_, i) => list.slice(i * per, (i + 1) * per));
}
