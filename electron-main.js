const { app, BrowserWindow, session, shell, nativeTheme, ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

// Normalize Windows 10 & Windows 11 color rendering and native widget theme
app.commandLine.appendSwitch('force-color-profile', 'srgb');
try { nativeTheme.themeSource = 'light'; } catch (_) {}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'shahid-erp-backup-config.json');
}

function getLiveDbPath() {
  return path.join(app.getPath('userData'), 'shahid-erp-live-db.json');
}

function readBackupConfig() {
  try {
    const p = getConfigPath();
    if (!fs.existsSync(p)) return {};
    return JSON.parse(fs.readFileSync(p, 'utf8')) || {};
  } catch (_) {
    return {};
  }
}

function writeBackupConfig(patch) {
  try {
    const current = readBackupConfig();
    const next = { ...current, ...(patch || {}), updatedAt: new Date().toISOString() };
    fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
    fs.writeFileSync(getConfigPath(), JSON.stringify(next, null, 2), 'utf8');
    return { success: true, config: next };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function readLiveDbFile() {
  try {
    const p = getLiveDbPath();
    if (!fs.existsSync(p)) return null;
    const raw = fs.readFileSync(p, 'utf8');
    return raw && raw.trim() ? raw : null;
  } catch (_) {
    return null;
  }
}

let __tmpSeq = 0;
function safeWriteFile(targetPath, data, encoding) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(targetPath)}.tmp-${process.pid}-${Date.now()}-${++__tmpSeq}`);
  try {
    if (encoding) fs.writeFileSync(tmp, data, encoding);
    else fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, targetPath);
  } catch (renameErr) {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (_) {}
    // Fallback direct write on Windows if AV/indexers lock renameSync
    if (encoding) fs.writeFileSync(targetPath, data, encoding);
    else fs.writeFileSync(targetPath, data);
  }
}

function writeLiveDbFile(jsonStr) {
  try {
    safeWriteFile(getLiveDbPath(), String(jsonStr || ''), 'utf8');
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function registerBackupIpc() {
  ipcMain.handle('shahid:selectBackupFolder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const res = await dialog.showOpenDialog(win || undefined, {
      title: 'Select SHAHID ERP Backup Folder',
      properties: ['openDirectory', 'createDirectory']
    });
    if (res.canceled || !res.filePaths || !res.filePaths.length) return '';
    const folderPath = res.filePaths[0];
    writeBackupConfig({ backupFolderPath: folderPath });
    return folderPath;
  });

  ipcMain.handle('shahid:checkBackupFolder', async (_event, folderPath) => {
    try {
      const p = String(folderPath || '').trim();
      if (!p) return { success: false, writable: false, error: 'Folder path is empty.' };
      if (!fs.existsSync(p)) return { success: false, writable: false, error: 'Folder does not exist.' };
      const stat = fs.statSync(p);
      if (!stat.isDirectory()) return { success: false, writable: false, error: 'Path is not a directory.' };
      fs.accessSync(p, fs.constants.R_OK | fs.constants.W_OK);
      return { success: true, writable: true };
    } catch (err) {
      return { success: false, writable: false, error: err.message };
    }
  });

  ipcMain.handle('shahid:readBackupFile', async (_event, folderPath, fileName) => {
    try {
      const target = path.join(String(folderPath || ''), path.basename(String(fileName || '')));
      if (!fs.existsSync(target)) return { success: true, exists: false, data: null };
      const buf = fs.readFileSync(target);
      return { success: true, exists: true, data: new Uint8Array(buf) };
    } catch (err) {
      return { success: false, exists: false, error: err.message };
    }
  });

  ipcMain.handle('shahid:writeBackupFile', async (_event, folderPath, fileName, data) => {
    try {
      const dir = String(folderPath || '').trim();
      const safeName = path.basename(String(fileName || ''));
      if (!dir || !safeName) return { success: false, error: 'Invalid backup destination.' };
      const target = path.join(dir, safeName);
      const payload = (data instanceof Uint8Array || Buffer.isBuffer(data) || ArrayBuffer.isView(data))
        ? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
        : Buffer.from(String(data ?? ''), 'utf8');
      safeWriteFile(target, payload);
      return { success: true, path: target, size: payload.length };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('shahid:statBackupFile', async (_event, folderPath, fileName) => {
    try {
      const target = path.join(String(folderPath || ''), path.basename(String(fileName || '')));
      if (!fs.existsSync(target)) return { success: true, exists: false, size: 0, modifiedAt: null };
      const st = fs.statSync(target);
      return { success: true, exists: true, size: st.size, modifiedAt: st.mtime.toISOString() };
    } catch (err) {
      return { success: false, exists: false, error: err.message };
    }
  });

  ipcMain.handle('shahid:getBackupConfig', async () => readBackupConfig());
  ipcMain.on('shahid:getBackupConfigSync', (event) => {
    event.returnValue = readBackupConfig();
  });
  ipcMain.handle('shahid:saveBackupConfig', async (_event, cfg) => writeBackupConfig(cfg));

  ipcMain.on('shahid:loadLiveDBSync', (event) => {
    event.returnValue = readLiveDbFile();
  });
  ipcMain.handle('shahid:saveLiveDB', async (_event, jsonStr) => writeLiveDbFile(jsonStr));
  ipcMain.on('shahid:saveLiveDBSync', (event, jsonStr) => {
    event.returnValue = writeLiveDbFile(jsonStr);
  });
}

// Safe desktop maintenance operations. These clear Chromium cache/session data only;
 // the ERP JSON database and user backup files are deliberately untouched.
function registerMaintenanceIpc() {
  ipcMain.handle('shahid:clearCache', async (event) => {
    try {
      await session.defaultSession.clearCache();
      return { success: true };
    } catch (err) { return { success: false, error: err.message }; }
  });
  ipcMain.handle('shahid:clearCookies', async (event) => {
    try {
      await session.defaultSession.clearStorageData({ storages: ['cookies'] });
      return { success: true };
    } catch (err) { return { success: false, error: err.message }; }
  });
  ipcMain.handle('shahid:clearTemporary', async (event) => {
    try {
      await session.defaultSession.clearCache();
      return { success: true };
    } catch (err) { return { success: false, error: err.message }; }
  });
  ipcMain.handle('shahid:reload', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) return { success: false, error: 'Application window is unavailable.' };
      win.webContents.reload();
      return { success: true };
    } catch (err) { return { success: false, error: err.message }; }
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    title: 'SHAHID ERP 4.0',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webviewTag: true,
      preload: path.join(__dirname, 'electron-preload.js')
    }
  });

  let allowClose = false;
  win.on('close', (e) => {
    if (allowClose) return;
    if (win.webContents.isDestroyed()) return;
    e.preventDefault();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      allowClose = true;
      if (!win.isDestroyed()) win.close();
    };
    const timer = setTimeout(finish, 1500);
    ipcMain.once('shahid:flush-done', () => {
      clearTimeout(timer);
      finish();
    });
    try {
      win.webContents.send('shahid:flush-before-close');
    } catch (_) {
      clearTimeout(timer);
      finish();
    }
  });

  // Allow all websites (Google, Gemini, ChatGPT, ICEGATE, Maersk, etc.) to load inside the .exe
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...details.responseHeaders };
    delete headers['x-frame-options'];
    delete headers['X-Frame-Options'];
    if (headers['content-security-policy']) {
      headers['content-security-policy'] = headers['content-security-policy'].map(v =>
        v.replace(/frame-ancestors[^;]*(;|$)/gi, '')
      );
    }
    if (headers['Content-Security-Policy']) {
      headers['Content-Security-Policy'] = headers['Content-Security-Policy'].map(v =>
        v.replace(/frame-ancestors[^;]*(;|$)/gi, '')
      );
    }
    callback({ responseHeaders: headers });
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url || url === 'about:blank' || url.startsWith('http://') || url.startsWith('https://')) {
      return { action: 'allow' };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (url && url.startsWith('mailto:')) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  win.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  registerBackupIpc();
  registerMaintenanceIpc();
  createWindow();
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
