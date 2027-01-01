const { contextBridge, ipcRenderer } = require("electron");

// Electron's Chromium has no working speech recognition, so on the Mac the mic
// button uses Apple's, through a small helper run by the main process.
if (process.platform === "darwin") {
  contextBridge.exposeInMainWorld("nativeSpeech", {
    start: () => ipcRenderer.invoke("speech:start"),
    stop: () => ipcRenderer.send("speech:stop"),
  });
}
