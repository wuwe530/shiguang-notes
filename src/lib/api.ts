import type {
  AppSettings,
  FloralApi,
  NewNoteInput,
  Note,
  NotePatch,
} from "../types";
import { sortNotes } from "./note-utils";
import { defaultSettings, normalizeSettings } from "./settings";

const NOTES_KEY = "floral-notepaper.notes.v1";
const SETTINGS_KEY = "floral-notepaper.settings.v1";
const NOTES_EVENT = "floral:notes-changed";
const SETTINGS_EVENT = "floral:settings-changed";
const NAVIGATE_EVENT = "floral:navigate-note";

function makeId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function seedNotes(): Note[] {
  const now = Date.now();
  return [
    {
      id: makeId(),
      title: "欢迎来到拾光笺",
      content:
        "# 欢迎来到拾光笺\n\n拾起零碎灵感，留住日常微光。\n\n- 选中文字，用排版工具一键整理格式\n- 按 `F6` 进入专注写作\n- 在更多操作里选择笺色，纸面与磁贴同步换色\n- 点击左下角「旧笺回望」，随机翻起一段旧时光\n\n> 按 `Ctrl + Space`，随时唤出快捷便签。\n\n## 今日小记\n\n- [x] 打开拾光笺\n- [ ] 写下第一个想法\n",
      category: "开始使用",
      color: "sage",
      pinned: true,
      kind: "note",
      createdAt: new Date(now - 86400000).toISOString(),
      updatedAt: new Date(now).toISOString(),
    },
    {
      id: makeId(),
      title: "今日待办",
      content:
        "## 今日待办\n\n- [ ] 整理课堂笔记\n- [ ] 完成项目中的一个核心功能\n- [ ] 给自己留一点放空的时间\n\n---\n\n把复杂的事情拆小，一步一步完成。",
      category: "个人",
      color: "amber",
      pinned: false,
      kind: "note",
      createdAt: new Date(now - 7200000).toISOString(),
      updatedAt: new Date(now - 3600000).toISOString(),
    },
    {
      id: makeId(),
      title: "Markdown 速查",
      content:
        "# Markdown 速查\n\n**粗体**、*斜体*、~~删除线~~、`行内代码`\n\n| 语法 | 效果 |\n| --- | --- |\n| `# 标题` | 一级标题 |\n| `- [ ] 待办` | 任务列表 |\n\n```ts\nconst idea = \"把灵感写下来\";\nconsole.log(idea);\n```",
      category: "参考",
      color: "paper",
      pinned: false,
      kind: "note",
      createdAt: new Date(now - 172800000).toISOString(),
      updatedAt: new Date(now - 86400000).toISOString(),
    },
  ];
}

function readBrowserNotes(): Note[] {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (raw) return JSON.parse(raw) as Note[];
  } catch {
    // Storage may be unavailable in a restricted browser context.
  }
  const seeded = seedNotes();
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(seeded));
  } catch {
    // The in-memory copy still keeps the preview usable.
  }
  return seeded;
}

let browserNotes: Note[] | undefined;

function getBrowserNotes(): Note[] {
  browserNotes ??= readBrowserNotes();
  return browserNotes;
}

function saveBrowserNotes(notes: Note[]): void {
  browserNotes = notes;
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch {
    // Keep the current session functional even when persistence is blocked.
  }
  window.dispatchEvent(new CustomEvent(NOTES_EVENT, { detail: sortNotes(notes) }));
}

function browserCreate(input: NewNoteInput = {}): Note {
  const now = new Date().toISOString();
  const note: Note = {
    id: makeId(),
    title: input.title ?? "",
    content: input.content ?? "",
    category: input.category ?? "随记",
    color: input.color ?? "paper",
    pinned: false,
    kind: input.kind ?? "note",
    createdAt: now,
    updatedAt: now,
  };
  saveBrowserNotes([note, ...getBrowserNotes()]);
  return note;
}

function browserUpdate(id: string, patch: NotePatch): Note {
  let updated: Note | undefined;
  const notes = getBrowserNotes().map((note) => {
    if (note.id !== id) return note;
    updated = { ...note, ...patch, id: note.id, updatedAt: new Date().toISOString() };
    return updated;
  });
  if (!updated) throw new Error("笔记不存在或已被删除");
  saveBrowserNotes(notes);
  return updated;
}

function browserSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return normalizeSettings(raw ? (JSON.parse(raw) as Partial<AppSettings>) : undefined);
  } catch {
    return defaultSettings;
  }
}

function emitSettingsChanged(settings: AppSettings) {
  window.dispatchEvent(new CustomEvent<AppSettings>(SETTINGS_EVENT, { detail: settings }));
}

function desktopOr<T>(desktop: () => T, browser: () => T): T {
  return window.floralApi ? desktop() : browser();
}

export const notesApi: FloralApi = {
  listNotes: () =>
    desktopOr(
      () => window.floralApi!.listNotes(),
      async () => sortNotes(getBrowserNotes()),
    ),
  createNote: (input) =>
    desktopOr(
      () => window.floralApi!.createNote(input),
      async () => browserCreate(input),
    ),
  updateNote: (id, patch) =>
    desktopOr(
      () => window.floralApi!.updateNote(id, patch),
      async () => browserUpdate(id, patch),
    ),
  deleteNote: (id) =>
    desktopOr(
      () => window.floralApi!.deleteNote(id),
      async () => {
        saveBrowserNotes(getBrowserNotes().filter((note) => note.id !== id));
      },
    ),
  importNote: () =>
    desktopOr(
      () => window.floralApi!.importNote(),
      () =>
        new Promise<Note | null>((resolve, reject) => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".md,.markdown,.txt,text/plain,text/markdown";
          input.onchange = async () => {
            try {
              const file = input.files?.[0];
              if (!file) return resolve(null);
              const content = await file.text();
              resolve(
                browserCreate({
                  title: file.name.replace(/\.(md|markdown|txt)$/i, ""),
                  content,
                  category: "导入",
                }),
              );
            } catch (error) {
              reject(error);
            }
          };
          input.oncancel = () => resolve(null);
          input.click();
        }),
    ),
  exportNote: (id) =>
    desktopOr(
      () => window.floralApi!.exportNote(id),
      async () => {
        const note = getBrowserNotes().find((item) => item.id === id);
        if (!note) throw new Error("笔记不存在或已被删除");
        const title = note.title.trim() || "无标题笔记";
        const fileName = `${title.replace(/[\\/:*?"<>|]/g, "_")}.md`;
        const url = URL.createObjectURL(new Blob([note.content], { type: "text/markdown;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
        return fileName;
      },
    ),
  exportDiagram: (input) =>
    desktopOr(
      () => window.floralApi!.exportDiagram(input),
      async () => {
        let blob: Blob;
        if (input.format === "svg") {
          blob = new Blob([input.content], { type: "image/svg+xml;charset=utf-8" });
        } else {
          const binary = atob(input.content);
          const bytes = new Uint8Array(binary.length);
          for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
          blob = new Blob([bytes], { type: "image/png" });
        }
        const safeTitle = (input.title.trim() || "无标题笔记").replace(/[\\/:*?"<>|]/g, "_");
        const fileName = `${safeTitle}-思维导图.${input.format}`;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
        return fileName;
      },
    ),
  getSettings: () =>
    desktopOr(
      () => window.floralApi!.getSettings(),
      async () => browserSettings(),
    ),
  setSettings: (patch) =>
    desktopOr(
      () => window.floralApi!.setSettings(patch),
      async () => {
        const next = normalizeSettings({ ...browserSettings(), ...patch });
        try {
          localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
        } catch {
          // Ignore unavailable browser storage.
        }
        emitSettingsChanged(next);
        return next;
      },
    ),
  onSettingsChanged: (callback) =>
    desktopOr(
      () => window.floralApi!.onSettingsChanged(callback),
      () => {
        const listener = (event: Event) => callback((event as CustomEvent<AppSettings>).detail);
        window.addEventListener(SETTINGS_EVENT, listener);
        return () => window.removeEventListener(SETTINGS_EVENT, listener);
      },
    ),
  onNotesChanged: (callback) =>
    desktopOr(
      () => window.floralApi!.onNotesChanged(callback),
      () => {
        const listener = (event: Event) => callback((event as CustomEvent<Note[]>).detail);
        window.addEventListener(NOTES_EVENT, listener);
        return () => window.removeEventListener(NOTES_EVENT, listener);
      },
    ),
  onNavigateNote: (callback) =>
    desktopOr(
      () => window.floralApi!.onNavigateNote(callback),
      () => {
        const listener = (event: Event) => callback((event as CustomEvent<string>).detail);
        window.addEventListener(NAVIGATE_EVENT, listener);
        return () => window.removeEventListener(NAVIGATE_EVENT, listener);
      },
    ),
  minimizeWindow: () => window.floralApi?.minimizeWindow(),
  toggleMaximizeWindow: () => window.floralApi?.toggleMaximizeWindow(),
  closeWindow: () => window.floralApi?.closeWindow(),
  openQuickNote: (noteId) => window.floralApi?.openQuickNote(noteId),
  openTile: (noteId) => window.floralApi?.openTile(noteId),
  openMain: (noteId) =>
    desktopOr(
      () => window.floralApi!.openMain(noteId),
      () => {
        if (noteId) window.dispatchEvent(new CustomEvent(NAVIGATE_EVENT, { detail: noteId }));
      },
    ),
  setAlwaysOnTop: (flag) =>
    desktopOr(
      () => window.floralApi!.setAlwaysOnTop(flag),
      async () => flag,
    ),
};

export const isDesktop = Boolean(window.floralApi);
