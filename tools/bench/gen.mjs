// usage: REPO=<worktree> node gen.mjs <out> <matches> <games> <copies> <players> <maps> <events> <items>
import fs from 'node:fs'; import path from 'node:path';
const REPO = process.env.REPO;
const { parse, stringify } = await import(`${REPO}/node_modules/yaml/dist/index.js`);
const [out, M, G, C, P, MP, E, I] = [process.argv[2], ...process.argv.slice(3).map(Number)];
let seed = 42; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const src = path.join(REPO, 'catalog');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });
const rd = (f) => parse(fs.readFileSync(path.join(src, f), 'utf8'));
const _rds = fs.readdirSync; fs.readdirSync = (p, ...a) => { const r = _rds(p, ...a); return Array.isArray(r) && typeof r[0] === 'string' ? r.filter((x) => x.endsWith('.yaml') || !x.startsWith('.') && !x.includes('.')) : r; };
const wr = (f, d) => { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), stringify(d)); };
const pad = (n, w = 5) => String(n).padStart(w, '0');
const tpl = { event: fs.readdirSync(`${src}/events`).map((f) => rd(`events/${f}`)), player: rd('players/boxer.yaml'), map: rd('maps/incubus.yaml'),
  match: fs.readdirSync(`${src}/matches/2001-sky-osl`).map((f) => rd(`matches/2001-sky-osl/${f}`)).filter((m) => m.games.length && m.games.every((g) => g.copies.length)),
  item: fs.readdirSync(`${src}/items`).map((f) => rd(`items/${f}`)) };
const existingEv = tpl.event.length;
for (let i = 0; i < P; i++) wr(`players/sp${pad(i, 4)}.yaml`, { ...tpl.player, id: `sp${pad(i, 4)}`, name: `Player${pad(i, 4)}`, hangul: '선수' + i });
for (let i = 0; i < MP; i++) wr(`maps/sm${pad(i, 3)}.yaml`, { ...tpl.map, id: `sm${pad(i, 3)}`, name: `Map ${i}` });
const evIds = [];
for (let i = 0; i < E; i++) { const t = tpl.event[i % existingEv]; const id = `s${pad(i, 3)}-event`; evIds.push(id); wr(`events/${id}.yaml`, { ...t, id, name: `${t.name} synthetic ${i}`, year: 1999 + (i % 14), series: t.series }); }
const zipf = (n) => Math.min(n - 1, Math.floor(n * rnd() ** 3)); // skewed: low ids hot
let ytn = 0; const yt = () => { let s = ''; let n = ytn++; for (let k = 0; k < 11; k++) { s += 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'[n % 64]; n = Math.floor(n / 64); } return s; };
const perMatchG = G / M, perGameC = C / G; let gAcc = 0, cAcc = 0;
for (let i = 0; i < M; i++) {
  const t = tpl.match[i % tpl.match.length]; const ev = evIds[i % E]; const id = `m${pad(i)}`;
  let a = zipf(P), b = zipf(P); if (a === b) b = (a + 1) % P; const pa = `sp${pad(a, 4)}`, pb = `sp${pad(b, 4)}`;
  gAcc += perMatchG; const ng = Math.max(1, Math.round(gAcc)); gAcc -= ng;
  const games = [];
  for (let s = 0; s < ng; s++) {
    const tg = t.games[s % t.games.length]; cAcc += perGameC; const nc = Math.max(0, Math.round(cAcc)); cAcc -= nc;
    const copies = []; for (let k = 0; k < nc; k++) copies.push({ ...tg.copies[k % tg.copies.length], url: `https://www.youtube.com/watch?v=${yt()}` });
    games.push({ ...tg, set: s + 1, map: `sm${pad(zipf(MP), 3)}`, winner: rnd() < 0.5 ? pa : pb, copies });
  }
  wr(`matches/${ev}/${id}.yaml`, { ...t, id, event: ev, date: `${1999 + ((i % E) % 14)}-06-${pad(1 + (i % 28), 2)}`, players: [pa, pb], winner: games[0].winner, score: null, format: null, games });
}
for (let i = 0; i < I; i++) { const t = tpl.item[i % tpl.item.length]; const id = `si${pad(i, 4)}`;
  wr(`items/${id}.yaml`, { ...t, id, title: `${t.title} #${i}`, links: { about: [`player:sp${pad(zipf(P), 4)}`], from: [`event:${evIds[i % E]}`] } }); }
