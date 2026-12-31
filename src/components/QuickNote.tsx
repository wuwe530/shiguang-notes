import { useCallback, useEffect, useRef, useState } from "react";
import { Check, LoaderCircle, SunMedium } from "lucide-react";
import { notesApi } from "../lib/api";
import type { Note } from "../types";
import { WindowControls } from "./WindowControls";

interface QuickNoteProps {
  noteId?: string;
}

export function QuickNote({ noteId }: QuickNoteProps) {
  const [note, setNote] = useState<Note | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const loadingRef = useRef(false);

  const loadNote = useCallback(async (id?: string) => {
    if (!id || loadingRef.current) return;
    loadingRef.current = true;
    try {
      const notes = await notesApi.listNotes();
      const found = notes.find((item) => item.id === id);
      if (found) {
        setNote(found);
        setTitle(found.title);
        setContent(found.content);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "读取笔记失败");
    } finally {
      loadingRef.current = false;
    }
  }, []);

  useEffect(() => {
    void loadNote(noteId);
    return notesApi.onNavigateNote((id) => void loadNote(id));
  }, [loadNote, noteId]);

  const save = useCallback(async () => {
    if (saving) return;
    if (!title.trim() && !content.trim()) {
      notesApi.closeWindow();
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (note) {
        await notesApi.updateNote(note.id, { title, content, kind: "quick" });
      } else {
        await notesApi.createNote({ title, content, kind: "quick", category: "快捷便签", color: "amber" });
      }
      notesApi.closeWindow();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存失败，请重试");
      setSaving(false);
    }
  }, [content, note, saving, title]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") notesApi.closeWindow();
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [save]);

  return (
    <main className="quick-window">
      <header className="quick-titlebar">
        <div className="quick-brand">
          <SunMedium size={17} />
          <span>拾光 · 快捷便签</span>
        </div>
        <WindowControls maximize={false} />
      </header>
      <div className="quick-paper">
        <input
          className="quick-title-input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="给这刻灵感一个标题"
          aria-label="快捷便签标题"
        />
        <textarea
          className="quick-editor"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="此刻在想什么？支持 Markdown…"
          aria-label="快捷便签内容"
          autoFocus
        />
      </div>
      <footer className="quick-footer">
        <span className="quick-hint">Ctrl + Enter 保存</span>
        {error && <span className="form-error">{error}</span>}
        <button type="button" className="primary-button compact" onClick={() => void save()} disabled={saving}>
          {saving ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}
          {saving ? "保存中" : "保存便签"}
        </button>
      </footer>
    </main>
  );
}
