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
  assert.match(wf.jobs.prune.if, /'delete' && github\.event\.ref_type == 'branch'/);
  assert.match(wf.jobs.prune.if, /head\.ref != 'main'/);
  for (const j of ['prune', 'deploy']) {
    assert.equal(wf.jobs[j].concurrency.queue, 'max');
    assert.ok(!('cancel-in-progress' in wf.jobs[j].concurrency));
  }
  const link = wf.jobs.deploy.steps.find((st) => st.name === 'Show preview link');
  assert.equal(link.if, "steps.publish.outputs.skipped != 'true'");
  assert.equal(wf.jobs.deploy.steps.find((st) => st.id === 'publish').name, 'Publish to gh-pages');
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
  const git = (cmd) => sh(`git --git-dir=${remote} ${cmd}`);
  sh(`git init -q --bare ${remote}`);
  const emptyTree = git('hash-object -t tree -w /dev/null').trim();
  const commit = git(`-c user.name=t -c user.email=t@t commit-tree ${emptyTree} -m seed`).trim();
  const build = (name, body, extraDirs = []) => {
    const d = path.join(root, name);
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, 'index.html'), body);
    for (const x of extraDirs) {
      fs.mkdirSync(path.join(d, x));
      fs.writeFileSync(path.join(d, x, 'index.html'), x);
    }
    return d;
  };
  // the remote's live branches (the real repo's `git ls-remote --heads`)
  const branches = (...names) => {
    for (const l of git("for-each-ref --format='%(refname)' refs/heads/").split('\n').filter(Boolean)) {
      if (l !== 'refs/heads/gh-pages') git(`update-ref -d ${l}`);
    }
    for (const n of names) git(`update-ref refs/heads/${n} ${commit}`);
  };
  const env = (extra = {}) => ({ ...process.env, DEPLOY_REMOTE: remote, ...extra });
  const run = (args, extra) => sh(`tools/deploy_pages.sh ${args}`, { env: env(extra) });
  // failing run: returns { status, out } instead of throwing
  const runFail = (args, extra) => {
    try {
      run(args, extra);
    } catch (e) {
      return { status: e.status, out: `${e.stdout}${e.stderr}` };
    }
    assert.fail(`expected deploy_pages.sh ${args} to fail`);
  };
  const files = () => git('ls-tree -r --name-only gh-pages').trim().split('\n').sort();
  const commits = () => Number(git('rev-list --count gh-pages'));
  return { root, remote, commit, build, branches, run, runFail, files, commits };
}
const cleanup = (f) => fs.rmSync(f.root, { recursive: true, force: true });

test('deploy_pages.sh keeps gh-pages at one commit across deploys and prunes previews', () => {
  const f = fixture();
  try {
    f.branches('main', 'feat/x');
    f.run(`main ${f.build('a', 'main1')}`);
    f.run(`feat/x ${f.build('b', 'x1')}`);
    f.run(`feat/x ${f.build('c', 'x2')}`);
    f.run(`main ${f.build('d', 'main2')}`);
    assert.deepEqual(f.files(), ['.main-paths', '.nojekyll', 'feat-x/index.html', 'index.html']);
    assert.equal(f.commits(), 1);
    f.branches('main');
    f.run('--prune feat/x');
    assert.deepEqual(f.files(), ['.main-paths', '.nojekyll', 'index.html']);
    assert.equal(f.commits(), 1);
    assert.equal(f.runFail('--prune main').status, 1);
  } finally {
    cleanup(f);
  }
});

test('deploy and prune refuse a branch whose folder is one of main\'s own paths, without retrying', () => {
  const f = fixture();
  try {
    f.branches('main', 'players', '_astro');
    f.run(`main ${f.build('a', 'main1', ['players'])}`);
    const deploy = f.runFail(`players ${f.build('b', 'p')}`);
    assert.match(deploy.out, /main's own top-level paths/);
    assert.doesNotMatch(deploy.out, /attempt 1 failed/);
    assert.match(f.runFail('--prune players').out, /main's own top-level paths/);
    // before main ever recorded its paths, the build's own top level protects them
    assert.match(f.runFail(`_astro ${f.build('c', 'c', ['_astro'])}`).out, /main's own top-level paths/);
    assert.deepEqual(f.files(), ['.main-paths', '.nojekyll', 'index.html', 'players/index.html']);
  } finally {
    cleanup(f);
  }
});

test('deploy and prune refuse when two live branches map to one folder', () => {
  const f = fixture();
  try {
    f.branches('main', 'feat/x', 'feat-x');
    f.run(`main ${f.build('a', 'main1')}`);
    assert.match(f.runFail(`feat/x ${f.build('b', 'x')}`).out, /'feat\/x' and 'feat-x' both map to folder 'feat-x'/);
    assert.match(f.runFail('--prune feat/x').out, /both map to folder/);
    assert.deepEqual(f.files(), ['.main-paths', '.nojekyll', 'index.html']);
  } finally {
    cleanup(f);
  }
});

test('main deploy removes previews with no live branch, never main\'s own folders', () => {
  const f = fixture();
  try {
    f.branches('main', 'feat/x', 'old');
    f.run(`main ${f.build('a', 'm', ['players'])}`);
    f.run(`feat/x ${f.build('b', 'x')}`);
    f.run(`old ${f.build('c', 'o')}`);
    f.branches('main', 'feat/x'); // "old" was deleted but its prune run was missed
    const out = f.run(`main ${f.build('d', 'm2', ['players'])}`);
    assert.match(out, /removing orphan preview old/);
    assert.deepEqual(f.files(), ['.main-paths', '.nojekyll', 'feat-x/index.html', 'index.html', 'players/index.html']);
  } finally {
    cleanup(f);
  }
});

test('size-skipped preview exits 0, writes the summary notice and skipped=true, publishes nothing', () => {
  const f = fixture();
  try {
    f.branches('main', 'big');
    f.run(`main ${f.build('a', 'main1')}`);
    const summary = path.join(f.root, 'summary.md');
    const output = path.join(f.root, 'output.txt');
    const out = f.run(`big ${f.build('b', 'x'.repeat(100))}`, {
      PAGES_LIMIT_BYTES: '50',
      GITHUB_STEP_SUMMARY: summary,
      GITHUB_OUTPUT: output,
    });
    assert.match(out, /Preview for `big` skipped/);
    assert.match(out, /previous copy of this preview, if any, stays live/);
    assert.match(fs.readFileSync(summary, 'utf8'), /^### :warning: Preview for `big` skipped/);
    assert.match(fs.readFileSync(output, 'utf8'), /^skipped=true$/m);
    assert.deepEqual(f.files(), ['.main-paths', '.nojekyll', 'index.html']);
  } finally {
    cleanup(f);
  }
});

test('a push rejected by the lease (concurrent deploy) is retried and then succeeds', () => {
  const f = fixture();
  try {
    f.branches('main', 'feat/x');
    f.run(`main ${f.build('a', 'main1')}`);
    // First push to gh-pages: a "concurrent deploy" moves the ref just before ours lands.
    const hook = path.join(f.remote, 'hooks', 'pre-receive');
    fs.writeFileSync(
      hook,
      `#!/bin/sh\n[ -e "$GIT_DIR/raced" ] && exit 0\ntouch "$GIT_DIR/raced"\ngit update-ref refs/heads/gh-pages ${f.commit}\n`,
      { mode: 0o755 },
    );
    const out = f.run(`feat/x ${f.build('b', 'x1')}`);
    assert.match(out, /attempt 1 failed/);
    assert.match(out, /Deploy done: feat\/x/);
    assert.ok(f.files().includes('feat-x/index.html'));
    assert.equal(f.commits(), 1);
  } finally {
    cleanup(f);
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

// gh-pages as the old script left it: main's files at the root, no .main-paths
function legacyGhPages(f) {
  const work = path.join(f.root, 'legacy');
  fs.mkdirSync(path.join(work, 'players'), { recursive: true });
  fs.writeFileSync(path.join(work, 'index.html'), 'm');
  fs.writeFileSync(path.join(work, 'players', 'index.html'), 'p');
  sh(`git init -q ${work}`);
  sh(`git -C ${work} add -A`);
  sh(`git -C ${work} -c user.name=t -c user.email=t@t commit -qm legacy`);
  sh(`git -C ${work} push -q ${f.remote} HEAD:refs/heads/gh-pages`);
  return sh(`git --git-dir=${f.remote} rev-parse gh-pages`).trim();
}

test('prune refuses on a gh-pages without .main-paths and leaves it unchanged', () => {
  const f = fixture();
  try {
    f.branches('main');
    const before = legacyGhPages(f);
    const r = f.runFail('--prune players');
    assert.match(r.out, /no \.main-paths/);
    assert.doesNotMatch(r.out, /attempt 1 failed/);
    assert.equal(sh(`git --git-dir=${f.remote} rev-parse gh-pages`).trim(), before);
  } finally {
    cleanup(f);
  }
});

test('main deploy leaves no stale files: same-named preview extras and files main dropped', () => {
  const f = fixture();
  try {
    f.branches('main', 'maps');
    const mk = (name, files) => {
      const d = path.join(f.root, name);
      for (const [rel, body] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true });
        fs.writeFileSync(path.join(d, rel), String(body));
      }
      return d;
    };
    f.run(`main ${mk('m1', { 'index.html': 1, 'players/a.html': 1, 'players/b.html': 1 })}`);
    f.run(`maps ${mk('p1', { 'index.html': 1, 'extra/secret.html': 1 })}`);
    assert.ok(f.files().includes('maps/extra/secret.html'));
    f.run(`main ${mk('m2', { 'index.html': 2, 'players/a.html': 2, 'maps/index.html': 2 })}`);
    assert.deepEqual(f.files(), ['.main-paths', '.nojekyll', 'index.html', 'maps/index.html', 'players/a.html']);
  } finally {
    cleanup(f);
  }
});

test('prune with no gh-pages branch is a no-op that creates nothing', () => {
  const f = fixture();
  try {
    f.branches('main');
    f.run('--prune feat/x');
    assert.equal(sh(`git --git-dir=${f.remote} for-each-ref refs/heads/gh-pages`).trim(), '');
  } finally {
    cleanup(f);
  }
});

test('invalid preview names fail fast without retrying', () => {
  const f = fixture();
  try {
    f.branches('main');
    f.run(`main ${f.build('a', 'm')}`);
    for (const bad of ['.', '..', '.git']) {
      const r = f.runFail(`--prune ${bad}`);
      assert.match(r.out, /invalid branch name/);
      assert.doesNotMatch(r.out, /attempt 1 failed/);
    }
    assert.equal(f.runFail(`'' ${f.build('b', 'x')}`).status, 1);
  } finally {
    cleanup(f);
  }
});

test('prune reports removed=true only when a preview was removed', () => {
  const f = fixture();
  try {
    f.branches('main', 'feat/x');
    f.run(`main ${f.build('a', 'm')}`);
    f.run(`feat/x ${f.build('b', 'x')}`);
    f.branches('main');
    const out1 = path.join(f.root, 'o1');
    f.run('--prune feat/x', { GITHUB_OUTPUT: out1 });
    assert.match(fs.readFileSync(out1, 'utf8'), /^removed=true$/m);
    const out2 = path.join(f.root, 'o2');
    f.run('--prune feat/x', { GITHUB_OUTPUT: out2 });
    assert.ok(!fs.existsSync(out2) || !/removed=true/.test(fs.readFileSync(out2, 'utf8')));
  } finally {
    cleanup(f);
  }
});
