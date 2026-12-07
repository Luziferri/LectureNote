// LectureNote boot loader.
//
// macOS ties microphone, screen/system-audio and Keychain permissions to the app's code signature.
// The app is ad-hoc signed, so every reinstall looked like a "new" app and lost its permissions.
// Fix: the installed .app never changes. Updates are dropped in <userData>/app-update and loaded
// from there; the signed executable stays the same, so the permissions stay granted.
//
// Safety: before loading an update we write a "pending" marker; the update's main process removes it
// once its window is shown. If the marker is still there on the next launch, that update failed to
// start, so it is set aside and the built-in version runs instead.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

app.setName('LectureNote');
if (process.env.LN_USER_DATA) app.setPath('userData', process.env.LN_USER_DATA);

const BOOT_API = 1; // bump only if the contract between this loader and main.cjs changes
const userData = app.getPath('userData');
const updateDir = path.join(userData, 'app-update');
const marker = path.join(userData, 'app-update.pending');

function validUpdate() {
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(updateDir, 'update.json'), 'utf8'));
    return meta.bootApi === BOOT_API
      && fs.existsSync(path.join(updateDir, 'electron', 'main.cjs'))
      && fs.existsSync(path.join(updateDir, 'dist', 'index.html'));
  } catch {
    return false;
  }
}

let entry = path.join(__dirname, 'main.cjs');
try {
  if (fs.existsSync(marker)) {
    // the last update never finished starting → park it and use the built-in version
    fs.rmSync(marker, { force: true });
    if (fs.existsSync(updateDir)) {
      fs.rmSync(`${updateDir}.failed`, { recursive: true, force: true });
      fs.renameSync(updateDir, `${updateDir}.failed`);
    }
  } else if (validUpdate()) {
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(marker, String(Date.now()));
    entry = path.join(updateDir, 'electron', 'main.cjs');
  }
} catch (err) {
  console.error('[boot] update check failed, using built-in version:', err);
  entry = path.join(__dirname, 'main.cjs');
}

global.__lnBoot = { entry, marker, fromUpdate: entry !== path.join(__dirname, 'main.cjs') };
try {
  require(entry);
} catch (err) {
  if (!global.__lnBoot.fromUpdate) throw err;
  console.error('[boot] update crashed while loading, using built-in version:', err);
  fs.rmSync(marker, { force: true });
  global.__lnBoot.fromUpdate = false;
  require(path.join(__dirname, 'main.cjs'));
}
