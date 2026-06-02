const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
const http = require("http");

let nextProcess = null;
let mainWindow = null;

const isMac = process.platform === "darwin";
const isWin = process.platform === "win32";

function getUserDataDir() {
  return app.getPath("userData");
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

async function startServerAndCreateWindow() {
  const isDev = !app.isPackaged;
  const port = isDev ? 3000 : await getFreePort();

  const dataDir = getUserDataDir();
  const configDir = path.join(dataDir, "config");
  const stateDir = path.join(dataDir, "state");
  if (!fs.existsSync(configDir)) fs.mkdirSync(configDir, { recursive: true });
  if (!fs.existsSync(stateDir)) fs.mkdirSync(stateDir, { recursive: true });

  if (!isDev) {
    const standaloneDir = path.join(app.getAppPath(), ".next", "standalone");

    const oldConfig = path.join(standaloneDir, "config", "accounts.yaml");
    const newConfig = path.join(configDir, "accounts.yaml");
    if (fs.existsSync(oldConfig) && !fs.existsSync(newConfig)) {
      fs.copyFileSync(oldConfig, newConfig);
    }
    const oldState = path.join(standaloneDir, "state", "published.json");
    const newState = path.join(stateDir, "published.json");
    if (fs.existsSync(oldState) && !fs.existsSync(newState)) {
      fs.copyFileSync(oldState, newState);
    }

    const serverPath = path.join(standaloneDir, "server.js");
    nextProcess = spawn(process.execPath, [serverPath], {
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: port.toString(),
        HOSTNAME: "127.0.0.1",
        ELECTRON_RUN_AS_NODE: "1",
        IQ_PUBLISHER_DATA_DIR: dataDir,
      },
      cwd: standaloneDir,
    });

    nextProcess.stdout.on("data", (data) => console.log(`[Next.js] ${data}`));
    nextProcess.stderr.on("data", (data) => console.error(`[Next.js Error] ${data}`));
  }

  const windowOptions = {
    width: 1200,
    height: 800,
    minWidth: 840,
    minHeight: 560,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, "preload.js"),
    },
  };

  if (isMac) {
    windowOptions.titleBarStyle = "hiddenInset";
    windowOptions.trafficLightPosition = { x: 16, y: 18 };
  } else if (isWin) {
    windowOptions.titleBarStyle = "hidden";
    windowOptions.titleBarOverlay = {
      color: "#ffffff",
      symbolColor: "#09090b",
      height: 56,
    };
  }

  mainWindow = new BrowserWindow(windowOptions);

  const url = `http://127.0.0.1:${port}`;

  // Retry fetching the Next.js server until it returns a successful response
  const checkServer = () => {
    http
      .get(url, (res) => {
        if (res.statusCode === 200 || res.statusCode === 304 || res.statusCode === 404) {
          mainWindow.loadURL(url);
          mainWindow.once("ready-to-show", () => {
            mainWindow.show();
          });
        } else {
          setTimeout(checkServer, 200);
        }
      })
      .on("error", () => {
        setTimeout(checkServer, 200);
      });
  };

  checkServer();

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

ipcMain.on("theme-changed", (_, isDark) => {
  if (isWin && mainWindow) {
    mainWindow.setTitleBarOverlay({
      color: isDark ? "#0a0a0a" : "#ffffff",
      symbolColor: isDark ? "#ffffff" : "#09090b",
    });
  }
});

app.whenReady().then(startServerAndCreateWindow);

app.on("window-all-closed", () => {
  // On macOS it's common for applications to stay open until the user quits explicitly
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  // Kill the Next.js standalone process when quitting
  if (nextProcess) {
    nextProcess.kill();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    startServerAndCreateWindow();
  }
});
