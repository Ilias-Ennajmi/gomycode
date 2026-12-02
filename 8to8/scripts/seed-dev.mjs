// Remplit le magasin local (.data/dev.json) avec six équipes pour développer.
// Usage : node scripts/seed-dev.mjs [minutes avant le départ, défaut 2]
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

mkdirSync('.data', { recursive: true });
writeFileSync('.data/dev.json', JSON.stringify({
  version: 1,
  settings: { startAt, endAt: startAt + 12 * 3_600_000 },
  teams, runners, media: [], actions: [], images: {},
  secrets: { admin: hash('admin'), referee: hash('1234') },
}));
console.log(`Magasin local prêt : ${teams.length} équipes, ${runners.length} coureurs, départ dans ${startIn} min.`);
