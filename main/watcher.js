const fs = require('fs');
const path = require('path');

let mainWin = null;
const watchers = new Map();       // dirPath -> FSWatcher
const ownWrites = new Map();      // path we wrote ourselves -> expiry timer
const dirTimers = new Map();      // dirPath -> debounce timer

function setMainWindow(win) { mainWin = win; }

function markOwnWrite(filePath) {
  clearTimeout(ownWrites.get(filePath));
  ownWrites.set(filePath, setTimeout(() => ownWrites.delete(filePath), 1000));
}

function watchDir(dirPath) {
  if (watchers.has(dirPath)) return;
  try {
    const w = fs.watch(dirPath, { recursive: true }, (event, filename) => {
      if (!filename || !mainWin) return;
      if (filename.endsWith('.tmp')) return;
      const fullPath = path.join(dirPath, filename);

      // Always report file events, even right after our own write: an external
      // change may land then too. The renderer ignores content it already has.
      // Includes 'rename', which is how atomic (temp file + rename) saves appear.
      mainWin.webContents.send('watcher:file-changed', fullPath);

      if (event === 'rename' && !ownWrites.has(fullPath)) {
        clearTimeout(dirTimers.get(dirPath));
        dirTimers.set(dirPath, setTimeout(() => {
          mainWin.webContents.send('watcher:dir-changed');
        }, 200));
      }
    });
    watchers.set(dirPath, w);
  } catch (_) { /* dir may not exist yet */ }
}

function unwatchDir(dirPath) {
  const w = watchers.get(dirPath);
  if (w) { w.close(); watchers.delete(dirPath); }
  clearTimeout(dirTimers.get(dirPath));
  dirTimers.delete(dirPath);
}

function setWatchedDirs(dirs) {
  for (const dir of [...watchers.keys()]) {
    if (!dirs.includes(dir)) unwatchDir(dir);
  }
  for (const dir of dirs) watchDir(dir);
}

module.exports = { setMainWindow, markOwnWrite, setWatchedDirs };
