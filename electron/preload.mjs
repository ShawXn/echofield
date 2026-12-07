import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('echofieldNative', {
  getInfo: () => ipcRenderer.invoke('native:get-info'),
  database: {
    listPlaylists: () => ipcRenderer.invoke('db:list-playlists'),
    getPlaylist: (id) => ipcRenderer.invoke('db:get-playlist', id),
    deletePlaylist: (id) => ipcRenderer.invoke('db:delete-playlist', id),
    saveCuration: (payload) => ipcRenderer.invoke('db:save-curation', payload),
    setFavorite: (track, favorite) =>
      ipcRenderer.invoke('db:set-favorite', { track, favorite }),
    listFavorites: () => ipcRenderer.invoke('db:list-favorites'),
    recordListening: (session) => ipcRenderer.invoke('db:record-listening', session),
    getStats: () => ipcRenderer.invoke('db:get-stats'),
    getSetting: (key) => ipcRenderer.invoke('db:get-setting', key),
    setSetting: (key, value) =>
      ipcRenderer.invoke('db:set-setting', { key, value }),
    exportDatabase: () => ipcRenderer.invoke('native:export-database'),
  },
  ai: {
    curate: (payload) => ipcRenderer.invoke('ai:curate', payload),
  },
  notify: (title, body) => ipcRenderer.invoke('native:notify', { title, body }),
  exportPlaylist: (playlist) => ipcRenderer.invoke('native:export-playlist', playlist),
  openDataFolder: () => ipcRenderer.invoke('native:open-data-folder'),
})
