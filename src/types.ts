export type ViewMode = "edit" | "split" | "preview" | "mindmap";
export type ThemeOption = "light" | "dark" | "system";
export type AccentTheme = "bamboo" | "indigo" | "cinnabar";
export type NoteColor = "paper" | "sage" | "rose" | "sky" | "amber";
export type NoteKind = "note" | "quick";

export interface Note {
  id: string;
  title: string;
  content: string;
  category: string;
  color: NoteColor;
  pinned: boolean;
  kind: NoteKind;
  createdAt: string;
  updatedAt: string;
}

export interface NewNoteInput {
  title?: string;
  content?: string;
  category?: string;
  color?: NoteColor;
  kind?: NoteKind;
}

export type NotePatch = Partial<
  Pick<Note, "title" | "content" | "category" | "color" | "pinned" | "kind">
>;

export interface DiagramExportInput {
  title: string;
  format: "svg" | "png";
  content: string;
}

export interface AppSettings {
  theme: ThemeOption;
  accent: AccentTheme;
  fontSize: number;
  paperTexture: boolean;
  closeToTray: boolean;
  autostart: boolean;
}

export interface FloralApi {
  listNotes(): Promise<Note[]>;
  createNote(input?: NewNoteInput): Promise<Note>;
  updateNote(id: string, patch: NotePatch): Promise<Note>;
  deleteNote(id: string): Promise<void>;
  importNote(): Promise<Note | null>;
  exportNote(id: string): Promise<string | null>;
  exportDiagram(input: DiagramExportInput): Promise<string | null>;
  getSettings(): Promise<AppSettings>;
  setSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  onSettingsChanged(callback: (settings: AppSettings) => void): () => void;
  onNotesChanged(callback: (notes: Note[]) => void): () => void;
  onNavigateNote(callback: (noteId: string) => void): () => void;
  minimizeWindow(): void;
  toggleMaximizeWindow(): void;
  closeWindow(): void;
  openQuickNote(noteId?: string): void;
  openTile(noteId: string): void;
  openMain(noteId?: string): void;
  setAlwaysOnTop(flag: boolean): Promise<boolean>;
}

declare global {
  interface Window {
    floralApi?: FloralApi;
  }
}
