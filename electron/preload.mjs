import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('echofieldNative', {
  getInfo: () => ipcRenderer.invoke('native:get-info'),
  database: {
    listPlaylists: () => ipcRenderer.invoke('db:list-playlists'),
    getPlaylist: (id) => ipcRenderer.invoke('db:get-playlist', id),
    updatePlaylist: (id, payload) => ipcRenderer.invoke('db:update-playlist', { id, payload }),
    deletePlaylist: (id) => ipcRenderer.invoke('db:delete-playlist', id),
    saveCuration: (payload) => ipcRenderer.invoke('db:save-curation', payload),
    recordCurationFeedback: (id, feedback) =>
      ipcRenderer.invoke('db:record-curation-feedback', { id, feedback }),
    setFavorite: (track, favorite) =>
      ipcRenderer.invoke('db:set-favorite', { track, favorite }),
    listFavorites: () => ipcRenderer.invoke('db:list-favorites'),
    cacheTracks: (tracks) => ipcRenderer.invoke('db:cache-tracks', tracks),
    listCachedTracks: (limit) => ipcRenderer.invoke('db:list-cached-tracks', limit),
    recordListening: (session) => ipcRenderer.invoke('db:record-listening', session),
    getStats: () => ipcRenderer.invoke('db:get-stats'),
    getSetting: (key) => ipcRenderer.invoke('db:get-setting', key),
    setSetting: (key, value) =>
      ipcRenderer.invoke('db:set-setting', { key, value }),
    exportDatabase: () => ipcRenderer.invoke('native:export-database'),
  },
  ai: {
    curate: (payload) => ipcRenderer.invoke('ai:curate', payload),
    getConfig: () => ipcRenderer.invoke('ai:get-config'),
    setDeepSeek: (payload) => ipcRenderer.invoke('ai:set-deepseek', payload),
    clearDeepSeek: () => ipcRenderer.invoke('ai:clear-deepseek'),
  },
  notify: (title, body) => ipcRenderer.invoke('native:notify', { title, body }),
  exportPlaylist: (playlist) => ipcRenderer.invoke('native:export-playlist', playlist),
  openDataFolder: () => ipcRenderer.invoke('native:open-data-folder'),
})
