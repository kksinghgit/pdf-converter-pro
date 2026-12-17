const { app, BrowserWindow, shell } = require("electron");
const path = require("path");

function createWindow() {
  const w = new BrowserWindow({
    width: 1280,
    height: 820,
    title: "PDF Converter Pro",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  w.setMenuBarVisibility(false);
  w.loadFile(path.join(__dirname, "index.html"));

  w.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  w.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });
}

app.whenReady().then(createWindow);
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
