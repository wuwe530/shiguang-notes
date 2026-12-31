import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface MarkdownPreviewProps {
  content: string;
  fontSize?: number;
}

export function MarkdownPreview({ content, fontSize }: MarkdownPreviewProps) {
  const resolvedFontSize = fontSize ? `${fontSize}px` : "var(--editor-font-size, 15px)";
  return (
    <div className="markdown-body markdown-selectable" style={{ fontSize: resolvedFontSize }}>
      {content.trim() ? (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            a: ({ href, children }) => (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            ),
          }}
        >
          {content}
        </ReactMarkdown>
      ) : (
        <p className="preview-empty">暂无内容，开始书写吧。</p>
      )}
    </div>
  );
}
