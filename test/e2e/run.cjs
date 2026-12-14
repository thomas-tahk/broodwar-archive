// `npm run e2e`: build each catalog, serve dist/ under the base path, run the specs against it.
//   real catalog    -> screens.cjs, items.cjs, deeplinks.cjs, player.cjs, find.cjs
//   fixture catalog -> events.cjs
//   player fixture  -> player-states.cjs (one match, every player state)
// Env: SITE_BASE (default /broodwar-archive/), E2E_ONLY=screens|items|deeplinks|player|find|results|events|player-states, OUT (screenshot dir).
const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');
const { serve } = require('./serve.cjs');

const root = path.join(__dirname, '..', '..');
const base = process.env.SITE_BASE ?? '/broodwar-archive/';
const only = process.env.E2E_ONLY;
const SUITES = [
  { catalog: 'catalog', label: 'real catalog', specs: ['screens', 'items', 'deeplinks', 'player', 'find', 'results'] },
  { catalog: 'test/fixtures/catalog', label: 'fixture catalog', specs: ['events'] },
  { catalog: 'test/fixtures/player-catalog', label: 'player-states fixture catalog', specs: ['player-states'] },
];

function build(env) {
  return spawnSync('npx', ['astro', 'build'], { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } }).status ?? 1;
}

// Async on purpose: the in-process static server must keep serving while the spec runs.
function runSpec(spec, env) {
  return new Promise((done) => {
    const child = spawn('node', [path.join('test', 'e2e', `${spec}.cjs`)], { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });
    child.on('exit', (code) => done(code ?? 1));
  });
}

async function runSuite({ catalog, label, specs }) {
  const wanted = specs.filter((s) => !only || s === only);
  if (!wanted.length) return 0;
  console.log(`\n== build (${label}) ==`);
  if (build({ SITE_BASE: base, CATALOG_DIR: catalog }) !== 0) return 1;
  const server = await serve({ dir: path.join(root, 'dist'), base });
  const siteUrl = `http://127.0.0.1:${server.address().port}${base}`;
  let failed = 0;
  for (const spec of wanted) {
    console.log(`\n== ${spec} @ ${siteUrl} ==`);
    if ((await runSpec(spec, { SITE_URL: siteUrl })) !== 0) { console.log(`FAILED: ${spec}`); failed = 1; }
  }
  server.close();
  return failed;
}

(async () => {
  let failed = 0;
  for (const suite of SUITES) failed |= await runSuite(suite);
  console.log(failed ? '\ne2e FAILED' : '\ne2e passed');
  process.exit(failed);
})();
