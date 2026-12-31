import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { Check, Monitor, Moon, Palette, SlidersHorizontal, Sun, X } from "lucide-react";
import { notesApi } from "../lib/api";
import { accentOptions } from "../lib/settings";
import type { AppSettings, ThemeOption } from "../types";

interface SettingsModalProps {
  settings: AppSettings;
  onChange: (settings: AppSettings) => void;
  onClose: () => void;
}

const themeOptions: { value: ThemeOption; label: string; hint: string; icon: typeof Sun }[] = [
  { value: "light", label: "浅色", hint: "暖白纸感", icon: Sun },
  { value: "dark", label: "深色", hint: "夜读护眼", icon: Moon },
  { value: "system", label: "跟随系统", hint: "自动切换", icon: Monitor },
];

function SettingSwitch({ checked, label, onToggle }: { checked: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`switch ${checked ? "on" : ""}`}
      onClick={onToggle}
      role="switch"
      aria-checked={checked}
      aria-label={label}
    >
      <span />
    </button>
  );
}

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  const [savingCount, setSavingCount] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  async function update(patch: Partial<AppSettings>) {
    setSavingCount((count) => count + 1);
    setError("");
    try {
      const next = await notesApi.setSettings(patch);
      onChange(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "设置保存失败，请重试");
    } finally {
      setSavingCount((count) => Math.max(0, count - 1));
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" aria-busy={savingCount > 0}>
        <header className="modal-header">
          <div className="modal-title-wrap">
            <span className="modal-title-icon"><SlidersHorizontal size={19} /></span>
            <div>
              <h2 id="settings-title">偏好设置</h2>
              <p>调一方纸色，留一刻安静</p>
            </div>
          </div>
          <div className="modal-header-right">
            <span className={`settings-save-indicator ${savingCount > 0 ? "saving" : ""}`}>
              <i />{savingCount > 0 ? "正在保存" : "即时生效"}
            </span>
            <button type="button" className="icon-button" onClick={onClose} aria-label="关闭设置" autoFocus><X size={18} /></button>
          </div>
        </header>

        <div className="settings-content">
          <section className="settings-section">
            <div className="settings-section-heading">
              <h3><Palette size={14} />界面主题</h3>
              <span>浅色 · 深色 · 系统</span>
            </div>
            <div className="theme-options">
              {themeOptions.map(({ value, label, hint, icon: Icon }) => (
                <button
                  type="button"
                  key={value}
                  className={`theme-option ${settings.theme === value ? "active" : ""}`}
                  onClick={() => void update({ theme: value })}
                  aria-pressed={settings.theme === value}
                >
                  <span className={`theme-preview preview-${value}`}><i /><b /></span>
                  <span className="theme-option-label"><Icon size={14} /><strong>{label}</strong></span>
                  <small>{hint}</small>
                  {settings.theme === value && <span className="option-check"><Check size={12} /></span>}
                </button>
              ))}
            </div>
          </section>

          <section className="settings-section">
            <div className="settings-section-heading">
              <h3>笺风主题色</h3>
              <span>按钮 · 选中态 · 点缀色</span>
            </div>
            <div className="accent-options" role="group" aria-label="笺风主题色">
              {accentOptions.map((option) => {
                const active = settings.accent === option.value;
                return (
                  <button
                    type="button"
                    key={option.value}
                    className={`accent-option ${active ? "active" : ""}`}
                    style={{ "--option-color": option.color, "--option-mist": option.mist } as CSSProperties}
                    onClick={() => void update({ accent: option.value })}
                    aria-pressed={active}
                  >
                    <span className="accent-orb">{active && <Check size={14} strokeWidth={2.5} />}</span>
                    <span className="accent-copy"><strong>{option.label}</strong><small>{option.description}</small></span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="settings-section">
            <div className="settings-section-heading">
              <h3>阅读与书写</h3>
              <span>纸张肌理与字号</span>
            </div>
            <div className="setting-row">
              <div>
                <strong>正文字号</strong>
                <p>同时作用于 Markdown 编辑区和实时预览</p>
              </div>
              <div className="font-size-control">
                <input
                  type="range"
                  min={12}
                  max={22}
                  step={1}
                  value={settings.fontSize}
                  onChange={(event) => void update({ fontSize: Number(event.target.value) })}
                  aria-label="正文字号"
                />
                <span className="font-size-value">{settings.fontSize}<small>px</small></span>
              </div>
            </div>
            <div className="setting-row">
              <div>
                <strong>宣纸肌理</strong>
                <p>在纸面铺一层细腻纤维纹理；关闭后呈现纯净平涂纸面</p>
              </div>
              <SettingSwitch
                checked={settings.paperTexture}
                label="宣纸肌理"
                onToggle={() => void update({ paperTexture: !settings.paperTexture })}
              />
            </div>
            <div className="setting-row">
              <div>
                <strong>关闭时最小化到托盘</strong>
                <p>点击主窗口关闭按钮后驻留后台，随时用 Ctrl+Space 唤起快捷便签</p>
              </div>
              <SettingSwitch
                checked={settings.closeToTray}
                label="关闭时最小化到托盘"
                onToggle={() => void update({ closeToTray: !settings.closeToTray })}
              />
            </div>
            <div className="setting-row">
              <div>
                <strong>开机自动启动</strong>
                <p>登录 Windows 后自动启动拾光笺（打包版生效）</p>
              </div>
              <SettingSwitch
                checked={settings.autostart}
                label="开机自动启动"
                onToggle={() => void update({ autostart: !settings.autostart })}
              />
            </div>
          </section>

          <section className="settings-section shortcut-section">
            <div className="settings-section-heading">
              <h3>键盘快捷键</h3>
              <span>少抬手，思路不断</span>
            </div>
            <div className="shortcut-grid">
              <div className="shortcut-card">
                <div className="shortcut-row"><span>新建笔记</span><kbd>Ctrl N</kbd></div>
                <div className="shortcut-row"><span>聚焦搜索</span><kbd>Ctrl F</kbd></div>
                <div className="shortcut-row"><span>立即保存</span><kbd>Ctrl S</kbd></div>
                <div className="shortcut-row"><span>全局快捷便签</span><kbd>Ctrl Space</kbd></div>
              </div>
              <div className="shortcut-card">
                <div className="shortcut-row"><span>加粗 / 斜体</span><kbd>Ctrl B / I</kbd></div>
                <div className="shortcut-row"><span>专注 / 退出</span><kbd>F6 / Esc</kbd></div>
                <div className="shortcut-row"><span>收起 / 展开侧栏</span><kbd>Ctrl \</kbd></div>
                <div className="shortcut-row"><span>保存快捷便签</span><kbd>Ctrl Enter</kbd></div>
              </div>
            </div>
          </section>

          {error && <p className="form-error settings-error" role="alert">{error}</p>}
          <p className="settings-note">外观偏好保存在本地 JSON 中，并即时同步到已打开的主窗口与快捷便签。</p>
        </div>
      </section>
    </div>
  );
}
