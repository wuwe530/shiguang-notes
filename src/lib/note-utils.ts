import type { Note } from "../types";

export function getDisplayTitle(note: Pick<Note, "title" | "content">): string {
  const title = note.title.trim();
  if (title) return title;
  const firstLine = note.content
    .split("\n")
    .map((line) => line.replace(/^[#>\-*+\s]+/, "").trim())
    .find(Boolean);
  return firstLine?.slice(0, 24) || "无标题笔记";
}

export function buildPreview(content: string): string {
  return content
    .replace(/```[\s\S]*?```/g, " 代码片段 ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " 图片 ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|\-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ")
    .slice(0, 80);
}

export function countNoteChars(content: string): number {
  let count = 0;
  for (const char of content) {
    if (!/\s/.test(char)) count += 1;
  }
  return count;
}

export function estimateReadingMinutes(content: string): number {
  return Math.max(1, Math.ceil(countNoteChars(content) / 400));
}

export type MarkdownFormat =
  | "bold"
  | "italic"
  | "strikethrough"
  | "code"
  | "link"
  | "heading"
  | "quote"
  | "list"
  | "task";

export interface MarkdownEditResult {
  content: string;
  selectionStart: number;
  selectionEnd: number;
}

const wrappers: Partial<Record<MarkdownFormat, { prefix: string; suffix: string; placeholder: string }>> = {
  bold: { prefix: "**", suffix: "**", placeholder: "重点内容" },
  italic: { prefix: "*", suffix: "*", placeholder: "强调内容" },
  strikethrough: { prefix: "~~", suffix: "~~", placeholder: "删除内容" },
  code: { prefix: "`", suffix: "`", placeholder: "代码" },
};

const linePrefixes: Partial<Record<MarkdownFormat, string>> = {
  heading: "## ",
  quote: "> ",
  list: "- ",
  task: "- [ ] ",
};

export function applyMarkdownFormat(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  format: MarkdownFormat,
): MarkdownEditResult {
  const selected = content.slice(selectionStart, selectionEnd);

  if (format === "link") {
    const text = selected || "链接文字";
    const insertion = `[${text}](https://)`;
    const urlStart = selectionStart + text.length + 3;
    return {
      content: `${content.slice(0, selectionStart)}${insertion}${content.slice(selectionEnd)}`,
      selectionStart: urlStart,
      selectionEnd: urlStart + 8,
    };
  }

  const wrapper = wrappers[format];
  if (wrapper) {
    const hasWrapper =
      content.slice(Math.max(0, selectionStart - wrapper.prefix.length), selectionStart) === wrapper.prefix &&
      content.slice(selectionEnd, selectionEnd + wrapper.suffix.length) === wrapper.suffix;
    if (hasWrapper) {
      const nextContent = `${content.slice(0, selectionStart - wrapper.prefix.length)}${selected}${content.slice(selectionEnd + wrapper.suffix.length)}`;
      return {
        content: nextContent,
        selectionStart: selectionStart - wrapper.prefix.length,
        selectionEnd: selectionEnd - wrapper.prefix.length,
      };
    }
    const text = selected || wrapper.placeholder;
    const insertion = `${wrapper.prefix}${text}${wrapper.suffix}`;
    return {
      content: `${content.slice(0, selectionStart)}${insertion}${content.slice(selectionEnd)}`,
      selectionStart: selectionStart + wrapper.prefix.length,
      selectionEnd: selectionStart + wrapper.prefix.length + text.length,
    };
  }

  const prefix = linePrefixes[format] ?? "";
  const blockStart = content.lastIndexOf("\n", Math.max(0, selectionStart - 1)) + 1;
  const nextLine = content.indexOf("\n", selectionEnd);
  const blockEnd = nextLine === -1 ? content.length : nextLine;
  const block = content.slice(blockStart, blockEnd);
  const lines = block.split("\n");
  const shouldRemove = lines.every((line) => line.startsWith(prefix));
  const nextBlock = lines
    .map((line) => {
      if (format === "heading") {
        const withoutHeading = line.replace(/^#{1,6}\s+/, "");
        return shouldRemove ? withoutHeading : `${prefix}${withoutHeading}`;
      }
      return shouldRemove ? line.slice(prefix.length) : `${prefix}${line}`;
    })
    .join("\n");
  return {
    content: `${content.slice(0, blockStart)}${nextBlock}${content.slice(blockEnd)}`,
    selectionStart: blockStart,
    selectionEnd: blockStart + nextBlock.length,
  };
}

export function filterNotes(notes: Note[], query: string): Note[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return notes;
  return notes.filter((note) =>
    [note.title, note.content, note.category, getDisplayTitle(note)]
      .join(" ")
      .toLocaleLowerCase()
      .includes(normalized),
  );
}

export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function formatNoteDate(value: string, now = new Date()): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  if (date.toDateString() === now.toDateString()) {
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
  if (date.getFullYear() === now.getFullYear()) {
    return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function formatFullDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(date);
}
