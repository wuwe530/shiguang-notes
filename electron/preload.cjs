const { contextBridge, ipcRenderer } = require("electron");

function subscribe(channel) {
  return (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  };
}

contextBridge.exposeInMainWorld("floralApi", {
  listNotes: () => ipcRenderer.invoke("notes:list"),
  createNote: (input) => ipcRenderer.invoke("notes:create", input),
  updateNote: (id, patch) => ipcRenderer.invoke("notes:update", { id, patch }),
  deleteNote: (id) => ipcRenderer.invoke("notes:delete", id),
  importNote: () => ipcRenderer.invoke("notes:import"),
  exportNote: (id) => ipcRenderer.invoke("notes:export", id),
  exportDiagram: (input) => ipcRenderer.invoke("notes:export-diagram", input),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  setSettings: (patch) => ipcRenderer.invoke("settings:set", patch),
  onSettingsChanged: subscribe("settings:changed"),
  onNotesChanged: subscribe("notes:changed"),
  onNavigateNote: subscribe("notes:navigate"),
  minimizeWindow: () => ipcRenderer.send("window:minimize"),
  toggleMaximizeWindow: () => ipcRenderer.send("window:toggle-maximize"),
  closeWindow: () => ipcRenderer.send("window:close"),
  openQuickNote: (noteId) => ipcRenderer.send("window:open-quick", noteId),
  openTile: (noteId) => ipcRenderer.send("window:open-tile", noteId),
  openMain: (noteId) => ipcRenderer.send("window:open-main", noteId),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke("window:set-always-on-top", flag),
});
