import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { verifyMobileBundle } from '../scripts/silo/verify-mobile-bundle.mjs';
const sha = x => createHash('sha256').update(x).digest('hex');
const commit = 'a'.repeat(40);
async function fixture(t) {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'silo-bundle-check-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bundle = join(root, 'bundle'), config = join(root, 'config.json');
  await mkdir(join(bundle, 'assets'), { recursive: true });
  await writeFile(config, '{}\n'); await writeFile(join(bundle, 'assets/app.js'), 'hello');
  const manifest = { format: 1, sourceCommit: commit, configSha256: sha('{}\n'), files: [{ path: 'assets/app.js', bytes: 5, sha256: sha('hello') }] };
  const save = () => writeFile(join(bundle, 'APP_ASSET_MANIFEST.json'), JSON.stringify(manifest));
  await save(); return { root, bundle, config, commit, manifest, save };
}
test('verifies exact nested directory and CLI', async t => {
  const f = await fixture(t); assert.equal((await verifyMobileBundle(f)).files, 1);
  const result = spawnSync(process.execPath, ['scripts/silo/verify-mobile-bundle.mjs', '--bundle', f.bundle, '--config', f.config, '--commit', commit], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});
for (const [name, mutate] of Object.entries({
  traversal: f => { f.manifest.files[0].path = '../outside'; },
  absolute: f => { f.manifest.files[0].path = '/outside'; },
  windows: f => { f.manifest.files[0].path = 'C:\\outside'; },
  duplicate: f => { f.manifest.files.push({ ...f.manifest.files[0] }); },
  source: f => { f.manifest.sourceCommit = 'b'.repeat(40); },
  malformedSource: f => { f.manifest.sourceCommit = 'a'.repeat(39); },
  configHash: f => { f.manifest.configSha256 = '0'.repeat(64); },
  malformedHash: f => { f.manifest.files[0].sha256 = 'invalid'; },
  bytes: f => { f.manifest.files[0].bytes = 6; },
  negativeBytes: f => { f.manifest.files[0].bytes = -1; },
  format: f => { f.manifest.format = 2; },
  missing: f => rm(join(f.bundle, 'assets/app.js')),
  extra: f => writeFile(join(f.bundle, 'extra'), 'extra'),
  changed: f => writeFile(join(f.bundle, 'assets/app.js'), 'other'),
  changedConfig: f => writeFile(f.config, '{"changed":true}'),
  fileSymlink: async f => { await rm(join(f.bundle, 'assets/app.js')); await symlink(f.config, join(f.bundle, 'assets/app.js')); },
  dirSymlink: f => symlink(f.root, join(f.bundle, 'linked')),
  configSymlink: async f => { const target = join(f.root, 'real-config'); await writeFile(target, '{}\n'); await rm(f.config); await symlink(target, f.config); },
})) test(`rejects ${name}`, async t => {
  const f = await fixture(t); await mutate(f); await f.save(); await assert.rejects(verifyMobileBundle(f));
});
test('rejects malformed JSON without exposing content', async t => {
  const f = await fixture(t); await writeFile(join(f.bundle, 'APP_ASSET_MANIFEST.json'), 'private malformed text');
  await assert.rejects(verifyMobileBundle(f), /Invalid manifest JSON/);
});
test('rejects symlink bundle root', async t => {
  const f = await fixture(t); const link = join(f.root, 'link'); await symlink(f.bundle, link);
  await assert.rejects(verifyMobileBundle({ ...f, bundle: link }));
});
