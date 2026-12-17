// Turns the development Electron app into "mac.are.na.app": renames the bundle (the Dock's hover
// label and ⌘Tab use the bundle's file name), sets its name in Info.plist, gives it the app icon,
// and points the `electron` command at it (node_modules/electron/path.txt). Runs after every
// `npm install` (postinstall), since reinstalling Electron puts the stock bundle back.
// Run by hand: npm run brand
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const NAME = 'mac.are.na';
const OLD = ['Macarena'];   // earlier names: their bundle is renamed in place
const ELECTRON = path.join(__dirname, 'node_modules', 'electron');
const DIST = path.join(ELECTRON, 'dist');
const STOCK = path.join(DIST, 'Electron.app');
const APP = path.join(DIST, `${NAME}.app`);
const ICON = path.join(__dirname, 'assets', 'icon.icns');

if (process.platform !== 'darwin' || !fs.existsSync(DIST)) process.exit(0);
// a fresh install brings back Electron.app; replace any older bundle with it
if (fs.existsSync(STOCK)) {
  fs.rmSync(APP, { recursive: true, force: true });
  fs.renameSync(STOCK, APP);
}
for (const o of OLD) {
  const old = path.join(DIST, `${o}.app`);
  if (!fs.existsSync(old)) continue;
  if (fs.existsSync(APP)) fs.rmSync(old, { recursive: true, force: true }); else fs.renameSync(old, APP);
}
if (!fs.existsSync(APP)) process.exit(0);
fs.writeFileSync(path.join(ELECTRON, 'path.txt'), `${NAME}.app/Contents/MacOS/Electron`);

const PLIST = path.join(APP, 'Contents', 'Info.plist');
const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'] });
for (const key of ['CFBundleName', 'CFBundleDisplayName']) run('plutil', ['-replace', key, '-string', NAME, PLIST]);
// mac-are-na:// links open the app (the sign-in page's "Return to mac.are.na" button uses one)
run('plutil', ['-replace', 'CFBundleURLTypes', '-json', JSON.stringify([{ CFBundleURLName: NAME, CFBundleURLSchemes: ['mac-are-na'] }]), PLIST]);
if (fs.existsSync(ICON)) fs.copyFileSync(ICON, path.join(APP, 'Contents', 'Resources', 'electron.icns'));
// editing the bundle breaks Electron's signature; sign it again to run locally
run('xattr', ['-cr', APP]);
run('codesign', ['--force', '--deep', '--sign', '-', APP]);
run('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-f', APP]);
console.log(`Electron is now ${NAME}.app`);
