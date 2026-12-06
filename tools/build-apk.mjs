// Build & sign a release Android APK directly using Android SDK build-tools + JDK 17+.
// Zero Gradle / Maven network downloads required — builds in ~3 seconds on macOS or Linux CI.
// Usage: node tools/build-apk.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { p, readJSON } from './lib.mjs';

function findDir(candidates) {
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  return null;
}
function latestSubdir(dir) {
  if (!dir || !fs.existsSync(dir)) return null;
  const subs = fs.readdirSync(dir).filter(x => !x.startsWith('.')).sort();
  return subs.length ? path.join(dir, subs[subs.length - 1]) : null;
}

const SDK = findDir([
  process.env.ANDROID_HOME,
  process.env.ANDROID_SDK_ROOT,
  '/opt/homebrew/share/android-commandlinetools',
  path.join(process.env.HOME || '', 'Library/Android/sdk'),
]);
if (!SDK) throw new Error('未找到 Android SDK（ANDROID_HOME）');

const BUILD_TOOLS = latestSubdir(path.join(SDK, 'build-tools'));
const PLATFORM = latestSubdir(path.join(SDK, 'platforms'));
if (!BUILD_TOOLS || !PLATFORM) throw new Error(`Android SDK 缺少 build-tools 或 platforms: ${SDK}`);

const JAVA_HOME = findDir([
  process.env.JAVA_HOME,
  '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
  '/opt/homebrew/Cellar/openjdk@17/17.0.21/libexec/openjdk.jdk/Contents/Home',
  latestSubdir('/opt/homebrew/Cellar/openjdk@17') && path.join(latestSubdir('/opt/homebrew/Cellar/openjdk@17'), 'libexec/openjdk.jdk/Contents/Home'),
]);

const env = { ...process.env };
if (JAVA_HOME) {
  env.JAVA_HOME = JAVA_HOME;
  env.PATH = `${path.join(JAVA_HOME, 'bin')}:${env.PATH}`;
}

const bin = (dir, name) => path.join(dir, name);
const javac = JAVA_HOME ? bin(path.join(JAVA_HOME, 'bin'), 'javac') : 'javac';
const keytool = JAVA_HOME ? bin(path.join(JAVA_HOME, 'bin'), 'keytool') : 'keytool';
const aapt2 = bin(BUILD_TOOLS, 'aapt2');
const d8 = bin(BUILD_TOOLS, 'd8');
const zipalign = bin(BUILD_TOOLS, 'zipalign');
const apksigner = bin(BUILD_TOOLS, 'apksigner');
const androidJar = path.join(PLATFORM, 'android.jar');

const run = (cmd, args) => execFileSync(cmd, args, { env, stdio: 'inherit' });

function main() {
  const pkg = readJSON(p('package.json'), { version: '0.2.0' });
  const buildDir = p('android/build');
  const genDir = path.join(buildDir, 'gen');
  const objDir = path.join(buildDir, 'obj');
  const stageDir = path.join(buildDir, 'stage');
  const distDir = p('dist');

  // Ensure icons exist
  if (!fs.existsSync(p('android/src/main/res/mipmap-xxxhdpi/ic_launcher.png'))) {
    run('python3', [p('tools/make_android_icons.py')]);
  }

  fs.rmSync(buildDir, { recursive: true, force: true });
  fs.mkdirSync(genDir, { recursive: true });
  fs.mkdirSync(objDir, { recursive: true });
  fs.mkdirSync(stageDir, { recursive: true });
  fs.mkdirSync(distDir, { recursive: true });

  // 1. Compile & link Android resources
  const resZip = path.join(buildDir, 'res.zip');
  run(aapt2, ['compile', '--dir', p('android/src/main/res'), '-o', resZip]);

  const unalignedApk = path.join(buildDir, 'unaligned.apk');
  run(aapt2, [
    'link',
    '-I', androidJar,
    '--manifest', p('android/src/main/AndroidManifest.xml'),
    '--java', genDir,
    '-o', unalignedApk,
    resZip,
  ]);

  // 2. Compile Java sources -> classes.dex
  const findFiles = (dir, ext, out = []) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, ent.name);
      if (ent.isDirectory()) findFiles(fp, ext, out);
      else if (fp.endsWith(ext)) out.push(fp);
    }
    return out;
  };
  const javaFiles = [
    ...findFiles(p('android/src/main/java'), '.java'),
    ...findFiles(genDir, '.java'),
  ];
  run(javac, ['-encoding', 'UTF-8', '--release', '11', '-cp', androidJar, '-d', objDir, ...javaFiles]);

  const classFiles = findFiles(objDir, '.class');
  run(d8, ['--min-api', '24', '--lib', androidJar, '--output', stageDir, ...classFiles]);

  // 3. Stage web assets from public/ -> assets/www/
  fs.cpSync(p('public'), path.join(stageDir, 'assets/www'), { recursive: true });

  // 4. Merge classes.dex + assets/www/** into unaligned APK
  run('python3', ['-c', `
import os, sys, zipfile
apk_path, stage_dir = sys.argv[1], sys.argv[2]
NO_COMPRESS = {'.png', '.jpg', '.jpeg', '.webp', '.mp3', '.aac', '.m4a', '.ogg'}
with zipfile.ZipFile(apk_path, 'a') as zf:
    for root, _, files in os.walk(stage_dir):
        for fn in sorted(files):
            full = os.path.join(root, fn)
            rel = os.path.relpath(full, stage_dir).replace(os.sep, '/')
            ext = os.path.splitext(fn)[1].lower()
            ctype = zipfile.ZIP_STORED if ext in NO_COMPRESS else zipfile.ZIP_DEFLATED
            zf.write(full, rel, compress_type=ctype)
`, unalignedApk, stageDir]);

  // 5. Align APK
  const alignedApk = path.join(buildDir, 'aligned.apk');
  run(zipalign, ['-f', '-p', '4', unalignedApk, alignedApk]);

  // 6. Generate release signing keystore if not present & sign with v1+v2+v3
  const ksDir = p('android/keystore');
  fs.mkdirSync(ksDir, { recursive: true });
  const ksFile = path.join(ksDir, 'release.jks');
  const ksPass = process.env.ANDROID_KS_PASS || 'cnradio2026';
  if (!fs.existsSync(ksFile)) {
    run(keytool, [
      '-genkeypair', '-v',
      '-keystore', ksFile,
      '-alias', 'cnradio',
      '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
      '-storepass', ksPass, '-keypass', ksPass,
      '-dname', 'CN=CNRadio, OU=Radio, O=luods1990, L=Shenzhen, ST=Guangdong, C=CN',
    ]);
  }

  const outApk = path.join(distDir, `全国电台-v${pkg.version}.apk`);
  run(apksigner, [
    'sign',
    '--ks', ksFile,
    '--ks-key-alias', 'cnradio',
    '--ks-pass', `pass:${ksPass}`,
    '--key-pass', `pass:${ksPass}`,
    '--v1-signing-enabled', 'true',
    '--v2-signing-enabled', 'true',
    '--v3-signing-enabled', 'true',
    '--out', outApk,
    alignedApk,
  ]);
  run(apksigner, ['verify', '--verbose', outApk]);

  const sizeMB = (fs.statSync(outApk).size / (1024 * 1024)).toFixed(2);
  console.log(`\nAPK 构建并签名成功: ${outApk} (${sizeMB} MB)`);
}

main();
