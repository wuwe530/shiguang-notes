import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BrainCircuit,
  ChevronsUpDown,
  Edit3,
  FileCode2,
  FileImage,
  LoaderCircle,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { notesApi } from "../lib/api";
import {
  countMindMapNodes,
  createMindMapSvg,
  layoutMindMap,
  parseMindMap,
} from "../lib/mind-map";
import type { MindMapExportTheme } from "../lib/mind-map";
import type { Note } from "../types";

interface MindMapProps {
  note: Pick<Note, "id" | "title" | "content">;
  onEdit: () => void;
  onToast: (message: string) => void;
}

interface ViewTransform {
  scale: number;
  x: number;
  y: number;
}

const MIN_SCALE = 0.15;
const MAX_SCALE = 2.5;

function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}

function readExportTheme(element: HTMLElement): MindMapExportTheme {
  const style = getComputedStyle(element);
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    background: read("--mindmap-bg", "#f8f5ee"),
    link: read("--mindmap-link", "#8ca696"),
    nodeFill: read("--mindmap-node", "#fffdf9"),
    nodeBorder: read("--mindmap-border", "#d9d8ce"),
    text: read("--ink", "#262b27"),
    muted: read("--ink-faint", "#90958e"),
    rootFill: read("--bamboo-deep", "#22523d"),
    rootText: read("--accent-on", "#ffffff"),
    accents: [
      read("--mindmap-branch-1", "#5f9278"),
      read("--mindmap-branch-2", "#bf8a4b"),
      read("--mindmap-branch-3", "#7a91b5"),
      read("--mindmap-branch-4", "#b97870"),
      read("--mindmap-branch-5", "#8b7baa"),
    ],
  };
}

async function svgToPngBase64(svg: string, width: number, height: number): Promise<string> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("无法渲染思维导图，请改用 SVG 导出"));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  const ratio = Math.max(0.25, Math.min(2, 6000 / width, 6000 / height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前环境无法创建 PNG 画布");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error("PNG 生成失败，请改用 SVG 导出"));
    }, "image/png");
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

export function MindMap({ note, onEdit, onToast }: MindMapProps) {
  const tree = useMemo(() => parseMindMap(note.content, note.title), [note.content, note.title]);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const layout = useMemo(() => layoutMindMap(tree, collapsed), [tree, collapsed]);
  const [transform, setTransform] = useState<ViewTransform>({ scale: 1, x: 0, y: 0 });
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [selectedId, setSelectedId] = useState("root");
  const [panning, setPanning] = useState(false);
  const [exporting, setExporting] = useState<"svg" | "png" | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ pointerId: number; clientX: number; clientY: number; x: number; y: number } | null>(null);
  const fitRef = useRef<() => void>(() => undefined);
  const positionedRef = useRef(false);
  const exportSequence = useRef(0);
  const activeExport = useRef<number | null>(null);
  const selectedNode = layout.nodes.find((node) => node.id === selectedId) ?? layout.nodes[0];
  const totalNodes = useMemo(() => countMindMapNodes(tree), [tree]);

  const fitToView = useCallback(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const bounds = panel.getBoundingClientRect();
    if (bounds.width < 20 || bounds.height < 20) return;
    const availableWidth = Math.max(120, bounds.width - 96);
    const availableHeight = Math.max(100, bounds.height - 116);
    const scale = clampScale(Math.min(
      availableWidth / Math.max(1, layout.bounds.width),
      availableHeight / Math.max(1, layout.bounds.height),
      1.25,
    ));
    setTransform({
      scale,
      x: -(layout.bounds.minX + layout.bounds.maxX) / 2 * scale,
      y: -(layout.bounds.minY + layout.bounds.maxY) / 2 * scale + 12,
    });
    positionedRef.current = true;
  }, [layout]);

  useEffect(() => {
    fitRef.current = fitToView;
  }, [fitToView]);

  useEffect(() => {
    exportSequence.current += 1;
    activeExport.current = null;
    positionedRef.current = false;
    dragRef.current = null;
    setCollapsed(new Set());
    setSelectedId("root");
    setExporting(null);
    setPanning(false);
    const frame = requestAnimationFrame(() => fitRef.current());
    return () => cancelAnimationFrame(frame);
  }, [note.id]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setCanvasSize({ width, height });
      fitRef.current();
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => {
    exportSequence.current += 1;
    activeExport.current = null;
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      const pointerX = event.clientX - rect.left - rect.width / 2;
      const pointerY = event.clientY - rect.top - rect.height / 2;
      setTransform((current) => {
        const nextScale = clampScale(current.scale * (event.deltaY > 0 ? 0.9 : 1.1));
        const ratio = nextScale / current.scale;
        return {
          scale: nextScale,
          x: pointerX - (pointerX - current.x) * ratio,
          y: pointerY - (pointerY - current.y) * ratio,
        };
      });
    };
    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
  }, []);

  const zoomBy = useCallback((factor: number) => {
    setTransform((current) => {
      const scale = clampScale(current.scale * factor);
      const ratio = scale / current.scale;
      return { scale, x: current.x * ratio, y: current.y * ratio };
    });
  }, []);

  function toggleNode(id: string): void {
    setSelectedId(id);
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllBranches(): void {
    setCollapsed((current) => current.size
      ? new Set()
      : new Set(tree.children.map((node) => node.id)));
  }

  async function exportDiagram(format: "svg" | "png"): Promise<void> {
    if (activeExport.current !== null || !panelRef.current) return;
    const sequence = ++exportSequence.current;
    activeExport.current = sequence;
    setExporting(format);
    try {
      const theme = readExportTheme(panelRef.current);
      const svg = createMindMapSvg(layout, theme);
      const width = Math.ceil(layout.bounds.width + 112);
      const height = Math.ceil(layout.bounds.height + 112);
      const content = format === "svg" ? svg : await svgToPngBase64(svg, width, height);
      const result = await notesApi.exportDiagram({
        title: tree.label,
        format,
        content,
      });
      if (sequence !== exportSequence.current) return;
      if (result) onToast(`已导出 ${format.toUpperCase()} 思维导图`);
    } catch (reason) {
      if (sequence === exportSequence.current) {
        onToast(reason instanceof Error ? reason.message : "思维导图导出失败，请重试");
      }
    } finally {
      if (sequence === exportSequence.current) {
        activeExport.current = null;
        setExporting(null);
      }
    }
  }

  if (!note.content.trim()) {
    return (
      <div className="mindmap-empty">
        <span className="mindmap-empty-icon"><BrainCircuit size={34} strokeWidth={1.35} /></span>
        <h3>让想法生长成分支</h3>
        <p>用 <code># 标题</code> 和 <code>- 列表</code> 梳理结构，<br />思维导图会在这里自动生成。</p>
        <button type="button" className="secondary-button" onClick={onEdit}><Edit3 size={15} />返回编辑</button>
      </div>
    );
  }

  return (
    <div className="mindmap-panel" ref={panelRef}>
      <div className="pane-label mindmap-label">
        <span className="pane-title">MIND MAP</span>
        <span className="mindmap-count">{layout.nodes.length} / {totalNodes} 个节点</span>
      </div>

      <div className="mindmap-toolbar" role="toolbar" aria-label="思维导图工具">
        <div className="mindmap-tool-group">
          <button type="button" onClick={() => zoomBy(1 / 1.2)} aria-label="缩小思维导图" title="缩小"><ZoomOut size={15} /></button>
          <span className="mindmap-zoom" aria-live="polite">{Math.round(transform.scale * 100)}%</span>
          <button type="button" onClick={() => zoomBy(1.2)} aria-label="放大思维导图" title="放大"><ZoomIn size={15} /></button>
          <button type="button" onClick={fitToView} aria-label="适应窗口" title="适应窗口 · 0"><Maximize2 size={15} /></button>
        </div>
        <div className="mindmap-tool-group">
          <button type="button" className="mindmap-expand-button" onClick={toggleAllBranches} disabled={!tree.children.length} title={collapsed.size ? "展开全部分支" : "折叠一级分支"}>
            <ChevronsUpDown size={15} /><span>{collapsed.size ? "全部展开" : "折叠分支"}</span>
          </button>
          <span className="mindmap-tool-separator" />
          <button type="button" className="mindmap-export-button" onClick={() => void exportDiagram("svg")} disabled={exporting !== null} title="导出可无限缩放的 SVG 矢量图">
            {exporting === "svg" ? <LoaderCircle size={15} className="spin" /> : <FileCode2 size={15} />}<span>SVG</span>
          </button>
          <button type="button" className="mindmap-export-button primary" onClick={() => void exportDiagram("png")} disabled={exporting !== null} title="导出高清 PNG 图片">
            {exporting === "png" ? <LoaderCircle size={15} className="spin" /> : <FileImage size={15} />}<span>PNG</span>
          </button>
        </div>
      </div>

      <svg
        ref={svgRef}
        className={`mindmap-canvas ${panning ? "is-panning" : ""}`}
        role="application"
        aria-label={`${tree.label} 的思维导图。拖动画布，滚轮缩放，按 0 适应窗口。`}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "0") {
            event.preventDefault();
            fitToView();
          } else if (event.key === "+" || event.key === "=") {
            event.preventDefault();
            zoomBy(1.2);
          } else if (event.key === "-") {
            event.preventDefault();
            zoomBy(1 / 1.2);
          }
        }}
        onPointerDown={(event) => {
          if (event.button !== 0 || (event.target as Element).closest(".mindmap-node")) return;
          event.currentTarget.focus();
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = {
            pointerId: event.pointerId,
            clientX: event.clientX,
            clientY: event.clientY,
            x: transform.x,
            y: transform.y,
          };
          setPanning(true);
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) return;
          setTransform((current) => ({
            ...current,
            x: drag.x + event.clientX - drag.clientX,
            y: drag.y + event.clientY - drag.clientY,
          }));
        }}
        onPointerUp={(event) => {
          if (dragRef.current?.pointerId !== event.pointerId) return;
          dragRef.current = null;
          setPanning(false);
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          setPanning(false);
        }}
      >
        <g transform={`translate(${canvasSize.width / 2} ${canvasSize.height / 2})`}>
          <g transform={`translate(${transform.x} ${transform.y}) scale(${transform.scale})`}>
            {layout.links.map((link) => (
              <path key={link.id} className={`mindmap-link depth-${Math.min(link.depth, 5)}`} d={link.path} />
            ))}
            {layout.nodes.map((node) => {
              const textStart = node.y - (node.lines.length - 1) * 9 + 4;
              return (
                <g
                  key={node.id}
                  className={`mindmap-node depth-${Math.min(node.depth, 5)} ${selectedNode?.id === node.id ? "selected" : ""}`}
                  transform={`translate(${node.x} ${node.y})`}
                  role="treeitem"
                  aria-label={node.label}
                  aria-expanded={node.childCount ? !node.collapsed : undefined}
                  tabIndex={0}
                  onClick={() => setSelectedId(node.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      if (node.childCount) toggleNode(node.id);
                      else setSelectedId(node.id);
                    } else if (event.key === "ArrowLeft" && node.childCount && !node.collapsed) {
                      event.preventDefault();
                      toggleNode(node.id);
                    } else if (event.key === "ArrowRight" && node.collapsed) {
                      event.preventDefault();
                      toggleNode(node.id);
                    }
                  }}
                >
                  <title>{node.label}</title>
                  <rect className="mindmap-node-rect" x={-node.width / 2} y={-node.height / 2} width={node.width} height={node.height} rx={node.depth === 0 ? 18 : 12} />
                  {node.depth > 0 && (
                    <rect className="mindmap-node-accent" x={node.side < 0 ? node.width / 2 - 4 : -node.width / 2} y={-node.height / 2 + 10} width={4} height={node.height - 20} rx={2} />
                  )}
                  <text className="mindmap-node-text" textAnchor="middle">
                    {node.lines.map((line, index) => (
                      <tspan key={`${node.id}-${index}`} x={0} y={textStart - node.y + index * 19}>{line}</tspan>
                    ))}
                  </text>
                  {node.childCount > 0 && (
                    <g
                      className="mindmap-collapse"
                      transform={`translate(${node.side * (node.width / 2 + 15)} 0)`}
                      role="button"
                      tabIndex={0}
                      aria-label={node.collapsed ? `展开 ${node.childCount} 个分支` : "折叠分支"}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleNode(node.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          event.stopPropagation();
                          toggleNode(node.id);
                        }
                      }}
                    >
                      <circle r={12} />
                      <text textAnchor="middle" y={3.5}>{node.collapsed ? `+${node.childCount}` : "−"}</text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </g>
      </svg>

      <div className="mindmap-footer">
        <span className="mindmap-selected" title={selectedNode?.label}>
          <i />{selectedNode?.label ?? tree.label}
        </span>
        <span className="mindmap-hint">滚轮缩放 · 拖动画布 · 节点 ± 折叠 · 0 复位</span>
      </div>
    </div>
  );
}
