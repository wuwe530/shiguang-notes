import { useEffect, useState } from "react";
import { ArrowUpRight, SunMedium, X } from "lucide-react";
import { notesApi } from "../lib/api";
import { getDisplayTitle } from "../lib/note-utils";
import type { Note, NoteColor } from "../types";
import { MarkdownPreview } from "./MarkdownPreview";

interface TileViewProps {
  noteId?: string;
}

const tileColors: Record<NoteColor, string> = {
  paper: "#f4eddd",
  sage: "#d5e9d9",
  rose: "#f2dbd6",
  sky: "#d4e6f0",
  amber: "#f3dfb8",
};

export function TileView({ noteId }: TileViewProps) {
  const [note, setNote] = useState<Note | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      const notes = await notesApi.listNotes();
      if (!active) return;
      setNote(notes.find((item) => item.id === noteId) ?? null);
      setLoading(false);
    }
    void load();
    const unsubscribe = notesApi.onNotesChanged((notes) => {
      setNote(notes.find((item) => item.id === noteId) ?? null);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [noteId]);

  return (
    <main
      className={`tile-window tile-${note?.color ?? "paper"}`}
      style={{ backgroundColor: tileColors[note?.color ?? "paper"] }}
      onDoubleClick={() => note && notesApi.openMain(note.id)}
    >
      <span className="tile-corner tile-corner-tl" />
      <span className="tile-corner tile-corner-tr" />
      <span className="tile-corner tile-corner-bl" />
      <span className="tile-corner tile-corner-br" />
      <header className="tile-toolbar">
        <div className="tile-brand">
          <SunMedium size={14} />
          <span>拾光笺磁贴</span>
        </div>
        <div className="tile-actions">
          {note && (
            <button type="button" onClick={() => notesApi.openMain(note.id)} aria-label="在主窗口中编辑">
              <ArrowUpRight size={15} />
            </button>
          )}
          <button type="button" onClick={() => notesApi.closeWindow()} aria-label="关闭磁贴">
            <X size={15} />
          </button>
        </div>
      </header>
      <div className="tile-content">
        {loading ? (
          <p className="tile-empty">正在展开拾光笺…</p>
        ) : note ? (
          <>
            <h1>{getDisplayTitle(note)}</h1>
            <MarkdownPreview content={note.content} fontSize={14} />
          </>
        ) : (
          <div className="tile-missing">
            <p>这张便签已被移除</p>
            <button type="button" onClick={() => notesApi.openMain()}>返回拾光笺</button>
          </div>
        )}
      </div>
      <footer className="tile-footer">双击在主窗口中编辑</footer>
    </main>
  );
}
