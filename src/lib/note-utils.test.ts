import { describe, expect, it } from "vitest";
import {
  applyMarkdownFormat,
  buildPreview,
  countNoteChars,
  estimateReadingMinutes,
  filterNotes,
  formatNoteDate,
  getDisplayTitle,
  sortNotes,
} from "./note-utils";
import type { Note } from "../types";

function note(patch: Partial<Note> = {}): Note {
  return {
    id: "1",
    title: "",
    content: "",
    category: "随记",
    color: "paper",
    pinned: false,
    kind: "note",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...patch,
  };
}

describe("note utils", () => {
  it("uses the explicit title before deriving one from Markdown", () => {
    expect(getDisplayTitle(note({ title: "  拾光笺  ", content: "# 正文" }))).toBe("拾光笺");
    expect(getDisplayTitle(note({ content: "## 第一行标题\n其余内容" }))).toBe("第一行标题");
    expect(getDisplayTitle(note())).toBe("无标题笔记");
  });

  it("builds a compact plain-text preview", () => {
    const preview = buildPreview("# 标题\n**加粗** [链接](https://example.com)");
    expect(preview).toContain("标题");
    expect(preview).toContain("加粗 链接");
    expect(preview).not.toContain("https://example.com");
    expect(buildPreview(` ${"很".repeat(120)} `)).toHaveLength(80);
  });

  it("counts non-whitespace characters across Unicode text", () => {
    expect(countNoteChars(" 花 笺\nA B\t")).toBe(4);
  });

  it("filters title, content, and category without case sensitivity", () => {
    const notes = [
      note({ id: "a", title: "Agent 笔记" }),
      note({ id: "b", content: "数据结构", category: "课堂" }),
      note({ id: "c", category: "Work" }),
    ];
    expect(filterNotes(notes, "agent").map((item) => item.id)).toEqual(["a"]);
    expect(filterNotes(notes, "数据").map((item) => item.id)).toEqual(["b"]);
    expect(filterNotes(notes, "work").map((item) => item.id)).toEqual(["c"]);
    expect(filterNotes(notes, "  ")).toHaveLength(3);
  });

  it("sorts pinned notes first and then by newest update", () => {
    const notes = [
      note({ id: "old", updatedAt: "2026-01-01T00:00:00.000Z" }),
      note({ id: "pinned", pinned: true, updatedAt: "2025-01-01T00:00:00.000Z" }),
      note({ id: "new", updatedAt: "2026-02-01T00:00:00.000Z" }),
    ];
    expect(sortNotes(notes).map((item) => item.id)).toEqual(["pinned", "new", "old"]);
  });

  it("formats today, this year, and earlier dates distinctly", () => {
    const now = new Date("2026-12-31T12:00:00");
    const today = new Date("2026-12-31T08:05:00");
    expect(formatNoteDate(today.toISOString(), now)).toBe("08:05");
    expect(formatNoteDate("2026-11-02T12:00:00", now)).toBe("11-02");
    expect(formatNoteDate("2025-11-02T12:00:00", now)).toBe("2025-11-02");
    expect(formatNoteDate("not-a-date", now)).toBe("--");
  });

  it("formats Markdown selections and toggles line prefixes", () => {
    const bold = applyMarkdownFormat("拾起微光", 2, 4, "bold");
    expect(bold.content).toBe("拾起**微光**");
    expect(bold.selectionStart).toBe(4);
    expect(bold.selectionEnd).toBe(6);
    expect(applyMarkdownFormat(bold.content, 4, 6, "bold").content).toBe("拾起微光");

    const empty = applyMarkdownFormat("", 0, 0, "italic");
    expect(empty.content).toBe("*强调内容*");
    expect(empty.selectionStart).toBe(1);
    expect(empty.selectionEnd).toBe(5);

    const tasks = applyMarkdownFormat("第一件事\n第二件事", 0, 9, "task");
    expect(tasks.content).toBe("- [ ] 第一件事\n- [ ] 第二件事");
    expect(applyMarkdownFormat(tasks.content, 0, tasks.content.length, "task").content).toBe("第一件事\n第二件事");

    expect(applyMarkdownFormat("标题", 0, 2, "heading").content).toBe("## 标题");
    expect(applyMarkdownFormat("## 标题", 0, 5, "heading").content).toBe("标题");
  });

  it("inserts links and estimates at least one minute of reading", () => {
    const link = applyMarkdownFormat("拾光笺", 0, 3, "link");
    expect(link.content).toBe("[拾光笺](https://)");
    expect(link.content.slice(link.selectionStart, link.selectionEnd)).toBe("https://");
    expect(estimateReadingMinutes("")).toBe(1);
    expect(estimateReadingMinutes("光".repeat(401))).toBe(2);
  });
});
