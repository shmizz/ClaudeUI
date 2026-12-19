// Small JSON store in the app's user data folder. Secrets go through
// Electron safeStorage (Windows DPAPI) before they touch disk.
const fs = require('fs');
const path = require('path');
const { app, safeStorage } = require('electron');

function file(name) {
  return path.join(app.getPath('userData'), name + '.json');
}

function read(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch {
    return fallback;
  }
}

function write(name, data) {
  const f = file(name);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, f);
}

function readSecret(name) {
  try {
    const buf = fs.readFileSync(path.join(app.getPath('userData'), name + '.bin'));
    if (!safeStorage.isEncryptionAvailable()) return null;
    return JSON.parse(safeStorage.decryptString(buf));
  } catch {
    return null;
  }
}

function writeSecret(name, data) {
  const f = path.join(app.getPath('userData'), name + '.bin');
  if (data == null) {
    try { fs.unlinkSync(f); } catch {}
    return;
  }
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is not available on this computer.');
  fs.writeFileSync(f, safeStorage.encryptString(JSON.stringify(data)));
}

module.exports = { read, write, readSecret, writeSecret };
