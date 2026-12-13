// Size guard for the gh-pages site (GitHub Pages hard limit 1 GB; we stop at 900 MB).
// Pure decision in decideDeploy(); the CLI measures real directories.
// CLI: node tools/pages_budget.mjs <site_dir> <folder> <build_dir>
//   prints JSON {deploy, totalAfter, notice}; exit 0 always (the caller decides).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const SITE_LIMIT_BYTES = 900 * 1024 * 1024;

const mb = (n) => (n / 1024 / 1024).toFixed(1);

// siteBytes: whole published site now. replacedBytes: the copy this deploy overwrites.
// main (the root) is never skipped: it is the real site.
export function decideDeploy({ folder, siteBytes, replacedBytes, incomingBytes, limit = SITE_LIMIT_BYTES }) {
  const totalAfter = siteBytes - replacedBytes + incomingBytes;
  if (folder === 'main' || totalAfter <= limit) return { deploy: true, totalAfter, notice: '' };
  const notice =
    `Preview for \`${folder}\` skipped: site would be ${mb(totalAfter)} MB after this deploy ` +
    `(limit ${mb(limit)} MB of the 1 GB GitHub Pages cap). Delete or close old branches to free space.`;
  return { deploy: false, totalAfter, notice };
}

export function dirBytes(dir, skip = () => false) {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip(e)) continue;
    const p = path.join(dir, e.name);
    total += e.isDirectory() ? dirBytes(p) : fs.statSync(p).size;
  }
  return total;
}

function rootFileBytes(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .reduce((n, e) => n + fs.statSync(path.join(dir, e.name)).size, 0);
}

function measure(siteDir, folder, buildDir) {
  const siteBytes = dirBytes(siteDir, (e) => e.name === '.git');
  const replacedBytes = folder === 'main' ? rootFileBytes(siteDir) : dirBytes(path.join(siteDir, folder));
  return { folder, siteBytes, replacedBytes, incomingBytes: dirBytes(buildDir) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [siteDir, folder, buildDir] = process.argv.slice(2);
  const limit = Number(process.env.PAGES_LIMIT_BYTES) || SITE_LIMIT_BYTES; // env override: script tests
  console.log(JSON.stringify(decideDeploy({ ...measure(siteDir, folder, buildDir), limit })));
}
