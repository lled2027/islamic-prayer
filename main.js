const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const express = require('express');
const http = require('http');

const PORT = 3000;
let mainWindow = null;
let server = null;

// ─── Express Server ────────────────────────────────────────────────────────────
function createServer() {
  const app = express();
  app.use(express.static(path.join(__dirname, 'public')));

  // Proxy to Aladhan API with in-memory cache (5 min TTL)
  let cache = { data: null, timestamp: 0 };
  const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

  app.get('/api/prayer-times', async (req, res) => {
    const now = Date.now();
    if (cache.data && now - cache.timestamp < CACHE_TTL) {
      return res.json(cache.data);
    }

    try {
      const date = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
      const url = `https://api.aladhan.com/v1/timings/${date}?latitude=23.5880&longitude=58.3920&method=4`;

      const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error(`Aladhan API returned ${response.status}`);

      const json = await response.json();
      if (json.code !== 200) throw new Error(`Aladhan API error: ${json.message || 'Unknown'}`);

      cache = { data: json.data, timestamp: now };
      res.json(json.data);
    } catch (err) {
      // Serve stale cache on failure
      if (cache.data) {
        res.status(200).json({ ...cache.data, _stale: true });
      } else {
        res.status(502).json({ error: 'Failed to fetch prayer times', detail: err.message });
      }
    }
  });

  // Health check
  app.get('/api/health', (_req, res) => res.json({ ok: true, uptime: process.uptime() }));

  return app;
}

function startServer() {
  return new Promise((resolve, reject) => {
    const expressApp = createServer();
    server = http.createServer(expressApp);
    server.listen(PORT, '127.0.0.1', () => resolve());
    server.on('error', reject);
  });
}

// ─── Electron Window ───────────────────────────────────────────────────────────
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 420,
    height: 680,
    resizable: true,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadURL(`http://127.0.0.1:${PORT}`);

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

// ─── IPC Handlers ──────────────────────────────────────────────────────────────
ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-close', () => mainWindow?.close());

// ─── App Lifecycle ─────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  try {
    await startServer();
    createWindow();
  } catch (err) {
    console.error('Failed to start server:', err);
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (server) server.close();
});   