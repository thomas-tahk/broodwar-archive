// A small synthetic catalog big enough to page (via tools/bench/gen.mjs): few events and players, so each has > 100 matches / games.
//   const { dir, remove } = makePageableCatalog();
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
// matches games copies players maps events items
const SIZE = ['600', '1500', '3000', '30', '10', '3', '40'];

function makePageableCatalog() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bwa-e2e-'));
  const dir = path.join(tmp, 'catalog');
  const r = spawnSync('node', ['tools/bench/gen.mjs', dir, ...SIZE], { cwd: root, env: { ...process.env, REPO: root }, stdio: ['ignore', 'ignore', 'inherit'] });
  if (r.status !== 0) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error('gen.mjs failed'); }
  return { dir, remove: () => fs.rmSync(tmp, { recursive: true, force: true }) };
}

module.exports = { makePageableCatalog };
