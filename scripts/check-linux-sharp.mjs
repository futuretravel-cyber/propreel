/**
 * Linux sharp build guard.
 *
 * /api/music imports sharp at module load, and Vercel runs API functions on
 * Linux x64. sharp loads its native binary through platform-specific optional
 * packages (`@img/sharp-linux-x64` and `@img/sharp-libvips-linux-x64`).
 *
 * A prebuilt deploy made on Windows or macOS does not include those Linux
 * packages, so /api/music crashes with HTTP 500 after deploy. This guard runs
 * in `npm run build` and fails before a broken local prebuilt output can be
 * built. Vercel's remote Linux build installs the Linux packages and passes.
 *
 * Run: node scripts/check-linux-sharp.mjs [--node-modules <dir>]
 * (wired into `npm run build`; the remote lockfile and `--include=optional`
 * in vercel.json keep the Linux optional packages present on the builder.)
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
let nodeModules = resolve(process.cwd(), 'node_modules');
const nmFlag = args.indexOf('--node-modules');
if (nmFlag >= 0 && args[nmFlag + 1]) nodeModules = resolve(args[nmFlag + 1]);

const problems = [];

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function readDir(path) {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
}

function fileSize(path) {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
}

const sharpDir = join(nodeModules, 'sharp');
const sharpPkg = readJson(join(sharpDir, 'package.json'));
if (!sharpPkg) {
  problems.push('node_modules/sharp is not installed');
}

const expectedSharp = sharpPkg?.optionalDependencies?.['@img/sharp-linux-x64'];
const expectedVips = sharpPkg?.optionalDependencies?.['@img/sharp-libvips-linux-x64'];

// Native addon + libvips package for Vercel's Linux x64 runtime.
const sharpLinuxDir = join(nodeModules, '@img', 'sharp-linux-x64');
const sharpLinuxPkg = readJson(join(sharpLinuxDir, 'package.json'));
if (!sharpLinuxPkg) {
  problems.push('missing node_modules/@img/sharp-linux-x64 (the Linux x64 sharp addon)');
} else {
  if (expectedSharp && sharpLinuxPkg.version !== expectedSharp) {
    problems.push(`@img/sharp-linux-x64 version ${sharpLinuxPkg.version} does not match sharp's expected ${expectedSharp}`);
  }
  if (!existsSync(join(sharpLinuxDir, 'index.cjs'))) {
    problems.push('@img/sharp-linux-x64 is missing index.cjs');
  }
  const binaries = readDir(join(sharpLinuxDir, 'lib')).filter(
    (f) => /^sharp-linux-x64-.*\.node$/.test(f) && fileSize(join(sharpLinuxDir, 'lib', f)) > 0
  );
  if (binaries.length === 0) {
    problems.push('@img/sharp-linux-x64 has no non-empty lib/sharp-linux-x64-*.node binary');
  }
}

const vipsLinuxDir = join(nodeModules, '@img', 'sharp-libvips-linux-x64');
const vipsLinuxPkg = readJson(join(vipsLinuxDir, 'package.json'));
if (!vipsLinuxPkg) {
  problems.push('missing node_modules/@img/sharp-libvips-linux-x64 (the Linux x64 libvips library)');
} else {
  if (expectedVips && vipsLinuxPkg.version !== expectedVips) {
    problems.push(`@img/sharp-libvips-linux-x64 version ${vipsLinuxPkg.version} does not match sharp's expected ${expectedVips}`);
  }
  const vipsLibDir = join(vipsLinuxDir, 'lib');
  if (!existsSync(join(vipsLibDir, 'index.js'))) {
    problems.push('@img/sharp-libvips-linux-x64 is missing lib/index.js');
  }
  const libs = readDir(vipsLibDir).filter(
    (f) => /^libvips.*\.so(\.|$)/.test(f) && fileSize(join(vipsLibDir, f)) > 0
  );
  if (libs.length === 0) {
    problems.push('@img/sharp-libvips-linux-x64 has no non-empty lib/libvips-cpp.so.* library');
  }
}

// On the real Linux builder also prove the native module loads. This is
// skipped on Windows/macOS, where the file checks above are the guard.
if (problems.length === 0 && process.platform === 'linux' && process.arch === 'x64') {
  try {
    const require = createRequire(import.meta.url);
    const sharp = require('sharp');
    if (!sharp?.versions?.vips) {
      problems.push('sharp loaded on Linux x64 but reports no libvips version');
    }
  } catch (e) {
    problems.push(`sharp cannot load on this Linux x64 runtime: ${e?.message || e}`);
  }
}

if (problems.length) {
  console.error('[sharp-guard] FAILED — Linux sharp binaries are missing from node_modules:\n');
  for (const p of problems) console.error('  • ' + p);
  console.error('\n  /api/music imports sharp and runs on Vercel Linux. A local prebuilt');
  console.error('  output from Windows or macOS will crash with HTTP 500 after deploy.');
  console.error('  Do NOT run `vercel build` + `vercel deploy --prebuilt` locally.');
  console.error('  Use Vercel\'s remote Linux build instead:');
  console.error('    vercel deploy --prod --yes');
  console.error('    ./quick-deploy.sh');
  console.error('\n  For a frontend-only local bundle, run `npx vite build` instead.');
  process.exit(1);
}

console.log(
  `[sharp-guard] ok — Linux x64 sharp ${sharpPkg?.version || ''} and libvips ${vipsLinuxPkg?.version || ''} are present.`
);
