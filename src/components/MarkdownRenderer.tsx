import React, { useEffect, useId, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ExternalLink, CheckSquare, Square, FileCode } from 'lucide-react';
import { FILE_LINK_PROPS, parseFileRef, remarkFileLinks, splitFileLinks, type FileRef } from '../lib/fileLinks';
import { openFileRef } from '../lib/ideLinks';
import { isAirGapMode } from '../lib/airGap';
import { FileLinkText, FileRefLink } from './FileLink';

const REMARK_PLUGINS = [remarkGfm, remarkFileLinks];

interface MermaidApi {
  initialize: (config: Record<string, unknown>) => void;
  render: (id: string, text: string) => Promise<{ svg: string }>;
}

const MERMAID_CDN_URL = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';

let mermaidLoader: Promise<MermaidApi> | null = null;

function loadMermaid(): Promise<MermaidApi> {
  if (isAirGapMode()) {
    return Promise.reject(new Error('Air-Gap Mode: external Mermaid CDN disabled'));
  }
  if (!mermaidLoader) {
    mermaidLoader = (
      import(/* @vite-ignore */ MERMAID_CDN_URL) as Promise<{ default: MermaidApi }>
    )
      .then((mod) => {
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          theme: 'dark',
          securityLevel: 'strict',
        });
        return mermaid;
      })
      .catch((err) => {
        // Allow retry on a subsequent render if the user was temporarily offline.
        mermaidLoader = null;
        throw err;
      });
  }
  return mermaidLoader;
}

const MermaidBlock: React.FC<{ code: string }> = ({ code }) => {
  const reactId = useId().replace(/:/g, '');
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    void (async () => {
      try {
        const mermaid = await loadMermaid();
        const renderId = `ergo-mmd-${reactId}-${Date.now().toString(36)}`;
        const result = await mermaid.render(renderId, code);
        if (!cancelled) setSvg(result.svg);
      } catch {
        if (!cancelled) {
          setSvg(null);
          setFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, reactId]);

  if (failed || !svg) {
    return (
      <div className="md-code-block-wrapper">
        <div className="md-code-block-header">
          <span className="md-code-lang">mermaid</span>
        </div>
        <pre className="md-pre">
          <code className="md-code-block">{code}</code>
        </pre>
      </div>
    );
  }

  return (
    <div className="md-code-block-wrapper">
      <div className="md-code-block-header">
        <span className="md-code-lang">mermaid</span>
      </div>
      <div
        className="eg-mermaid-diagram"
        style={{ padding: 12, overflowX: 'auto', display: 'flex', justifyContent: 'center' }}
        // Rendered by mermaid with securityLevel: 'strict'
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
};

/** The file reference remarkFileLinks put on a linked path. */
function linkedFileRef(node: unknown): FileRef | null {
  const props = (node as { properties?: Record<string, unknown> } | undefined)?.properties;
  const filePath = props?.[FILE_LINK_PROPS.path];
  if (typeof filePath !== 'string' || !filePath) return null;
  const line = Number(props?.[FILE_LINK_PROPS.line]) || undefined;
  const column = Number(props?.[FILE_LINK_PROPS.column]) || undefined;
  return { path: filePath, ...(line ? { line } : {}), ...(line && column ? { column } : {}) };
}

interface MarkdownRendererProps {
  content: string;
  className?: string;
  style?: React.CSSProperties;
  inline?: boolean;
  onOpenFile?: (path: string) => void;
}

/**
 * Rich Markdown Renderer powered by react-markdown and remark-gfm.
 * Translates raw Markdown syntax into stylized UI elements throughout Ergo.
 */
export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  className = '',
  style,
  inline = false,
  onOpenFile
}) => {
  if (!content) return null;
  const openRef = (ref: FileRef) => (onOpenFile ? onOpenFile(ref.path) : void openFileRef(ref));

  return (
    <div
      className={`markdown-styled-content ${inline ? 'inline-mode' : 'eg-md'} ${className}`}
      style={style}
    >
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        components={{
          // Headings
          h1: ({ children }) => <h1 className="md-h1">{children}</h1>,
          h2: ({ children }) => <h2 className="md-h2">{children}</h2>,
          h3: ({ children }) => <h3 className="md-h3">{children}</h3>,
          h4: ({ children }) => <h4 className="md-h4">{children}</h4>,

          // Text formatting
          strong: ({ children }) => <strong className="md-strong">{children}</strong>,
          em: ({ children }) => <em className="md-em">{children}</em>,
          del: ({ children }) => <del className="md-del">{children}</del>,

          // Links
          a: ({ node, href, children }) => {
            // A path found in the text (remarkFileLinks): opens in the editor at its line.
            const found = linkedFileRef(node);
            if (found) {
              return (
                <FileRefLink fileRef={found} onOpen={openRef}>
                  {children}
                </FileRefLink>
              );
            }
            const isExternalWeb = href && (href.startsWith('http://') || href.startsWith('https://'));
            const isLocalFile = href && !isExternalWeb && (
              href.startsWith('file://') ||
              href.startsWith('projects/') ||
              href.startsWith('.ergo/') ||
              href.startsWith('~/') ||
              href.startsWith('./') ||
              /\.(ts|tsx|js|jsx|json|py|rs|go|c|cpp|h|css|html|md|toml|yaml|yml|sh|sql)$/i.test(href) ||
              // `[x](src/a.ts#L42)`, `[x](src/a.ts:42:7)`
              Boolean(parseFileRef(href, { inCode: true }))
            );

            const handleClick = (e: React.MouseEvent) => {
              e.stopPropagation();
              if (isLocalFile && !isExternalWeb) {
                e.preventDefault();
                openRef(parseFileRef(href, { inCode: true }) ?? { path: href });
              }
            };

            return (
              <a
                href={href}
                target={isExternalWeb ? '_blank' : undefined}
                rel={isExternalWeb ? 'noopener noreferrer' : undefined}
                className={`md-link ${isLocalFile ? 'md-file-link' : ''}`}
                onClick={handleClick}
                title={isLocalFile ? `Open ${href} in your editor` : undefined}
              >
                {isLocalFile && <FileCode size={12} className="md-file-icon" />}
                <span>{children}</span>
                {isExternalWeb ? (
                  <ExternalLink size={11} style={{ opacity: 0.7 }} />
                ) : isLocalFile ? (
                  <span className="md-ide-tag">IDE</span>
                ) : null}
              </a>
            );
          },

          // Code blocks & inline code
          code: ({ className: codeClassName, children, node: _node, ...props }) => {
            const isCodeBlock = codeClassName && codeClassName.includes('language-');
            const codeString = String(children).replace(/\n$/, '');

            if (isCodeBlock) {
              const lang = codeClassName ? codeClassName.replace('language-', '').trim().toLowerCase() : '';
              if (lang === 'mermaid') {
                return <MermaidBlock code={codeString} />;
              }
              return (
                <div className="md-code-block-wrapper">
                  <div className="md-code-block-header">
                    <span className="md-code-lang">{lang || 'code'}</span>
                  </div>
                  <pre className="md-pre">
                    <code className="md-code-block">{codeString}</code>
                  </pre>
                </div>
              );
            }

            // Paths in code spans open in the editor too: a span that is one path becomes the link itself.
            const parts = typeof children === 'string' ? splitFileLinks(codeString, { inCode: true }) : [];
            if (parts.length === 1 && parts[0].kind === 'file') {
              return (
                <FileRefLink fileRef={parts[0].ref} asCode onOpen={openRef}>
                  {codeString}
                </FileRefLink>
              );
            }
            if (parts.length > 1) {
              return (
                <code className="md-inline-code" {...props}>
                  <FileLinkText text={codeString} inCode onOpen={openRef} />
                </code>
              );
            }
            return <code className="md-inline-code" {...props}>{children}</code>;
          },

          // Blockquotes
          blockquote: ({ children }) => (
            <blockquote className="md-blockquote">
              <div className="md-blockquote-bar" />
              <div className="md-blockquote-content">{children}</div>
            </blockquote>
          ),

          // Lists
          ul: ({ children }) => <ul className="md-ul">{children}</ul>,
          ol: ({ children }) => <ol className="md-ol">{children}</ol>,
          li: ({ children }) => <li className="md-li">{children}</li>,

          // Tables
          table: ({ children }) => (
            <div className="md-table-wrapper">
              <table className="md-table">{children}</table>
            </div>
          ),
          thead: ({ children }) => <thead className="md-thead">{children}</thead>,
          tbody: ({ children }) => <tbody className="md-tbody">{children}</tbody>,
          tr: ({ children }) => <tr className="md-tr">{children}</tr>,
          th: ({ children }) => <th className="md-th">{children}</th>,
          td: ({ children }) => <td className="md-td">{children}</td>,

          // Divider
          hr: () => <hr className="md-hr" />,

          // Checkboxes
          input: ({ type, checked }) => {
            if (type === 'checkbox') {
              return (
                <span className="md-checkbox-icon">
                  {checked ? (
                    <CheckSquare size={14} strokeWidth={1.75} color="var(--accent-text)" />
                  ) : (
                    <Square size={14} strokeWidth={1.75} color="var(--line-control)" />
                  )}
                </span>
              );
            }
            return <input type={type} checked={checked} readOnly />;
          },

          // Images / Screenshots
          img: ({ src, alt, ...props }) => (
            <img
              src={src}
              alt={alt || 'Task image'}
              className="task-attached-image"
              loading="lazy"
              {...props}
            />
          )
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
