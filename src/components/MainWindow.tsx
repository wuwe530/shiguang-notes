import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  BookOpen,
  BrainCircuit,
  Check,
  Clock3,
  Code2,
  Columns2,
  Download,
  Edit3,
  FileText,
  Folder,
  Heading2,
  History,
  Italic,
  Link2,
  List,
  ListChecks,
  LoaderCircle,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  PanelLeft,
  PanelTop,
  Pin,
  Plus,
  Search,
  Settings,
  StickyNote,
  Strikethrough,
  SunMedium,
  TextQuote,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { notesApi } from "../lib/api";
import {
  applyMarkdownFormat,
  buildPreview,
  countNoteChars,
  estimateReadingMinutes,
  filterNotes,
  formatFullDate,
  formatNoteDate,
  getDisplayTitle,
  sortNotes,
} from "../lib/note-utils";
import type { MarkdownFormat } from "../lib/note-utils";
import type { AppSettings, Note, NoteColor, NotePatch, ViewMode } from "../types";
import { defaultSettings, normalizeSettings } from "../lib/settings";
import { MarkdownPreview } from "./MarkdownPreview";
import { MindMap } from "./MindMap";
import { SettingsModal } from "./SettingsModal";
import { WindowControls } from "./WindowControls";

interface MainWindowProps {
  noteId?: string;
  onSettingsChange?: (settings: AppSettings) => void;
}

type Filter = "all" | "quick" | "pinned";
type SaveState = "saved" | "saving" | "error";

const colorOptions: { value: NoteColor; label: string }[] = [
  { value: "paper", label: "米白" },
  { value: "sage", label: "竹影" },
  { value: "rose", label: "藕粉" },
  { value: "sky", label: "天青" },
  { value: "amber", label: "杏黄" },
];

export function MainWindow({ noteId, onSettingsChange }: MainWindowProps) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(noteId ?? null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [mainPinned, setMainPinned] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [toast, setToast] = useState("");

  const searchRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const previousViewMode = useRef<ViewMode>("split");
  const selectedIdRef = useRef(selectedId);
  const pendingPatches = useRef(new Map<string, NotePatch>());
  const saveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inFlight = useRef(new Map<string, Promise<boolean>>());
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2800);
  }, []);

  const flushNote = useCallback((id: string): Promise<boolean> => {
    const active = inFlight.current.get(id);
    if (active) {
      return active.then((saved) =>
        pendingPatches.current.has(id) ? flushNoteRef.current(id) : saved,
      );
    }
    const patch = pendingPatches.current.get(id);
    if (!patch) return Promise.resolve(true);
    pendingPatches.current.delete(id);
    if (selectedIdRef.current === id) setSaveState("saving");

    const work = (async () => {
      try {
        await notesApi.updateNote(id, patch);
        if (selectedIdRef.current === id && !pendingPatches.current.has(id)) setSaveState("saved");
        return true;
      } catch {
        pendingPatches.current.set(id, { ...patch, ...pendingPatches.current.get(id) });
        if (selectedIdRef.current === id) setSaveState("error");
        return false;
      } finally {
        inFlight.current.delete(id);
        if (pendingPatches.current.has(id)) {
          const timer = setTimeout(() => void flushNoteRef.current(id), 250);
          saveTimers.current.set(id, timer);
        }
      }
    })();
    inFlight.current.set(id, work);
    return work;
  }, []);

  const flushNoteRef = useRef(flushNote);
  useEffect(() => {
    flushNoteRef.current = flushNote;
  }, [flushNote]);

  const applyPatch = useCallback((id: string, patch: NotePatch, immediate = false) => {
    setNotes((current) =>
      sortNotes(
        current.map((note) =>
          note.id === id ? { ...note, ...patch, updatedAt: new Date().toISOString() } : note,
        ),
      ),
    );
    pendingPatches.current.set(id, { ...pendingPatches.current.get(id), ...patch });
    if (selectedIdRef.current === id) setSaveState("saving");
    const existingTimer = saveTimers.current.get(id);
    if (existingTimer) clearTimeout(existingTimer);
    if (immediate) {
      void flushNoteRef.current(id);
    } else {
      const timer = setTimeout(() => void flushNoteRef.current(id), 450);
      saveTimers.current.set(id, timer);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const [loadedNotes, loadedSettings] = await Promise.all([
          notesApi.listNotes(),
          notesApi.getSettings(),
        ]);
        if (!active) return;
        setNotes(sortNotes(loadedNotes));
        setSettings(normalizeSettings(loadedSettings));
        setSelectedId((current) =>
          current && loadedNotes.some((note) => note.id === current)
            ? current
            : (sortNotes(loadedNotes)[0]?.id ?? null),
        );
      } catch (reason) {
        if (active) setLoadError(reason instanceof Error ? reason.message : "无法读取本地笔记");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();

    const unsubscribeNotes = notesApi.onNotesChanged((incoming) => {
      const merged = incoming.map((note) => {
        const pending = pendingPatches.current.get(note.id);
        return pending ? { ...note, ...pending } : note;
      });
      setNotes(sortNotes(merged));
      setSelectedId((current) =>
        current && merged.some((note) => note.id === current) ? current : (merged[0]?.id ?? null),
      );
    });
    const unsubscribeNavigate = notesApi.onNavigateNote((id) => {
      setSelectedId(id);
      setFilter("all");
      setQuery("");
    });
    const unsubscribeSettings = notesApi.onSettingsChanged((incoming) => {
      setSettings(normalizeSettings(incoming));
    });
    return () => {
      active = false;
      unsubscribeNotes();
      unsubscribeNavigate();
      unsubscribeSettings();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const selectedNote = notes.find((note) => note.id === selectedId) ?? null;
  const visibleNotes = useMemo(() => {
    const byFilter = notes.filter((note) => {
      if (filter === "quick") return note.kind === "quick";
      if (filter === "pinned") return note.pinned;
      return true;
    });
    return filterNotes(byFilter, query);
  }, [filter, notes, query]);
  const totalChars = useMemo(
    () => notes.reduce((total, note) => total + countNoteChars(note.content), 0),
    [notes],
  );

  const createNewNote = useCallback(async () => {
    try {
      const note = await notesApi.createNote({ category: "随记" });
      setSelectedId(note.id);
      setFilter("all");
      setQuery("");
      setViewMode("edit");
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : "新建笔记失败");
    }
  }, [showToast]);

  const toggleFocusMode = useCallback(() => {
    if (focusMode) {
      setFocusMode(false);
      setViewMode(previousViewMode.current);
      return;
    }
    previousViewMode.current = viewMode;
    setFocusMode(true);
    setViewMode("edit");
    setMenuOpen(false);
  }, [focusMode, viewMode]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (settingsOpen || deleteConfirm) {
        if (event.key === "Escape" && deleteConfirm) {
          event.preventDefault();
          setDeleteConfirm(false);
        }
        return;
      }
      if (event.key === "Escape" && menuOpen) {
        event.preventDefault();
        setMenuOpen(false);
        return;
      }
      if (event.key === "F6") {
        event.preventDefault();
        toggleFocusMode();
        return;
      }
      if (event.key === "Escape" && focusMode) {
        event.preventDefault();
        toggleFocusMode();
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLocaleLowerCase() === "n") {
        event.preventDefault();
        void createNewNote();
      }
      if (event.key.toLocaleLowerCase() === "f") {
        event.preventDefault();
        if (focusMode) toggleFocusMode();
        requestAnimationFrame(() => searchRef.current?.focus());
      }
      if (event.key.toLocaleLowerCase() === "s" && selectedIdRef.current) {
        event.preventDefault();
        void flushNoteRef.current(selectedIdRef.current);
      }
      if (event.key === "\\" && !focusMode) {
        event.preventDefault();
        setSidebarCollapsed((collapsed) => !collapsed);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [createNewNote, deleteConfirm, focusMode, menuOpen, settingsOpen, toggleFocusMode]);

  async function flushAll(): Promise<boolean> {
    const active = [...inFlight.current.values()];
    if (active.length) await Promise.all(active);
    const ids = [...pendingPatches.current.keys()];
    if (!ids.length) return true;
    const results = await Promise.all(ids.map((id) => flushNoteRef.current(id)));
    return results.every(Boolean);
  }

  async function closeMainWindow() {
    if (await flushAll()) notesApi.closeWindow();
    else showToast("部分修改尚未保存，请检查网络或文件权限后重试");
  }

  async function importNote() {
    setMenuOpen(false);
    try {
      const note = await notesApi.importNote();
      if (note) {
        setSelectedId(note.id);
        setFilter("all");
        setQuery("");
        showToast("Markdown 笔记已导入");
      }
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : "导入失败");
    }
  }

  async function exportNote() {
    if (!selectedNote) return;
    setMenuOpen(false);
    try {
      if (!(await flushNoteRef.current(selectedNote.id))) throw new Error("请先完成未保存的修改");
      const result = await notesApi.exportNote(selectedNote.id);
      if (result) showToast("已导出为 Markdown 文件");
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : "导出失败");
    }
  }

  async function deleteNote() {
    if (!selectedNote) return;
    const id = selectedNote.id;
    const timer = saveTimers.current.get(id);
    if (timer) clearTimeout(timer);
    pendingPatches.current.delete(id);
    try {
      await notesApi.deleteNote(id);
      setDeleteConfirm(false);
      setMenuOpen(false);
      showToast("笔记已删除");
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : "删除失败");
    }
  }

  async function openTile() {
    if (!selectedNote) return;
    setMenuOpen(false);
    if (!(await flushNoteRef.current(selectedNote.id))) {
      showToast("请先完成未保存的修改");
      return;
    }
    notesApi.openTile(selectedNote.id);
  }

  function revisitNote() {
    const candidates = notes.filter((note) => note.id !== selectedId);
    if (!candidates.length) {
      showToast("再写一篇，就能与旧时光重逢");
      return;
    }
    const oldestFirst = [...candidates].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    const olderHalf = oldestFirst.slice(0, Math.max(1, Math.ceil(oldestFirst.length / 2)));
    const next = olderHalf[Math.floor(Math.random() * olderHalf.length)];
    setFilter("all");
    setQuery("");
    setSelectedId(next.id);
    showToast(`已翻开《${getDisplayTitle(next)}》`);
  }

  function applyFormatting(format: MarkdownFormat) {
    const editor = editorRef.current;
    if (!selectedNote || !editor) return;
    const result = applyMarkdownFormat(
      selectedNote.content,
      editor.selectionStart,
      editor.selectionEnd,
      format,
    );
    applyPatch(selectedNote.id, { content: result.content });
    requestAnimationFrame(() => {
      editor.focus();
      editor.selectionStart = result.selectionStart;
      editor.selectionEnd = result.selectionEnd;
    });
  }

  const viewButtons: { value: ViewMode; label: string; icon: typeof Edit3 }[] = [
    { value: "edit", label: "编辑", icon: Edit3 },
    { value: "split", label: "分栏", icon: Columns2 },
    { value: "preview", label: "预览", icon: BookOpen },
    { value: "mindmap", label: "脑图", icon: BrainCircuit },
  ];
  type FormatButton = { value: MarkdownFormat; label: string; icon: typeof Bold; shortcut?: string };
  const formatGroups: FormatButton[][] = [
    [
      { value: "bold", label: "加粗", icon: Bold, shortcut: "Ctrl B" },
      { value: "italic", label: "斜体", icon: Italic, shortcut: "Ctrl I" },
      { value: "strikethrough", label: "删除线", icon: Strikethrough },
    ],
    [
      { value: "heading", label: "二级标题", icon: Heading2 },
      { value: "quote", label: "引用", icon: TextQuote },
      { value: "list", label: "无序列表", icon: List },
      { value: "task", label: "任务清单", icon: ListChecks },
    ],
    [
      { value: "code", label: "行内代码", icon: Code2 },
      { value: "link", label: "插入链接", icon: Link2 },
    ],
  ];
  const selectedPaperLabel =
    colorOptions.find((color) => color.value === (selectedNote?.color ?? "paper"))?.label ?? "米白";

  return (
    <main className={`app-shell ${focusMode ? "focus-mode" : ""} ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <header className="app-titlebar">
        <div className="titlebar-brand">
          <span className="titlebar-seal"><SunMedium size={14} strokeWidth={2} /></span>
          <span>拾光笺</span>
          <span className="titlebar-divider" />
          <span className="titlebar-subtitle">拾起微光，落笔成笺</span>
        </div>
        <span className="titlebar-document">{selectedNote ? getDisplayTitle(selectedNote) : "静候落笔"}</span>
        <WindowControls onClose={() => void closeMainWindow()} />
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <div className="sidebar-brand">
            <div className="brand-mark"><SunMedium size={27} strokeWidth={1.45} /></div>
            <div>
              <h1>拾光笺</h1>
              <p>SHIGUANG NOTES</p>
            </div>
          </div>

          <button type="button" className="new-note-button" onClick={() => void createNewNote()}>
            <Plus size={17} />
            <span>新建笔记</span>
            <kbd>Ctrl N</kbd>
          </button>

          <label className="search-box">
            <Search size={15} />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索笔记…"
              aria-label="搜索笔记"
            />
            {query ? (
              <button type="button" onClick={() => setQuery("")} aria-label="清空搜索">
                <X size={13} />
              </button>
            ) : (
              <kbd className="search-shortcut">Ctrl F</kbd>
            )}
          </label>

          <nav className="note-filters" aria-label="笔记筛选">
            <button type="button" className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>
              <FileText size={15} /><span>全部笔记</span><span className="filter-count">{notes.length}</span>
            </button>
            <button type="button" className={filter === "quick" ? "active" : ""} onClick={() => setFilter("quick")}>
              <StickyNote size={15} /><span>快捷便签</span><span className="filter-count">{notes.filter((note) => note.kind === "quick").length}</span>
            </button>
            <button type="button" className={filter === "pinned" ? "active" : ""} onClick={() => setFilter("pinned")}>
              <Pin size={15} /><span>已置顶</span><span className="filter-count">{notes.filter((note) => note.pinned).length}</span>
            </button>
          </nav>

          <div className="notes-section-heading">
            <span>拾光集</span>
            <span>{visibleNotes.length}</span>
          </div>

          <div className="notes-list" role="list">
            {visibleNotes.map((note) => (
              <button
                type="button"
                role="listitem"
                key={note.id}
                className={`note-list-item ${selectedId === note.id ? "active" : ""}`}
                onClick={() => setSelectedId(note.id)}
              >
                <span className={`note-color-dot dot-${note.color}`} />
                <span className="note-list-content">
                  <span className="note-list-title">
                    <span>{getDisplayTitle(note)}</span>
                    {note.pinned && <Pin size={11} fill="currentColor" />}
                  </span>
                  <span className="note-list-preview">{buildPreview(note.content) || "空白笔记"}</span>
                  <span className="note-list-meta">
                    <span>{note.category || "随记"}</span>
                    <time>{formatNoteDate(note.updatedAt)}</time>
                  </span>
                </span>
              </button>
            ))}
            {!visibleNotes.length && !loading && (
              <div className="notes-empty">
                <Search size={20} />
                <p>{query ? "没有找到匹配的笔记" : "这里还没有笔记"}</p>
              </div>
            )}
          </div>

          <button type="button" className="revisit-button" onClick={revisitNote} title="从较早的笔记中随机翻开一篇">
            <span className="revisit-icon"><History size={17} /></span>
            <span className="revisit-copy">
              <strong>旧笺回望</strong>
              <small>{notes.length} 篇 · {totalChars} 字 · 随机重拾灵感</small>
            </span>
          </button>

          <button type="button" className="sidebar-settings" onClick={() => setSettingsOpen(true)}>
            <Settings size={16} />
            <span>偏好设置</span>
            <span className="settings-pill">主题</span>
          </button>
        </aside>

        <section className={`editor-section paper-${selectedNote?.color ?? "paper"}`}>
          {loading ? (
            <div className="center-state"><LoaderCircle size={25} className="spin" /><p>正在铺开纸笺…</p></div>
          ) : loadError ? (
            <div className="center-state error-state"><FileText size={28} /><p>{loadError}</p></div>
          ) : selectedNote ? (
            <>
              <div className="editor-toolbar">
                <div className="editor-toolbar-left">
                  <button
                    type="button"
                    className={`icon-button sidebar-toggle ${sidebarCollapsed ? "selected" : ""}`}
                    onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
                    aria-label={sidebarCollapsed ? "展开侧栏" : "收起侧栏"}
                    aria-pressed={sidebarCollapsed}
                    title={sidebarCollapsed ? "展开侧栏 · Ctrl+\\" : "收起侧栏 · Ctrl+\\"}
                  >
                    <PanelLeft size={16} />
                  </button>
                  <div className="view-switcher" aria-label="编辑视图">
                    {viewButtons.map(({ value, label, icon: Icon }) => (
                      <button
                        type="button"
                        key={value}
                        className={viewMode === value ? "active" : ""}
                        onClick={() => setViewMode(value)}
                        aria-pressed={viewMode === value}
                      >
                        <Icon size={14} /><span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="editor-actions">
                  <button
                    type="button"
                    className={`icon-button ${focusMode ? "selected" : ""}`}
                    onClick={toggleFocusMode}
                    aria-label={focusMode ? "退出专注模式" : "进入专注模式"}
                    title={focusMode ? "退出专注 · Esc" : "专注写作 · F6"}
                  >
                    {focusMode ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
                  </button>
                  <button
                    type="button"
                    className={`icon-button ${mainPinned ? "selected" : ""}`}
                    onClick={async () => setMainPinned(await notesApi.setAlwaysOnTop(!mainPinned))}
                    aria-label={mainPinned ? "取消窗口置顶" : "置顶主窗口"}
                    title={mainPinned ? "取消窗口置顶" : "置顶主窗口"}
                  >
                    <PanelTop size={17} />
                  </button>
                  <button type="button" className="icon-button" onClick={() => notesApi.openQuickNote()} aria-label="打开快捷便签" title="快捷便签 · Ctrl+Space">
                    <StickyNote size={17} />
                  </button>
                  <div className="menu-anchor">
                    <button type="button" className={`icon-button ${menuOpen ? "selected" : ""}`} onClick={() => setMenuOpen((open) => !open)} aria-label="更多操作" aria-expanded={menuOpen}>
                      <MoreHorizontal size={19} />
                    </button>
                    {menuOpen && (
                      <>
                        <button type="button" className="menu-backdrop" aria-label="关闭菜单" onClick={() => setMenuOpen(false)} />
                        <div className="note-menu">
                          <div className="menu-caption">纸笺管理</div>
                          <button type="button" onClick={() => void openTile()}><PanelTop size={15} />打开桌面磁贴</button>
                          <button type="button" onClick={() => applyPatch(selectedNote.id, { pinned: !selectedNote.pinned }, true)}>
                            <Pin size={15} />{selectedNote.pinned ? "取消笔记置顶" : "置顶这条笔记"}
                          </button>
                          <div className="menu-separator" />
                          <button type="button" onClick={() => void importNote()}><Upload size={15} />导入 Markdown</button>
                          <button type="button" onClick={() => void exportNote()}><Download size={15} />导出 Markdown</button>
                          <div className="menu-separator" />
                          <div className="menu-color-row">
                            <span>笺色 · 纸面与磁贴同步</span>
                            <div>
                              {colorOptions.map((color) => (
                                <button
                                  type="button"
                                  key={color.value}
                                  className={`color-swatch swatch-${color.value} ${selectedNote.color === color.value ? "active" : ""}`}
                                  onClick={() => applyPatch(selectedNote.id, { color: color.value }, true)}
                                  aria-label={color.label}
                                  title={color.label}
                                />
                              ))}
                            </div>
                          </div>
                          <div className="menu-separator" />
                          <button type="button" className="danger-item" onClick={() => setDeleteConfirm(true)}><Trash2 size={15} />删除笔记</button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="paper-stage">
                <article className="paper-sheet">
                  <span className="paper-watermark" aria-hidden="true">光</span>
                  <div className="note-heading">
                    <input
                      className="note-title-input"
                      value={selectedNote.title}
                      onChange={(event) => applyPatch(selectedNote.id, { title: event.target.value })}
                      placeholder="无标题笔记"
                      aria-label="笔记标题"
                      readOnly={viewMode === "preview" || viewMode === "mindmap"}
                    />
                    <div className="note-heading-meta">
                      <label>
                        <Folder size={12} />
                        <input
                          value={selectedNote.category}
                          onChange={(event) => applyPatch(selectedNote.id, { category: event.target.value })}
                          aria-label="笔记分类"
                          readOnly={viewMode === "preview" || viewMode === "mindmap"}
                        />
                      </label>
                      <span className="meta-date">{formatFullDate(selectedNote.updatedAt)}</span>
                      <span className="note-color-chip" title="在右上角“更多操作”中可更换笺色">
                        <i className={`chip-color chip-${selectedNote.color}`} />纸色 · {selectedPaperLabel}
                      </span>
                    </div>
                  </div>

                  {(viewMode === "edit" || viewMode === "split") && (
                    <div className="format-toolbar" role="toolbar" aria-label="Markdown 排版工具">
                      <div className="format-buttons">
                        {formatGroups.map((group, groupIndex) => (
                          <div className="format-group" key={groupIndex}>
                            {group.map(({ value, label, icon: Icon, shortcut }) => (
                              <button
                                type="button"
                                key={value}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => applyFormatting(value)}
                                aria-label={label}
                                title={shortcut ? `${label} · ${shortcut}` : label}
                              >
                                <Icon size={15} />
                              </button>
                            ))}
                          </div>
                        ))}
                      </div>
                      <span className="format-hint">{focusMode ? "Esc 退出专注" : "选中文字 · 一键排版"}</span>
                    </div>
                  )}

                  {viewMode === "mindmap" ? (
                    <div className="editor-body mode-mindmap">
                      <MindMap
                        key={selectedNote.id}
                        note={selectedNote}
                        onEdit={() => setViewMode("edit")}
                        onToast={showToast}
                      />
                    </div>
                  ) : (
                  <div className={`editor-body mode-${viewMode}`}>
                    {viewMode !== "preview" && (
                      <div className="editor-pane">
                        <div className="pane-label"><span className="pane-title">MARKDOWN</span><span className="char-count">{countNoteChars(selectedNote.content)} 字</span></div>
                        <textarea
                          ref={editorRef}
                          className="markdown-editor"
                          value={selectedNote.content}
                          onChange={(event) => applyPatch(selectedNote.id, { content: event.target.value })}
                          onKeyDown={(event) => {
                            if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === "b") {
                              event.preventDefault();
                              applyFormatting("bold");
                              return;
                            }
                            if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === "i") {
                              event.preventDefault();
                              applyFormatting("italic");
                              return;
                            }
                            if (event.key === "Tab") {
                              event.preventDefault();
                              const target = event.currentTarget;
                              const start = target.selectionStart;
                              const end = target.selectionEnd;
                              const next = `${selectedNote.content.slice(0, start)}  ${selectedNote.content.slice(end)}`;
                              applyPatch(selectedNote.id, { content: next });
                              requestAnimationFrame(() => {
                                target.selectionStart = target.selectionEnd = start + 2;
                              });
                            }
                          }}
                          placeholder={"# 从一个标题开始…\n\n把此刻的微光，留在这张笺上。"}
                          aria-label="Markdown 编辑器"
                          spellCheck={false}
                        />
                      </div>
                    )}
                    {viewMode !== "edit" && (
                      <div className="preview-pane">
                        <div className="pane-label"><span className="pane-title">PREVIEW</span><span className="live-badge">实时预览</span></div>
                        <MarkdownPreview content={selectedNote.content} />
                      </div>
                    )}
                  </div>
                  )}

                  <footer className="editor-statusbar">
                    <span className={`save-status save-${saveState}`}>
                      {saveState === "saving" ? <LoaderCircle size={12} className="spin" /> : saveState === "saved" ? <Check size={12} /> : <X size={12} />}
                      {saveState === "saving" ? "正在保存" : saveState === "saved" ? "所有更改已保存" : "保存失败 · Ctrl+S 重试"}
                    </span>
                    <span className="reading-time"><Clock3 size={11} />约 {estimateReadingMinutes(selectedNote.content)} 分钟</span>
                    <span className="status-format">{viewMode === "mindmap" ? "Markdown → Mind Map" : "GFM Markdown"}</span>
                    <span className="status-local"><i />本地安全存储</span>
                  </footer>
                </article>
              </div>
            </>
          ) : (
            <div className="center-state empty-workspace">
              <div className="empty-flower"><SunMedium size={40} strokeWidth={1.2} /></div>
              <h2>留白之处，皆是可能</h2>
              <p>新建一张笺，写下第一个想法。</p>
              <button type="button" className="primary-button" onClick={() => void createNewNote()}><Plus size={16} />新建笔记</button>
            </div>
          )}
        </section>
      </div>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={(next) => {
            setSettings(next);
            onSettingsChange?.(next);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {deleteConfirm && selectedNote && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDeleteConfirm(false)}>
          <section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-title">
            <div className="confirm-icon"><Trash2 size={22} /></div>
            <h2 id="delete-title">删除这张笺？</h2>
            <p>“{getDisplayTitle(selectedNote)}”将被永久删除，此操作无法撤销。</p>
            <div className="confirm-actions">
              <button type="button" className="secondary-button" onClick={() => setDeleteConfirm(false)} autoFocus>保留笔记</button>
              <button type="button" className="danger-button" onClick={() => void deleteNote()}>确认删除</button>
            </div>
          </section>
        </div>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
