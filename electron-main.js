const { app, BrowserWindow, session, shell } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    title: 'SHAHID ERP 4.0',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webviewTag: true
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
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return { action: 'allow' };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
