import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import YAML from 'yaml';
import { decideDeploy, dirBytes, SITE_LIMIT_BYTES } from '../tools/pages_budget.mjs';

const workflow = (name) => YAML.parse(fs.readFileSync(`.github/workflows/${name}`, 'utf8'));
const runs = (wf) => Object.values(wf.jobs).flatMap((j) => j.steps.map((s) => s.run).filter(Boolean));

test('pages.yml deploys every branch except gh-pages, and prunes on delete / PR close', () => {
  const wf = workflow('pages.yml');
  const on = wf.on;
  assert.deepEqual(Object.keys(on).sort(), ['delete', 'pull_request', 'push', 'workflow_dispatch']);
  assert.deepEqual(on.push['branches-ignore'], ['gh-pages']);
  assert.deepEqual(on.pull_request.types, ['closed']);
  assert.match(wf.jobs.prune.if, /'delete'/);
  assert.match(wf.jobs.prune.if, /head\.repo\.full_name == github\.repository/);
  assert.match(runs({ jobs: { prune: wf.jobs.prune } }).join('\n'), /deploy_pages\.sh --prune "\$BRANCH"/);
  assert.doesNotMatch(wf.jobs.deploy.if, /delete|pull_request/);
});

test('pages.yml builds under the branch path and publishes dist to gh-pages', () => {
  const cmds = runs(workflow('pages.yml')).join('\n');
  assert.match(cmds, /SITE_BASE="\$base" npm run build/);
  assert.match(cmds, /else base="[^"]*"; export SITE_NOINDEX=1; fi/);
  assert.match(cmds, /tools\/deploy_pages\.sh "\$BRANCH" dist/);
});

test('SITE_BASE moves every link under the preview path', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-dist-'));
  try {
    execSync(`npm run build -- --outDir ${out}`, {
      stdio: 'pipe',
      env: { ...process.env, SITE_BASE: '/broodwar-archive/some-branch/' },
    });
    const bad = [];
    for (const f of htmlFiles(out)) {
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/\b(?:href|src)="(\/[^"]*)"/g)) {
        if (!m[1].startsWith('/broodwar-archive/some-branch/')) bad.push(`${f}: ${m[1]}`);
      }
    }
    assert.deepEqual(bad, []);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('ci.yml runs on push and pull_request, with validate, test, build', () => {
  const wf = workflow('ci.yml');
  assert.ok('push' in wf.on && 'pull_request' in wf.on);
  const cmds = runs(wf);
  for (const c of ['npm run validate', 'npm test', 'npm run build']) {
    assert.ok(cmds.includes(c), c);
  }
});

const htmlFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? htmlFiles(p) : p.endsWith('.html') ? [p] : [];
  });

test('default-catalog build emits only base-prefixed root-relative URLs', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-dist-'));
  try {
    execSync(`npm run build -- --outDir ${out}`, { stdio: 'pipe' });
    assert.ok(fs.existsSync(path.join(out, 'index.html')));
    const bad = [];
    for (const f of htmlFiles(out)) {
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/\b(?:href|src)="(\/[^"]*)"/g)) {
        if (!m[1].startsWith('/broodwar-archive/')) bad.push(`${f}: ${m[1]}`);
      }
    }
    assert.deepEqual(bad, []);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

const MB = 1024 * 1024;
const FULL = 486 * MB; // full-catalog dist, docs/chief/research/m3-scale.md

test('size guard: a second full-catalog copy would pass 900 MB and is skipped with a notice', () => {
  const r = decideDeploy({ folder: 'feat-x', siteBytes: FULL, replacedBytes: 0, incomingBytes: FULL });
  assert.equal(r.deploy, false);
  assert.equal(r.totalAfter, 2 * FULL);
  assert.match(r.notice, /feat-x.*skipped.*972\.0 MB.*900\.0 MB/);
});

test('size guard: small previews beside a full main are fine; exactly the limit passes', () => {
  assert.equal(decideDeploy({ folder: 'b', siteBytes: FULL, replacedBytes: 0, incomingBytes: 400 * MB }).deploy, true);
  const edge = decideDeploy({ folder: 'b', siteBytes: 500 * MB, replacedBytes: 0, incomingBytes: 400 * MB });
  assert.equal(edge.deploy, true);
  assert.equal(edge.totalAfter, SITE_LIMIT_BYTES);
  assert.equal(decideDeploy({ folder: 'b', siteBytes: 500 * MB, replacedBytes: 0, incomingBytes: 400 * MB + 1 }).deploy, false);
});

test('size guard: redeploying an existing preview counts only the growth', () => {
  const r = decideDeploy({ folder: 'b', siteBytes: 880 * MB, replacedBytes: 400 * MB, incomingBytes: 410 * MB });
  assert.equal(r.deploy, true);
  assert.equal(r.totalAfter, 890 * MB);
});

test('size guard: main is never skipped', () => {
  assert.equal(decideDeploy({ folder: 'main', siteBytes: 899 * MB, replacedBytes: 1, incomingBytes: FULL }).deploy, true);
});

// --- deploy_pages.sh against a local bare remote ---
const sh = (cmd, opts = {}) => execSync(cmd, { stdio: 'pipe', encoding: 'utf8', ...opts });
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-deploy-'));
  const remote = path.join(root, 'remote.git');
  sh(`git init -q --bare ${remote}`);
  const build = (name, body) => {
    const d = path.join(root, name);
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, 'index.html'), body);
    return d;
  };
  const run = (args) => sh(`tools/deploy_pages.sh ${args}`, { env: { ...process.env, DEPLOY_REMOTE: remote } });
  const files = () => sh(`git --git-dir=${remote} ls-tree -r --name-only gh-pages`).trim().split('\n');
  const commits = () => Number(sh(`git --git-dir=${remote} rev-list --count gh-pages`));
  return { root, build, run, files, commits };
}

test('deploy_pages.sh keeps gh-pages at one commit across deploys and prunes previews', () => {
  const f = fixture();
  try {
    f.run(`main ${f.build('a', 'main1')}`);
    f.run(`feat/x ${f.build('b', 'x1')}`);
    f.run(`feat/x ${f.build('c', 'x2')}`);
    f.run(`main ${f.build('d', 'main2')}`);
    assert.deepEqual(f.files().sort(), ['.nojekyll', 'feat-x/index.html', 'index.html']);
    assert.equal(f.commits(), 1);
    f.run('--prune feat/x');
    assert.deepEqual(f.files().sort(), ['.nojekyll', 'index.html']);
    assert.equal(f.commits(), 1);
    assert.throws(() => f.run('--prune main'), (e) => /refusing to prune main/.test(e.stderr));
  } finally {
    fs.rmSync(f.root, { recursive: true, force: true });
  }
});

test('dirBytes sums file sizes recursively', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-size-'));
  try {
    fs.mkdirSync(path.join(d, 'sub'));
    fs.writeFileSync(path.join(d, 'a'), '12345');
    fs.writeFileSync(path.join(d, 'sub', 'b'), '123');
    assert.equal(dirBytes(d), 8);
    assert.equal(dirBytes(path.join(d, 'missing')), 0);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});
