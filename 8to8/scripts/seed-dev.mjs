// Remplit le magasin local (.data/dev.json) avec six équipes pour développer.
// Usage : node scripts/seed-dev.mjs [minutes avant le départ, défaut 2]
//         node scripts/seed-dev.mjs -180   (course commencée il y a 180 minutes, avec des relevés fictifs)
// Relancer ensuite `E8TO8_STORE=memory npm run dev`.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const hash = (v) => createHash('sha256').update(v).digest('hex');
const startIn = Number(process.argv[2] ?? 2);
const startAt = Date.now() + startIn * 60_000;

const TEAMS = [
  ['Atlas Runners', '#ff5a36'], ['Casa Pulse', '#22c3e6'], ['Rabat Relay', '#ff4fa3'],
  ['Team Tanger', '#3ddc84'], ['Marrakech Miles', '#b68cff'], ['Agadir Wave', '#ff9f1c'],
];
const FIRST = ['Yassine', 'Salma', 'Mehdi', 'Imane', 'Omar', 'Nadia', 'Karim', 'Hajar', 'Anas', 'Sara', 'Hamza', 'Lina', 'Reda', 'Aya', 'Ilyas', 'Meryem'];
const LAST = ['Benali', 'El Amrani', 'Tazi', 'Bennani', 'Alaoui', 'Chraibi', 'Idrissi', 'Lahlou', 'Berrada', 'Naciri', 'Fassi', 'Zniber'];

const teams = [];
const runners = [];
let bib = 1;
TEAMS.forEach(([name, color], i) => {
  const id = `team-${i + 1}`;
  teams.push({ id, name, color, logoId: null, treadmill: i + 1, captain: '', sort: i, archived: false });
  const size = 6 + (i % 3);
  for (let k = 0; k < size; k++) {
    runners.push({
      id: `runner-${i + 1}-${k + 1}`, teamId: id, firstName: FIRST[(i * 5 + k * 3) % FIRST.length], lastName: LAST[(i * 7 + k) % LAST.length],
      bib: String(bib++), photoId: null, phone: '', size: 'M', sort: k, archived: false,
    });
  }
});

// Course déjà commencée : des relais toutes les 8 à 20 minutes, entre 9 et 14 km/h.
const actions = [];
if (startIn < 0) {
  let n = 0;
  let seed = 42;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const push = (at, p) => actions.push({ ...p, id: `seed-${String(++n).padStart(5, '0')}`, at, device: 'seed', seq: n, receivedAt: at, actor: 'referee' });
  const now = Date.now();
  teams.forEach((t, i) => {
    const own = runners.filter((r) => r.teamId === t.id);
    let dam = Math.round(rnd() * 5000);
    let k = 0;
    push(startAt - 300_000 + i, { kind: 'reading', teamId: t.id, runnerId: own[0].id, dam });
    let at = startAt;
    const pace = 9.5 + rnd() * 3;
    for (;;) {
      const mins = 8 + rnd() * 12;
      at += mins * 60_000;
      if (at > now) break;
      dam += Math.round((pace + rnd() * 2 - 1) * (mins / 60) * 100);
      k += 1;
      push(at, { kind: 'reading', teamId: t.id, runnerId: own[k % own.length].id, dam });
    }
  });
  push(startAt, { kind: 'start' });
  actions.sort((a, b) => a.at - b.at).forEach((a, i) => (a.seq = i + 1));
}

mkdirSync('.data', { recursive: true });
writeFileSync('.data/dev.json', JSON.stringify({
  version: 1,
  settings: { startAt, endAt: startAt + 12 * 3_600_000 },
  teams, runners, media: [], actions, images: {},
  // Un arbitre par tapis : codes 111111, 222222… (empreinte calculée avec le secret de développement).
  referees: teams.map((t, i) => ({ id: `ref-${i + 1}`, name: `Arbitre ${i + 1}`, teamId: t.id, codeHash: hash(`${String(i + 1).repeat(6)}|dev-only-secret-dev-only-secret-dev-only`), active: true, sort: i, gen: 1 })),
  secrets: { admin: hash('admin') },
}));
console.log(`Magasin local prêt : ${teams.length} équipes, ${runners.length} coureurs, ${actions.length} actions, départ dans ${startIn} min.`);
