import type { AccentTheme, AppSettings, ThemeOption } from "../types";

export const defaultSettings: AppSettings = {
  theme: "system",
  accent: "bamboo",
  fontSize: 15,
  paperTexture: true,
  closeToTray: false,
  autostart: false,
};

export interface AccentOption {
  value: AccentTheme;
  label: string;
  description: string;
  color: string;
  mist: string;
}

export const accentOptions: AccentOption[] = [
  {
    value: "bamboo",
    label: "竹青",
    description: "清雅竹影，自然松弛",
    color: "#2d6a4f",
    mist: "#e7f1eb",
  },
  {
    value: "indigo",
    label: "黛蓝",
    description: "远山黛色，沉静专注",
    color: "#365985",
    mist: "#e9eff8",
  },
  {
    value: "cinnabar",
    label: "胭脂",
    description: "朱砂暖韵，温润雅致",
    color: "#a34f45",
    mist: "#f8ebe8",
  },
];

const themes: ThemeOption[] = ["light", "dark", "system"];
const accents: AccentTheme[] = ["bamboo", "indigo", "cinnabar"];

export function normalizeSettings(input?: Partial<AppSettings> | null): AppSettings {
  const candidate = input ?? {};
  return {
    theme: themes.includes(candidate.theme as ThemeOption)
      ? (candidate.theme as ThemeOption)
      : defaultSettings.theme,
    accent: accents.includes(candidate.accent as AccentTheme)
      ? (candidate.accent as AccentTheme)
      : defaultSettings.accent,
    fontSize: Number.isFinite(candidate.fontSize)
      ? Math.min(22, Math.max(12, Math.round(Number(candidate.fontSize))))
      : defaultSettings.fontSize,
    paperTexture:
      typeof candidate.paperTexture === "boolean"
        ? candidate.paperTexture
        : defaultSettings.paperTexture,
    closeToTray:
      typeof candidate.closeToTray === "boolean"
        ? candidate.closeToTray
        : defaultSettings.closeToTray,
    autostart:
      typeof candidate.autostart === "boolean"
        ? candidate.autostart
        : defaultSettings.autostart,
  };
}
