import { Minus, Square, X } from "lucide-react";
import { notesApi } from "../lib/api";

interface WindowControlsProps {
  onClose?: () => void;
  maximize?: boolean;
}

export function WindowControls({ onClose, maximize = true }: WindowControlsProps) {
  return (
    <div className="window-controls" aria-label="窗口控制">
      <button type="button" className="window-control" onClick={() => notesApi.minimizeWindow()} aria-label="最小化">
        <Minus size={15} />
      </button>
      {maximize && (
        <button
          type="button"
          className="window-control"
          onClick={() => notesApi.toggleMaximizeWindow()}
          aria-label="最大化或还原"
        >
          <Square size={12} />
        </button>
      )}
      <button
        type="button"
        className="window-control window-control-close"
        onClick={onClose ?? (() => notesApi.closeWindow())}
        aria-label="关闭"
      >
        <X size={15} />
      </button>
    </div>
  );
}
