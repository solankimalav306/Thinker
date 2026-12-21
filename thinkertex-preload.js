// ThinkerTex's bridge to its window. A small cut of Thinker's: the studio, the AI call, settings and storage.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  // ThinkerTex (every call answers { ok, value } or { ok: false, error })
  tex: {
    templates: () => ipcRenderer.invoke('tex:templates'),
    engine: () => ipcRenderer.invoke('tex:engine'),
    setup: () => ipcRenderer.invoke('tex:setup'),
    onSetupProgress: (callback) => {
      const handler = (_event, data) => callback(data);
      ipcRenderer.on('tex:setup-progress', handler);
      return () => ipcRenderer.removeListener('tex:setup-progress', handler);
    },
    projects: () => ipcRenderer.invoke('tex:projects'),
    create: (fields) => ipcRenderer.invoke('tex:create', fields),
    openFolder: () => ipcRenderer.invoke('tex:openFolder'),
    openFile: () => ipcRenderer.invoke('tex:openFile'),
    importZip: () => ipcRenderer.invoke('tex:importZip'),
    importOverleaf: (link) => ipcRenderer.invoke('tex:importOverleaf', link),
    overleafSignOut: () => ipcRenderer.invoke('tex:overleafSignOut'),
    open: (id) => ipcRenderer.invoke('tex:open', id),
    forget: (id) => ipcRenderer.invoke('tex:forget', id),
    rename: (id, name) => ipcRenderer.invoke('tex:rename', id, name),
    setMain: (id, file) => ipcRenderer.invoke('tex:setMain', id, file),
    files: (id) => ipcRenderer.invoke('tex:files', id),
    read: (id, file) => ipcRenderer.invoke('tex:read', id, file),
    write: (id, file, content) => ipcRenderer.invoke('tex:write', id, file, content),
    newFile: (id, file, content) => ipcRenderer.invoke('tex:newFile', id, file, content),
    newFolder: (id, folder) => ipcRenderer.invoke('tex:newFolder', id, folder),
    renameFile: (id, from, to) => ipcRenderer.invoke('tex:renameFile', id, from, to),
    deleteFile: (id, file) => ipcRenderer.invoke('tex:deleteFile', id, file),
    importFiles: (id, dir) => ipcRenderer.invoke('tex:importFiles', id, dir),
    compile: (id, options) => ipcRenderer.invoke('tex:compile', id, options),
    cancel: (id) => ipcRenderer.invoke('tex:cancel', id),
    pdf: (id) => ipcRenderer.invoke('tex:pdf', id),
    exportPdf: (id) => ipcRenderer.invoke('tex:exportPdf', id),
    tryChange: (id, overlay) => ipcRenderer.invoke('tex:tryChange', id, overlay)
  },
  // the AI call and usage
  askLLM: (payload) => ipcRenderer.invoke('llm:generate', payload),
  appendTokenUsage: (entry) => ipcRenderer.invoke('tokens:append', entry),
  getTokenUsageHistory: () => ipcRenderer.invoke('tokens:getHistory'),

  // ThinkerTex keeps no Thinkspaces; the studio asks anyway
  listWorkspaces: () => ipcRenderer.invoke('ws:list'),
  getWorkspace: (id) => ipcRenderer.invoke('ws:get', id),

  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  openDocumentLink: (url) => ipcRenderer.invoke('shell:openDocumentLink', url),
  getPathForFile: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } },
  setTitleBarTheme: (theme, colors) => ipcRenderer.invoke('theme:set', theme, colors),
  getVersion: () => ipcRenderer.invoke('app:getVersion'),

  // Settings registry
  getSettings: () => ipcRenderer.invoke('settings:getAll'),
  setSetting: (key, scope, scopeId, value) => ipcRenderer.invoke('settings:set', key, scope, scopeId, value),
  resetSetting: (key, scope, scopeId) => ipcRenderer.invoke('settings:reset', key, scope, scopeId),

  // Links from Thinker (thinkertex://new)
  onLink: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('link', handler);
    return () => ipcRenderer.removeListener('link', handler);
  },

  // Synchronous storage (theme, AI profiles); keys are encrypted by the main process
  getItem: (key) => ipcRenderer.sendSync('storage:getItem', key),
  setItem: (key, value) => ipcRenderer.sendSync('storage:setItem', key, value),
  removeItem: (key) => ipcRenderer.sendSync('storage:removeItem', key)
});
