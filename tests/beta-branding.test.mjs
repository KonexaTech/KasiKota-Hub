import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {brandAndroid} from '../scripts/prepare-beta-branding.mjs';
const repository = fileURLToPath(new URL('..', import.meta.url));
const config = JSON.parse(readFileSync(join(repository, 'beta-android.json'), 'utf8'));

test('approved original artwork is preserved in adaptive, legacy and Android 12 splash resources', () => {
  const root = mkdtempSync(join(tmpdir(), 'konexa-branding-'));
  try {
    const resources = join(root, 'app/src/main/res');
    mkdirSync(join(resources, 'values'), {recursive: true});
    writeFileSync(join(resources, 'values/styles.xml'), '<resources><style name="AppTheme.NoActionBarLaunch"><item name="android:background">@drawable/splash</item></style></resources>');
    const result = brandAndroid(root, repository, config.icon);
    assert.equal(result.sha256, config.icon.sha256);
    assert.deepEqual(readFileSync(join(resources, 'drawable-nodpi/konexa_beta_icon.png')), readFileSync(join(repository, config.icon.path)), 'no resampling or replacement of source artwork');
    for (const name of ['ic_launcher', 'ic_launcher_round']) {
      const xml = readFileSync(join(resources, 'mipmap-anydpi-v26/' + name + '.xml'), 'utf8');
      assert.match(xml, /<adaptive-icon/);
      assert.match(xml, /@drawable\/konexa_beta_foreground/);
    }
    assert.match(readFileSync(join(resources, 'drawable/konexa_beta_foreground.xml'), 'utf8'), /inset="16.667%"/);
    assert.match(readFileSync(join(resources, 'values/styles.xml'), 'utf8'), /@drawable\/konexa_beta_splash/);
    assert.match(readFileSync(join(resources, 'drawable/konexa_beta_splash.xml'), 'utf8'), /@drawable\/konexa_beta_icon/);
    assert.match(readFileSync(join(resources, 'values-v31/styles.xml'), 'utf8'), /windowSplashScreenAnimatedIcon/);
    assert.match(readFileSync(join(resources, 'values-v31/styles.xml'), 'utf8'), /@style\/AppTheme.NoActionBar/);
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('missing, substituted or unapproved artwork fails closed before packaging', () => {
  const root = mkdtempSync(join(tmpdir(), 'konexa-branding-invalid-'));
  try {
    assert.throws(() => brandAndroid(root, repository), /Approved/);
    assert.throws(() => brandAndroid(root, repository, {...config.icon, sha256: '0'.repeat(64)}), /changed/);
    assert.throws(() => brandAndroid(root, repository, {...config.icon, path: '../unknown.png'}), /Approved/);
    assert.throws(() => brandAndroid(root, repository, {...config.icon, background: '<xml>'}), /Approved/);
  } finally { rmSync(root, {recursive: true, force: true}); }
});
