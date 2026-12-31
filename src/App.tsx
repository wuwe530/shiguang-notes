import { useCallback, useEffect, useMemo, useState } from "react";
import { notesApi } from "./lib/api";
import { defaultSettings, normalizeSettings } from "./lib/settings";
import type { AppSettings } from "./types";
import { MainWindow } from "./components/MainWindow";
import { QuickNote } from "./components/QuickNote";
import { TileView } from "./components/TileView";
import "./App.css";

type AppView = "main" | "quick" | "tile";

function getView(search: string): { view: AppView; noteId?: string } {
  const params = new URLSearchParams(search);
  const raw = params.get("view");
  const view: AppView = raw === "quick" || raw === "tile" ? raw : "main";
  return { view, noteId: params.get("noteId") ?? undefined };
}

function resolveTheme(settings: AppSettings): "light" | "dark" {
  if (settings.theme === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return settings.theme;
}

export default function App() {
  const initial = useMemo(() => getView(window.location.search), []);
  const [view] = useState<AppView>(initial.view);
  const [noteId] = useState<string | undefined>(initial.noteId);
  const [visualSettings, setVisualSettings] = useState<AppSettings>(defaultSettings);

  const applyVisualSettings = useCallback((settings: AppSettings) => {
    const normalized = normalizeSettings(settings);
    document.documentElement.dataset.theme = resolveTheme(normalized);
    document.documentElement.dataset.themePreference = normalized.theme;
    document.documentElement.dataset.accent = normalized.accent;
    document.documentElement.dataset.texture = normalized.paperTexture ? "paper" : "plain";
    document.documentElement.style.setProperty("--editor-font-size", `${normalized.fontSize}px`);
  }, []);

  useEffect(() => {
    applyVisualSettings(visualSettings);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onThemeChange = () => applyVisualSettings(visualSettings);
    media.addEventListener("change", onThemeChange);
    return () => media.removeEventListener("change", onThemeChange);
  }, [applyVisualSettings, visualSettings]);

  useEffect(() => {
    let active = true;
    void notesApi
      .getSettings()
      .then((settings) => {
        if (active) setVisualSettings(normalizeSettings(settings));
      })
      .catch(() => undefined);
    const unsubscribe = notesApi.onSettingsChanged((settings) => {
      if (active) setVisualSettings(normalizeSettings(settings));
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleSettingsChange = useCallback(
    (settings: AppSettings) => {
      const normalized = normalizeSettings(settings);
      setVisualSettings(normalized);
      applyVisualSettings(normalized);
    },
    [applyVisualSettings],
  );

  if (view === "quick") {
    return <QuickNote noteId={noteId} />;
  }
  if (view === "tile") {
    return <TileView noteId={noteId} />;
  }
  return <MainWindow noteId={noteId} onSettingsChange={handleSettingsChange} />;
}
