const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shahidElectronMaintenance', {
  clearCache: () => ipcRenderer.invoke('shahid:clearCache'),
  clearCookies: () => ipcRenderer.invoke('shahid:clearCookies'),
  clearTemporary: () => ipcRenderer.invoke('shahid:clearTemporary'),
  reload: () => ipcRenderer.invoke('shahid:reload')
});

contextBridge.exposeInMainWorld('electronAPI', {
  selectBackupFolder: () => ipcRenderer.invoke('shahid:selectBackupFolder'),
  checkBackupFolder: (folderPath) => ipcRenderer.invoke('shahid:checkBackupFolder', folderPath),
  readBackupFile: (folderPath, fileName) => ipcRenderer.invoke('shahid:readBackupFile', folderPath, fileName),
  writeBackupFile: (folderPath, fileName, data) => ipcRenderer.invoke('shahid:writeBackupFile', folderPath, fileName, data),
  statBackupFile: (folderPath, fileName) => ipcRenderer.invoke('shahid:statBackupFile', folderPath, fileName),
  getBackupConfig: () => ipcRenderer.invoke('shahid:getBackupConfig'),
  getBackupConfigSync: () => ipcRenderer.sendSync('shahid:getBackupConfigSync'),
  saveBackupConfig: (cfg) => ipcRenderer.invoke('shahid:saveBackupConfig', cfg),
  loadLiveDBSync: () => ipcRenderer.sendSync('shahid:loadLiveDBSync'),
  saveLiveDB: (jsonStr) => ipcRenderer.invoke('shahid:saveLiveDB', jsonStr),
  saveLiveDBSync: (jsonStr) => ipcRenderer.sendSync('shahid:saveLiveDBSync', jsonStr),
  onFlushBeforeClose: (callback) => {
    if (typeof callback !== 'function') return;
    ipcRenderer.removeAllListeners('shahid:flush-before-close');
    ipcRenderer.on('shahid:flush-before-close', () => callback());
  },
  notifyFlushDone: () => ipcRenderer.send('shahid:flush-done')
});
