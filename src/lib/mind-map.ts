export interface MindMapNode {
  id: string;
  label: string;
  children: MindMapNode[];
}

export interface MindMapLayoutNode {
  id: string;
  label: string;
  lines: string[];
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  side: -1 | 1;
  parentId: string | null;
  childCount: number;
  collapsed: boolean;
}

export interface MindMapLink {
  id: string;
  sourceId: string;
  targetId: string;
  path: string;
  depth: number;
}

export interface MindMapBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface MindMapLayout {
  nodes: MindMapLayoutNode[];
  links: MindMapLink[];
  bounds: MindMapBounds;
}

export interface MindMapExportTheme {
  background: string;
  link: string;
  nodeFill: string;
  nodeBorder: string;
  text: string;
  muted: string;
  rootFill: string;
  rootText: string;
  accents: string[];
}

const VERTICAL_GAP = 15;
const HORIZONTAL_GAP = 76;

function cleanInlineMarkdown(value: string): string {
  const cleaned = value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(~~)(.*?)~~/g, "$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(^|\s)[*_]([^*_]+)[*_](?=\s|$)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(cleaned).length > 120
    ? `${Array.from(cleaned).slice(0, 119).join("")}…`
    : cleaned;
}

function cleanParagraph(value: string): string {
  const trimmed = value.trim().replace(/^>\s?/, "");
  if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
    return cleanInlineMarkdown(
      trimmed
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join(" · "),
    );
  }
  return cleanInlineMarkdown(trimmed);
}

function isTableSeparator(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.includes("-") && /^\|?[\s:|-]+\|?$/.test(trimmed);
}

function isHorizontalRule(value: string): boolean {
  return /^\s{0,3}((-\s*){3,}|(\*\s*){3,}|(_\s*){3,})$/.test(value);
}

function deriveRootLabel(lines: string[]): string {
  let inFence = false;
  let fenceChar = "";
  for (const line of lines) {
    const fence = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceChar = fence[1][0];
      } else if (fence[1][0] === fenceChar) {
        inFence = false;
      }
      continue;
    }
    if (inFence || !line.trim() || isHorizontalRule(line) || isTableSeparator(line)) continue;
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const label = cleanInlineMarkdown(heading[1]);
      if (label) return label;
    }
    const list = line.match(/^\s*(?:[-+*]|\d{1,3}[.)])\s+(?:\[([ xX])\]\s+)?(.+?)\s*$/);
    if (list) {
      const label = cleanInlineMarkdown(list[2]);
      if (label) return label;
    }
    const paragraph = cleanParagraph(line);
    if (paragraph) return paragraph;
  }
  return "无标题笔记";
}

export function parseMindMap(content: string, title = ""): MindMapNode {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const root: MindMapNode = {
    id: "root",
    label: cleanInlineMarkdown(title) || deriveRootLabel(lines),
    children: [],
  };
  const headings: MindMapNode[] = [root];
  const listStack: { indent: number; node: MindMapNode }[] = [];
  let currentHeading = root;
  let paragraph: string[] = [];
  let inFence = false;
  let fenceChar = "";
  let sequence = 0;
  let hasStructure = false;

  function addNode(parent: MindMapNode, label: string): MindMapNode {
    const node: MindMapNode = { id: `node-${++sequence}`, label, children: [] };
    parent.children.push(node);
    return node;
  }

  function flushParagraph(): void {
    if (!paragraph.length) return;
    const label = cleanParagraph(paragraph.join(" "));
    if (label) {
      addNode(currentHeading, label);
      hasStructure = true;
    }
    paragraph = [];
    listStack.length = 0;
  }

  for (const line of lines) {
    const fence = line.match(/^\s*(`{3,}|~{3,})/);
    if (inFence) {
      if (fence && fence[1][0] === fenceChar) inFence = false;
      continue;
    }
    if (fence) {
      flushParagraph();
      inFence = true;
      fenceChar = fence[1][0];
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      continue;
    }

    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      flushParagraph();
      const level = heading[1].length;
      const label = cleanInlineMarkdown(heading[2]);
      if (!label) continue;
      if (!hasStructure && label === root.label) {
        headings[level] = root;
        headings.length = level + 1;
        currentHeading = root;
        hasStructure = true;
        listStack.length = 0;
        continue;
      }
      let parent = root;
      for (let depth = level - 1; depth >= 1; depth -= 1) {
        if (headings[depth]) {
          parent = headings[depth];
          break;
        }
      }
      const node = addNode(parent, label);
      headings[level] = node;
      headings.length = level + 1;
      currentHeading = node;
      hasStructure = true;
      listStack.length = 0;
      continue;
    }

    const list = line.match(/^(\s*)(?:[-+*]|\d{1,3}[.)])\s+(?:\[([ xX])\]\s+)?(.+?)\s*$/);
    if (list) {
      flushParagraph();
      const indent = list[1].replace(/\t/g, "  ").length;
      const task = list[2];
      const label = cleanInlineMarkdown(list[3]);
      if (!label) continue;
      while (listStack.length && listStack[listStack.length - 1].indent >= indent) {
        listStack.pop();
      }
      const parent = listStack[listStack.length - 1]?.node ?? currentHeading;
      const prefix = task ? (task.toLowerCase() === "x" ? "✓ " : "○ ") : "";
      const node = addNode(parent, `${prefix}${label}`);
      listStack.push({ indent, node });
      hasStructure = true;
      continue;
    }

    if (isHorizontalRule(line) || isTableSeparator(line) || /^\s*<!--.*-->\s*$/.test(line)) {
      flushParagraph();
      continue;
    }
    paragraph.push(line);
  }
  flushParagraph();
  return root;
}

function visualUnits(value: string): number {
  let units = 0;
  for (const char of value) units += /[^\x00-\xff]/.test(char) ? 1 : 0.56;
  return units;
}

export function wrapMindMapLabel(label: string, depth: number): string[] {
  const characters = Array.from(label);
  const maxUnits = depth === 0 ? 16 : 18;
  const lines: string[] = [];
  let current = "";
  let units = 0;
  let index = 0;
  for (; index < characters.length; index += 1) {
    const char = characters[index];
    const charUnits = visualUnits(char);
    if (current && units + charUnits > maxUnits) {
      if (index === characters.length - 1 && lines.length === 0 && /^[，。！？；：、）】》]$/.test(char)) {
        current += char;
        continue;
      }
      lines.push(current);
      current = "";
      units = 0;
      if (lines.length === 2) break;
    }
    current += char;
    units += charUnits;
  }
  if (lines.length < 2 && current) lines.push(current);
  if (index < characters.length - 1 && lines.length) {
    const last = Array.from(lines[lines.length - 1]);
    lines[lines.length - 1] = `${last.slice(0, Math.max(1, last.length - 1)).join("")}…`;
  }
  return lines.length ? lines : ["未命名"];
}

interface MeasuredNode {
  source: MindMapNode;
  width: number;
  height: number;
  lines: string[];
  children: MeasuredNode[];
  subtreeHeight: number;
}

function measureNode(node: MindMapNode, depth: number, collapsed: ReadonlySet<string>): MeasuredNode {
  const lines = wrapMindMapLabel(node.label, depth);
  const widest = Math.max(...lines.map(visualUnits));
  const width = depth === 0
    ? Math.min(340, Math.max(150, widest * 16 + 56))
    : Math.min(320, Math.max(112, widest * 13 + 46));
  const height = depth === 0 ? 62 : lines.length > 1 ? 56 : 42;
  const children = collapsed.has(node.id)
    ? []
    : node.children.map((child) => measureNode(child, depth + 1, collapsed));
  const childrenHeight = children.length
    ? children.reduce((total, child) => total + child.subtreeHeight, 0) + VERTICAL_GAP * (children.length - 1)
    : 0;
  return {
    source: node,
    width,
    height,
    lines,
    children,
    subtreeHeight: Math.max(height, childrenHeight),
  };
}

export function layoutMindMap(root: MindMapNode, collapsed: ReadonlySet<string> = new Set()): MindMapLayout {
  const measured = measureNode(root, 0, collapsed);
  const nodes: MindMapLayoutNode[] = [];

  function placeBranch(
    item: MeasuredNode,
    depth: number,
    x: number,
    y: number,
    side: -1 | 1,
    parentId: string,
  ): void {
    nodes.push({
      id: item.source.id,
      label: item.source.label,
      lines: item.lines,
      depth,
      x,
      y,
      width: item.width,
      height: item.height,
      side,
      parentId,
      childCount: item.source.children.length,
      collapsed: collapsed.has(item.source.id),
    });
    if (!item.children.length) return;
    let cursor = y - (item.children.reduce((sum, child) => sum + child.subtreeHeight, 0) + VERTICAL_GAP * (item.children.length - 1)) / 2;
    for (const child of item.children) {
      const childY = cursor + child.subtreeHeight / 2;
      const childX = x + side * (item.width / 2 + HORIZONTAL_GAP + child.width / 2);
      placeBranch(child, depth + 1, childX, childY, side, item.source.id);
      cursor += child.subtreeHeight + VERTICAL_GAP;
    }
  }

  nodes.push({
    id: root.id,
    label: root.label,
    lines: measured.lines,
    depth: 0,
    x: 0,
    y: 0,
    width: measured.width,
    height: measured.height,
    side: 1,
    parentId: null,
    childCount: root.children.length,
    collapsed: collapsed.has(root.id),
  });

  for (const side of [1, -1] as const) {
    const branches = measured.children.filter((_, index) => (index % 2 === 0 ? 1 : -1) === side);
    if (!branches.length) continue;
    const totalHeight = branches.reduce((sum, child) => sum + child.subtreeHeight, 0) + VERTICAL_GAP * (branches.length - 1);
    let cursor = -totalHeight / 2;
    for (const child of branches) {
      const childY = cursor + child.subtreeHeight / 2;
      const childX = side * (measured.width / 2 + HORIZONTAL_GAP + child.width / 2);
      placeBranch(child, 1, childX, childY, side, root.id);
      cursor += child.subtreeHeight + VERTICAL_GAP;
    }
  }

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const links: MindMapLink[] = [];
  for (const node of nodes) {
    if (!node.parentId) continue;
    const parent = byId.get(node.parentId);
    if (!parent) continue;
    const startX = parent.x + node.side * parent.width / 2;
    const endX = node.x - node.side * node.width / 2;
    const bend = Math.max(38, Math.abs(endX - startX) * 0.48);
    const control1 = startX + node.side * bend;
    const control2 = endX - node.side * bend;
    links.push({
      id: `${parent.id}-${node.id}`,
      sourceId: parent.id,
      targetId: node.id,
      path: `M ${startX} ${parent.y} C ${control1} ${parent.y}, ${control2} ${node.y}, ${endX} ${node.y}`,
      depth: node.depth,
    });
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    minX = Math.min(minX, node.x - node.width / 2);
    maxX = Math.max(maxX, node.x + node.width / 2);
    minY = Math.min(minY, node.y - node.height / 2);
    maxY = Math.max(maxY, node.y + node.height / 2);
  }
  return {
    nodes,
    links,
    bounds: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
  };
}

export function countMindMapNodes(root: MindMapNode): number {
  return 1 + root.children.reduce((total, child) => total + countMindMapNodes(child), 0);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function createMindMapSvg(layout: MindMapLayout, theme: MindMapExportTheme): string {
  const padding = 56;
  const x = layout.bounds.minX - padding;
  const y = layout.bounds.minY - padding;
  const width = Math.ceil(layout.bounds.width + padding * 2);
  const height = Math.ceil(layout.bounds.height + padding * 2);
  const accents = theme.accents.length ? theme.accents : [theme.link];
  const links = layout.links.map((link) => {
    const color = accents[(link.depth - 1) % accents.length];
    return `<path d="${link.path}" fill="none" stroke="${escapeXml(color || theme.link)}" stroke-opacity="0.58" stroke-width="${link.depth === 1 ? 2.4 : 1.6}" stroke-linecap="round"/>`;
  }).join("");
  const nodes = layout.nodes.map((node) => {
    const left = node.x - node.width / 2;
    const top = node.y - node.height / 2;
    const rootNode = node.depth === 0;
    const fill = rootNode ? theme.rootFill : theme.nodeFill;
    const textColor = rootNode ? theme.rootText : theme.text;
    const accent = accents[Math.max(0, node.depth - 1) % accents.length];
    const startY = node.y - (node.lines.length - 1) * 9 + 4;
    const lines = node.lines.map((line, index) =>
      `<tspan x="${node.x}" y="${startY + index * 19}">${escapeXml(line)}</tspan>`,
    ).join("");
    const stripe = rootNode ? "" : `<rect x="${node.side < 0 ? left + node.width - 4 : left}" y="${top + 10}" width="4" height="${node.height - 20}" rx="2" fill="${escapeXml(accent)}" opacity="0.82"/>`;
    const badge = node.collapsed && node.childCount
      ? `<g transform="translate(${node.x + node.side * (node.width / 2 + 15)} ${node.y})"><circle r="12" fill="${escapeXml(theme.nodeFill)}" stroke="${escapeXml(theme.nodeBorder)}"/><text text-anchor="middle" y="4" fill="${escapeXml(theme.muted)}" font-size="10">+${node.childCount}</text></g>`
      : "";
    return `<g><rect x="${left}" y="${top}" width="${node.width}" height="${node.height}" rx="${rootNode ? 18 : 12}" fill="${escapeXml(fill)}" stroke="${escapeXml(rootNode ? theme.rootFill : theme.nodeBorder)}" stroke-width="1.2"/>${stripe}<text text-anchor="middle" fill="${escapeXml(textColor)}" font-size="${rootNode ? 16 : 13}" font-weight="${rootNode || node.depth === 1 ? 600 : 400}">${lines}</text>${badge}</g>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}" role="img" aria-label="思维导图"><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${escapeXml(theme.background)}"/><g font-family="Microsoft YaHei UI, Segoe UI, sans-serif">${links}${nodes}</g></svg>`;
}
