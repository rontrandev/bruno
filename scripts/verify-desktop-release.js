const fs = require('fs');
const path = require('path');
const asar = require('@electron/asar');

const platform = process.env.RELEASE_PLATFORM;
const arch = process.env.RELEASE_ARCH;
const extensions = { linux: ['AppImage', 'deb', 'rpm'], mac: ['dmg', 'pkg', 'zip'], win: ['exe'] };
if (!extensions[platform] || !['x64', 'arm64'].includes(arch)) throw new Error('Invalid release platform or architecture');
const out = path.resolve('packages/bruno-electron/out');
const version = require('../packages/bruno-electron/package.json').version;
const expected = extensions[platform].map((ext) => `bruno_${version}_${arch}_${platform}.${ext}`);
const archives = [];
function findArchives(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) findArchives(file);
    else if (entry.isFile() && entry.name === 'app.asar') archives.push(file);
  }
}
findArchives(out);
if (archives.length !== 1) throw new Error(`Expected one app.asar, found ${archives.length}`);
if (!asar.listPackage(archives[0]).some((entry) => entry.replace(/\\/g, '/') === '/web/index.html')) {
  throw new Error(`Renderer is missing from ${archives[0]}`);
}
const destination = path.resolve('release-installers');
fs.mkdirSync(destination, { recursive: true });
for (const name of expected) {
  const source = path.join(out, name);
  if (!fs.statSync(source).isFile()) throw new Error(`Missing installer ${source}`);
  fs.copyFileSync(source, path.join(destination, name));
  console.log(`Verified ${name}`);
}
