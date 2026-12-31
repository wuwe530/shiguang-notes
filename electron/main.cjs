const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  shell,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const crypto = require("node:crypto");

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const iconPath = path.join(__dirname, "..", "assets", "icon.png");
const DEFAULT_SETTINGS = {
  theme: "system",
  accent: "bamboo",
  fontSize: 15,
  paperTexture: true,
  closeToTray: false,
  autostart: false,
};

let mainWindow = null;
let quickWindow = null;
let tray = null;
let isQuitting = false;
let storePromise = null;
let settingsCache = { ...DEFAULT_SETTINGS };
let settingsWriteQueue = Promise.resolve();
let writeQueue = Promise.resolve();
const tileWindows = new Map();

function now() {
  return new Date().toISOString();
}

function seedNotes() {
  const timestamp = Date.now();
  return [
    {
      id: crypto.randomUUID(),
      title: "欢迎来到拾光笺",
      content:
        "# 欢迎来到拾光笺\n\n拾起零碎灵感，留住日常微光。\n\n- 选中文字，用排版工具一键整理格式\n- 按 `F6` 进入专注写作\n- 在更多操作里选择笺色，纸面与磁贴同步换色\n- 点击左下角「旧笺回望」，随机翻起一段旧时光\n\n> 按 `Ctrl + Space`，随时唤出快捷便签。\n\n## 今日小记\n\n- [x] 打开拾光笺\n- [ ] 写下第一个想法\n",
      category: "开始使用",
      color: "sage",
      pinned: true,
      kind: "note",
      createdAt: new Date(timestamp - 86400000).toISOString(),
      updatedAt: new Date(timestamp).toISOString(),
    },
    {
      id: crypto.randomUUID(),
      title: "今日待办",
      content:
        "## 今日待办\n\n- [ ] 整理课堂笔记\n- [ ] 完成项目中的一个核心功能\n- [ ] 给自己留一点放空的时间\n\n---\n\n把复杂的事情拆小，一步一步完成。",
      category: "个人",
      color: "amber",
      pinned: false,
      kind: "note",
      createdAt: new Date(timestamp - 7200000).toISOString(),
      updatedAt: new Date(timestamp - 3600000).toISOString(),
    },
    {
      id: crypto.randomUUID(),
      title: "Markdown 速查",
      content:
        "# Markdown 速查\n\n**粗体**、*斜体*、~~删除线~~、`行内代码`\n\n| 语法 | 效果 |\n| --- | --- |\n| `# 标题` | 一级标题 |\n| `- [ ] 待办` | 任务列表 |\n\n```ts\nconst idea = \"把灵感写下来\";\nconsole.log(idea);\n```",
      category: "参考",
      color: "paper",
      pinned: false,
      kind: "note",
      createdAt: new Date(timestamp - 172800000).toISOString(),
      updatedAt: new Date(timestamp - 86400000).toISOString(),
    },
  ];
}

function storePath() {
  return path.join(app.getPath("userData"), "notes.json");
}

function settingsPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(value, null, 2), "utf8");
  await fs.rename(tempPath, filePath);
}

async function loadStore() {
  if (storePromise) return storePromise;
  storePromise = (async () => {
    try {
      const parsed = JSON.parse(await fs.readFile(storePath(), "utf8"));
      if (!Array.isArray(parsed.notes)) throw new Error("Invalid notes store");
      return { version: 1, notes: parsed.notes };
    } catch (error) {
      if (error.code !== "ENOENT") {
        console.error("Unable to read notes store; creating a fresh one:", error.message);
      }
      const fresh = { version: 1, notes: seedNotes() };
      await writeJson(storePath(), fresh);
      return fresh;
    }
  })();
  return storePromise;
}

function enqueue(operation) {
  const run = writeQueue.then(operation, operation);
  writeQueue = run.catch(() => undefined);
  return run;
}

function sortedNotes(notes) {
  return [...notes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

function broadcast(channel, payload) {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

async function broadcastNotes() {
  const store = await loadStore();
  broadcast("notes:changed", sortedNotes(store.notes));
}

async function createNote(input = {}) {
  return enqueue(async () => {
    const store = await loadStore();
    const timestamp = now();
    const note = {
      id: crypto.randomUUID(),
      title: typeof input.title === "string" ? input.title : "",
      content: typeof input.content === "string" ? input.content : "",
      category: typeof input.category === "string" ? input.category : "随记",
      color: ["paper", "sage", "rose", "sky", "amber"].includes(input.color)
        ? input.color
        : "paper",
      pinned: false,
      kind: input.kind === "quick" ? "quick" : "note",
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    store.notes.unshift(note);
    await writeJson(storePath(), store);
    await broadcastNotes();
    return note;
  });
}

async function updateNote(id, patch) {
  return enqueue(async () => {
    const store = await loadStore();
    const note = store.notes.find((item) => item.id === id);
    if (!note) throw new Error("笔记不存在或已被删除");
    for (const key of ["title", "content", "category"]) {
      if (typeof patch?.[key] === "string") note[key] = patch[key];
    }
    if (["paper", "sage", "rose", "sky", "amber"].includes(patch?.color)) {
      note.color = patch.color;
    }
    if (typeof patch?.pinned === "boolean") note.pinned = patch.pinned;
    if (["note", "quick"].includes(patch?.kind)) note.kind = patch.kind;
    note.updatedAt = now();
    await writeJson(storePath(), store);
    await broadcastNotes();
    return note;
  });
}

function normalizeSettings(input = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...input };
  return {
    theme: ["light", "dark", "system"].includes(merged.theme) ? merged.theme : DEFAULT_SETTINGS.theme,
    accent: ["bamboo", "indigo", "cinnabar"].includes(merged.accent) ? merged.accent : DEFAULT_SETTINGS.accent,
    fontSize: Number.isFinite(merged.fontSize)
      ? Math.min(22, Math.max(12, Math.round(merged.fontSize)))
      : DEFAULT_SETTINGS.fontSize,
    paperTexture: typeof merged.paperTexture === "boolean" ? merged.paperTexture : DEFAULT_SETTINGS.paperTexture,
    closeToTray: typeof merged.closeToTray === "boolean" ? merged.closeToTray : DEFAULT_SETTINGS.closeToTray,
    autostart: typeof merged.autostart === "boolean" ? merged.autostart : DEFAULT_SETTINGS.autostart,
  };
}

async function readSettings() {
  try {
    const saved = JSON.parse(await fs.readFile(settingsPath(), "utf8"));
    settingsCache = normalizeSettings(saved);
  } catch {
    settingsCache = { ...DEFAULT_SETTINGS };
  }
  return settingsCache;
}

function saveSettings(patch) {
  const operation = settingsWriteQueue.then(async () => {
    const next = normalizeSettings({ ...settingsCache, ...patch });
    settingsCache = next;
    await writeJson(settingsPath(), next);
    if (app.isPackaged && typeof patch?.autostart === "boolean") {
      app.setLoginItemSettings({ openAtLogin: next.autostart });
    }
    broadcast("settings:changed", next);
    return next;
  });
  settingsWriteQueue = operation.catch(() => {});
  return operation;
}

function viewOptions(view, noteId) {
  return noteId ? { view, noteId } : { view };
}

function loadView(window, view, noteId) {
  const query = viewOptions(view, noteId);
  if (isDev) {
    const url = new URL(process.env.VITE_DEV_SERVER_URL);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    window.loadURL(url.toString());
  } else {
    window.loadFile(path.join(__dirname, "..", "dist", "index.html"), { query });
  }
}

function windowOptions(width, height) {
  return {
    width,
    height,
    show: false,
    frame: false,
    backgroundColor: "#f2eee5",
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  };
}

function protectNavigation(window) {
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
}

function showMain(noteId) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    if (noteId) mainWindow.webContents.send("notes:navigate", noteId);
    return mainWindow;
  }
  mainWindow = new BrowserWindow({
    ...windowOptions(1180, 760),
    minWidth: 900,
    minHeight: 620,
    title: "拾光笺",
  });
  protectNavigation(mainWindow);
  loadView(mainWindow, "main", noteId);
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("close", (event) => {
    if (!isQuitting && settingsCache.closeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  return mainWindow;
}

function showQuickNote(noteId) {
  if (quickWindow && !quickWindow.isDestroyed()) {
    quickWindow.show();
    quickWindow.focus();
    if (noteId) quickWindow.webContents.send("notes:navigate", noteId);
    return;
  }
  quickWindow = new BrowserWindow({
    ...windowOptions(430, 500),
    minWidth: 340,
    minHeight: 360,
    title: "快捷便签",
    alwaysOnTop: true,
    maximizable: false,
  });
  protectNavigation(quickWindow);
  loadView(quickWindow, "quick", noteId);
  quickWindow.once("ready-to-show", () => quickWindow?.show());
  quickWindow.on("closed", () => {
    quickWindow = null;
  });
}

function showTile(noteId) {
  const existing = tileWindows.get(noteId);
  if (existing && !existing.isDestroyed()) {
    existing.show();
    existing.focus();
    return;
  }
  const tile = new BrowserWindow({
    ...windowOptions(360, 430),
    minWidth: 260,
    minHeight: 260,
    title: "拾光笺磁贴",
    alwaysOnTop: true,
    skipTaskbar: true,
  });
  tileWindows.set(noteId, tile);
  protectNavigation(tile);
  loadView(tile, "tile", noteId);
  tile.once("ready-to-show", () => tile.show());
  tile.on("closed", () => tileWindows.delete(noteId));
}

function createTray() {
  if (tray) return;
  const image = nativeImage.createFromPath(iconPath).resize({ width: 24, height: 24 });
  tray = new Tray(image);
  tray.setToolTip("拾光笺 · Ctrl+Space 快捷便签");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "打开拾光笺", click: () => showMain() },
      { label: "新建快捷便签", click: () => showQuickNote() },
      { type: "separator" },
      {
        label: "退出",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on("click", () => showMain());
}

function senderWindow(event) {
  return BrowserWindow.fromWebContents(event.sender);
}

function registerIpc() {
  ipcMain.handle("notes:list", async () => sortedNotes((await loadStore()).notes));
  ipcMain.handle("notes:create", (_event, input) => createNote(input));
  ipcMain.handle("notes:update", (_event, { id, patch }) => updateNote(id, patch));
  ipcMain.handle("notes:delete", (_event, id) =>
    enqueue(async () => {
      const store = await loadStore();
      store.notes = store.notes.filter((note) => note.id !== id);
      await writeJson(storePath(), store);
      const tile = tileWindows.get(id);
      if (tile && !tile.isDestroyed()) tile.close();
      await broadcastNotes();
    }),
  );
  ipcMain.handle("notes:import", async (event) => {
    const result = await dialog.showOpenDialog(senderWindow(event), {
      title: "导入 Markdown 笔记",
      properties: ["openFile"],
      filters: [
        { name: "Markdown / 文本", extensions: ["md", "markdown", "txt"] },
      ],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const filePath = result.filePaths[0];
    const content = await fs.readFile(filePath, "utf8");
    return createNote({
      title: path.basename(filePath).replace(/\.(md|markdown|txt)$/i, ""),
      content,
      category: "导入",
    });
  });
  ipcMain.handle("notes:export", async (event, id) => {
    const store = await loadStore();
    const note = store.notes.find((item) => item.id === id);
    if (!note) throw new Error("笔记不存在或已被删除");
    const title = (note.title.trim() || "无标题笔记").replace(/[\\/:*?"<>|]/g, "_");
    const result = await dialog.showSaveDialog(senderWindow(event), {
      title: "导出 Markdown 笔记",
      defaultPath: path.join(app.getPath("documents"), `${title}.md`),
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (result.canceled || !result.filePath) return null;
    await fs.writeFile(result.filePath, note.content, "utf8");
    return result.filePath;
  });
  ipcMain.handle("notes:export-diagram", async (event, input) => {
    const format = input?.format;
    if (!["svg", "png"].includes(format)) throw new Error("不支持的思维导图格式");
    if (typeof input?.content !== "string" || !input.content.length) {
      throw new Error("思维导图内容为空");
    }
    if (input.content.length > 30_000_000) throw new Error("思维导图过大，请先折叠部分分支");
    const title = (typeof input.title === "string" ? input.title.trim() : "") || "无标题笔记";
    const safeTitle = `${title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 80)}-思维导图`;
    const result = await dialog.showSaveDialog(senderWindow(event), {
      title: `导出 ${format.toUpperCase()} 思维导图`,
      defaultPath: path.join(app.getPath("documents"), `${safeTitle}.${format}`),
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    });
    if (result.canceled || !result.filePath) return null;
    const output = format === "png" ? Buffer.from(input.content, "base64") : Buffer.from(input.content, "utf8");
    if (output.length > 25_000_000) throw new Error("图片过大，请先折叠部分分支");
    if (format === "png" && !output.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      throw new Error("PNG 数据无效，请重新导出");
    }
    await fs.writeFile(result.filePath, output);
    return result.filePath;
  });
  ipcMain.handle("settings:get", () => settingsCache);
  ipcMain.handle("settings:set", (_event, patch) => saveSettings(patch));
  ipcMain.handle("window:set-always-on-top", (event, flag) => {
    const window = senderWindow(event);
    if (!window) return false;
    window.setAlwaysOnTop(Boolean(flag));
    return window.isAlwaysOnTop();
  });
  ipcMain.on("window:minimize", (event) => senderWindow(event)?.minimize());
  ipcMain.on("window:toggle-maximize", (event) => {
    const window = senderWindow(event);
    if (!window) return;
    if (window.isMaximized()) window.unmaximize();
    else window.maximize();
  });
  ipcMain.on("window:close", (event) => senderWindow(event)?.close());
  ipcMain.on("window:open-quick", (_event, noteId) => showQuickNote(noteId));
  ipcMain.on("window:open-tile", (_event, noteId) => {
    if (typeof noteId === "string") showTile(noteId);
  });
  ipcMain.on("window:open-main", (_event, noteId) => showMain(noteId));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => showMain());
  app.whenReady().then(async () => {
    app.setAppUserModelId("com.shiguangjian.app");
    await readSettings();
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: settingsCache.autostart });
    registerIpc();
    showMain();
    createTray();
    if (!globalShortcut.register("Control+Space", () => showQuickNote())) {
      console.warn("Ctrl+Space could not be registered as a global shortcut");
    }
    app.on("activate", () => showMain());
  });
}

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
