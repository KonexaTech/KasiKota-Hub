import {createHash} from 'node:crypto';
import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

// Preserve the approved source image byte-for-byte. Android handles density and masks.
export function brandAndroid(root, repository, icon) {
  if (!icon || !/^[a-f0-9]{64}$/.test(icon.sha256) ||
      !/^#[a-fA-F0-9]{6}$/.test(icon.background) ||
      !/^(icon-512\.png|web\/icon-blue-orange\.png)$/.test(icon.path))
    throw Error('Approved, pinned application artwork is required');
  const source = resolve(repository, icon.path);
  const bytes = readFileSync(source);
  if (createHash('sha256').update(bytes).digest('hex') !== icon.sha256 ||
      bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
    throw Error('Approved icon is missing, changed, or not PNG');
  const resources = resolve(root, 'app/src/main/res');
  for (const dir of ['drawable-nodpi', 'drawable', 'mipmap-anydpi-v26', 'values', 'values-v31'])
    mkdirSync(resolve(resources, dir), {recursive: true});
  copyFileSync(source, resolve(resources, 'drawable-nodpi/konexa_beta_icon.png'));
  writeFileSync(resolve(resources, 'values/konexa_brand.xml'),
    `<resources><color name="konexa_brand_background">${icon.background}</color></resources>\n`);
  writeFileSync(resolve(resources, 'drawable/konexa_beta_foreground.xml'),
    '<inset xmlns:android="http://schemas.android.com/apk/res/android" android:inset="16.667%" android:drawable="@drawable/konexa_beta_icon" />\n');
  const adaptive = '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/konexa_brand_background" /><foreground android:drawable="@drawable/konexa_beta_foreground" /></adaptive-icon>\n';
  for (const name of ['ic_launcher', 'ic_launcher_round'])
    writeFileSync(resolve(resources, 'mipmap-anydpi-v26', name + '.xml'), adaptive);
  writeFileSync(resolve(resources, 'drawable/konexa_beta_splash.xml'),
    '<layer-list xmlns:android="http://schemas.android.com/apk/res/android"><item android:drawable="@color/konexa_brand_background" /><item android:width="192dp" android:height="192dp" android:gravity="center"><bitmap android:src="@drawable/konexa_beta_icon" android:gravity="fill" /></item></layer-list>\n');
  const styles = resolve(resources, 'values/styles.xml');
  const before = readFileSync(styles, 'utf8');
  if (!before.includes('name="AppTheme.NoActionBarLaunch"') || !before.includes('@drawable/splash'))
    throw Error('Unexpected Android launch theme');
  writeFileSync(styles, before.replaceAll('@drawable/splash', '@drawable/konexa_beta_splash'));
  writeFileSync(resolve(resources, 'values-v31/styles.xml'),
    '<resources><style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen"><item name="android:windowSplashScreenBackground">@color/konexa_brand_background</item><item name="android:windowSplashScreenAnimatedIcon">@drawable/konexa_beta_foreground</item><item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item></style></resources>\n');
  return {path: icon.path, sha256: icon.sha256};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const repository = fileURLToPath(new URL('..', import.meta.url));
  const config = JSON.parse(readFileSync(resolve(repository, 'beta-android.json'), 'utf8'));
  brandAndroid(process.argv[2], repository, config.icon);
}
