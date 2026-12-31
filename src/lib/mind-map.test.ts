import { describe, expect, it } from "vitest";
import {
  countMindMapNodes,
  createMindMapSvg,
  layoutMindMap,
  parseMindMap,
  wrapMindMapLabel,
} from "./mind-map";

const theme = {
  background: "#ffffff",
  link: "#888888",
  nodeFill: "#ffffff",
  nodeBorder: "#dddddd",
  text: "#222222",
  muted: "#777777",
  rootFill: "#22523d",
  rootText: "#ffffff",
  accents: ["#5f9278", "#bf8a4b"],
};

describe("mind map", () => {
  it("builds heading and nested list branches from the current note", () => {
    const root = parseMindMap(
      "# 产品计划\n## 功能\n- 脑图\n  - 折叠\n  - 缩放\n- 导出\n## 视觉\n正文 **墨绿**",
      "产品计划",
    );
    expect(root.label).toBe("产品计划");
    expect(root.children.map((node) => node.label)).toEqual(["功能", "视觉"]);
    expect(root.children[0].children.map((node) => node.label)).toEqual(["脑图", "导出"]);
    expect(root.children[0].children[0].children.map((node) => node.label)).toEqual(["折叠", "缩放"]);
    expect(root.children[1].children[0].label).toBe("正文 墨绿");
    expect(countMindMapNodes(root)).toBe(8);
  });

  it("preserves task state and ignores Markdown examples inside fenced code", () => {
    const root = parseMindMap(
      "# 今日\n- [x] 学习 **React**\n- [ ] 写作\n```md\n# 假标题\n- 假节点\n```\n## 下一步\n[查看资料](https://example.com)",
    );
    expect(root.label).toBe("今日");
    expect(root.children.map((node) => node.label)).toEqual(["✓ 学习 React", "○ 写作", "下一步"]);
    expect(root.children[2].children[0].label).toBe("查看资料");
    expect(JSON.stringify(root)).not.toContain("假标题");
  });

  it("uses a meaningful fallback for an empty note", () => {
    const root = parseMindMap("```text\n只有代码\n```");
    expect(root.label).toBe("无标题笔记");
    expect(root.children).toEqual([]);
  });

  it("lays out branches on both sides and hides only collapsed descendants", () => {
    const root = parseMindMap("# Root\n- A\n- B\n  - B1", "Root");
    const expanded = layoutMindMap(root);
    expect(expanded.nodes).toHaveLength(4);
    expect(expanded.nodes.find((node) => node.label === "A")?.side).toBe(1);
    expect(expanded.nodes.find((node) => node.label === "B")?.side).toBe(-1);
    expect(expanded.bounds.width).toBeGreaterThan(0);

    const branchId = root.children[1].id;
    const collapsed = layoutMindMap(root, new Set([branchId]));
    expect(collapsed.nodes.map((node) => node.label)).toEqual(["Root", "A", "B"]);
    expect(collapsed.nodes.find((node) => node.id === branchId)).toMatchObject({
      collapsed: true,
      childCount: 1,
    });
  });

  it("escapes note text in standalone SVG exports", () => {
    const root = parseMindMap("", "研发 <计划> & \"草稿\"");
    const svg = createMindMapSvg(layoutMindMap(root), theme);
    expect(svg).toContain("<svg xmlns=");
    expect(svg).toContain("研发 &lt;");
    expect(svg).toContain("&amp;");
    expect(svg).toContain("&quot;");
    expect(svg).not.toContain("研发 <计划>");
  });

  it("wraps long node labels without creating unbounded SVG text", () => {
    const lines = wrapMindMapLabel("这是一段需要被换行并且最终省略的超长思维导图节点文本".repeat(3), 1);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith("…")).toBe(true);
  });

  it("wraps and sizes long Chinese nodes to contain their rendered text", () => {
    const root = parseMindMap("# 根\n- 在更多操作里选择笺色，纸面与磁贴同步换色", "根");
    const node = layoutMindMap(root).nodes.find((item) => item.depth === 1)!;
    expect(node.lines).toHaveLength(2);
    const widestChineseLine = Math.max(...node.lines.map((line) => Array.from(line).length));
    expect(node.width).toBeGreaterThanOrEqual(widestChineseLine * 13 + 40);
    expect(wrapMindMapLabel("按 Ctrl + Space，随时唤出快捷便签。", 1)).not.toContain("。");
  });
});
