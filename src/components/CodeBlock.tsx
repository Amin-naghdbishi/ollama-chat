import React, { useState, useMemo } from "react";
import hljs from "highlight.js";
import { Copy, Check, Hash, WrapText } from "lucide-react";
import { copyTextReliable } from "../lib/clipboard";

interface CodeBlockProps {
  language: string;
  value: string;
}

const LANGUAGE_CONFIG: Record<string, { hljsName: string; displayName: string }> = {
  py: { hljsName: "python", displayName: "Python" },
  python: { hljsName: "python", displayName: "Python" },
  js: { hljsName: "javascript", displayName: "JavaScript" },
  javascript: { hljsName: "javascript", displayName: "JavaScript" },
  mjs: { hljsName: "javascript", displayName: "JavaScript" },
  cjs: { hljsName: "javascript", displayName: "JavaScript" },
  ts: { hljsName: "typescript", displayName: "TypeScript" },
  typescript: { hljsName: "typescript", displayName: "TypeScript" },
  jsx: { hljsName: "javascript", displayName: "JSX" },
  tsx: { hljsName: "typescript", displayName: "TSX" },
  html: { hljsName: "xml", displayName: "HTML" },
  xml: { hljsName: "xml", displayName: "XML" },
  svg: { hljsName: "xml", displayName: "SVG" },
  css: { hljsName: "css", displayName: "CSS" },
  scss: { hljsName: "scss", displayName: "SCSS" },
  json: { hljsName: "json", displayName: "JSON" },
  bash: { hljsName: "bash", displayName: "Bash" },
  sh: { hljsName: "bash", displayName: "Shell" },
  shell: { hljsName: "bash", displayName: "Shell" },
  zsh: { hljsName: "bash", displayName: "Zsh" },
  c: { hljsName: "c", displayName: "C" },
  cpp: { hljsName: "cpp", displayName: "C++" },
  cs: { hljsName: "csharp", displayName: "C#" },
  csharp: { hljsName: "csharp", displayName: "C#" },
  java: { hljsName: "java", displayName: "Java" },
  kt: { hljsName: "kotlin", displayName: "Kotlin" },
  kotlin: { hljsName: "kotlin", displayName: "Kotlin" },
  rust: { hljsName: "rust", displayName: "Rust" },
  rs: { hljsName: "rust", displayName: "Rust" },
  go: { hljsName: "go", displayName: "Go" },
  sql: { hljsName: "sql", displayName: "SQL" },
  markdown: { hljsName: "markdown", displayName: "Markdown" },
  md: { hljsName: "markdown", displayName: "Markdown" },
  yaml: { hljsName: "yaml", displayName: "YAML" },
  yml: { hljsName: "yaml", displayName: "YAML" },
  toml: { hljsName: "ini", displayName: "TOML" },
  dockerfile: { hljsName: "dockerfile", displayName: "Dockerfile" },
  docker: { hljsName: "dockerfile", displayName: "Dockerfile" },
  graphql: { hljsName: "graphql", displayName: "GraphQL" },
  swift: { hljsName: "swift", displayName: "Swift" },
  php: { hljsName: "php", displayName: "PHP" },
  ruby: { hljsName: "ruby", displayName: "Ruby" },
  rb: { hljsName: "ruby", displayName: "Ruby" },
  diff: { hljsName: "diff", displayName: "Diff" },
  text: { hljsName: "plaintext", displayName: "Text" },
  txt: { hljsName: "plaintext", displayName: "Text" },
  plaintext: { hljsName: "plaintext", displayName: "Text" },
};

export const CodeBlock: React.FC<CodeBlockProps> = React.memo(({ language, value }) => {
  const [copied, setCopied] = useState(false);
  const [showLineNumbers, setShowLineNumbers] = useState(false);
  const [wordWrap, setWordWrap] = useState(false);

  const cleanValue = useMemo(() => (value ? value.replace(/[\r\n]+$/, "") : ""), [value]);
  const cleanLang = (language || "").trim().toLowerCase();
  const config = LANGUAGE_CONFIG[cleanLang] || {
    hljsName: cleanLang || "plaintext",
    displayName: cleanLang || "text",
  };

  const highlightedHtml = useMemo(() => {
    if (!cleanValue) return "";
    try {
      if (config.hljsName && hljs.getLanguage(config.hljsName)) {
        return hljs.highlight(cleanValue, {
          language: config.hljsName,
          ignoreIllegals: true,
        }).value;
      }
      return hljs.highlightAuto(cleanValue).value;
    } catch {
      return cleanValue
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    }
  }, [cleanValue, config.hljsName]);

  const lines = useMemo(() => cleanValue.split("\n"), [cleanValue]);

  const handleCopy = async () => {
    const ok = await copyTextReliable(cleanValue);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      dir="ltr"
      className="force-ltr bg-[var(--code-bg)] border border-[var(--code-border)] rounded-[var(--radius-card)] overflow-hidden my-4 font-mono text-[13px]"
    >
      {/* Quiet header bar */}
      <div className="flex items-center justify-between px-3.5 py-2 bg-[var(--code-header-bg)] border-b border-[var(--code-border)] text-[var(--text-3)] select-none">
        <span className="text-[12px] text-[var(--text-2)]">{config.displayName}</span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowLineNumbers((prev) => !prev)}
            className={`p-1 rounded-[6px] transition-colors cursor-pointer ${
              showLineNumbers
                ? "text-[var(--text)] bg-[var(--sidebar-active)]"
                : "text-[var(--text-3)] hover:text-[var(--text)]"
            }`}
            title={showLineNumbers ? "Hide line numbers" : "Show line numbers"}
            aria-label="Toggle line numbers"
          >
            <Hash className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>

          <button
            type="button"
            onClick={() => setWordWrap((prev) => !prev)}
            className={`p-1 rounded-[6px] transition-colors cursor-pointer ${
              wordWrap
                ? "text-[var(--text)] bg-[var(--sidebar-active)]"
                : "text-[var(--text-3)] hover:text-[var(--text)]"
            }`}
            title={wordWrap ? "Disable word wrap" : "Enable word wrap"}
            aria-label="Toggle word wrap"
          >
            <WrapText className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 ms-1 px-2 py-1 rounded-[6px] text-[12px] font-sans-ui text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer"
            title="Copy code"
            aria-label="Copy code"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--text)]" strokeWidth={1.6} />
                <span className="text-[var(--text)]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="relative flex overflow-x-auto p-3.5 custom-scrollbar">
        {showLineNumbers && (
          <div
            className="select-none text-[var(--text-3)] opacity-60 text-end pe-3 me-3 border-e border-[var(--code-border)] font-mono text-[13px] leading-[1.65] shrink-0 pointer-events-none tabular-nums"
            aria-hidden="true"
          >
            {lines.map((_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
        )}

        <div
          className={`flex-1 text-[var(--code-text)] font-mono text-[13px] leading-[1.65] ${
            wordWrap ? "whitespace-pre-wrap break-words" : "whitespace-pre"
          }`}
        >
          <pre className="font-mono m-0 p-0 bg-transparent text-[13px] leading-[1.65]">
            <code
              className={`hljs language-${config.hljsName} block p-0 bg-transparent text-[13px] leading-[1.65]`}
              dangerouslySetInnerHTML={{ __html: highlightedHtml }}
            />
          </pre>
        </div>
      </div>
    </div>
  );
});

CodeBlock.displayName = "CodeBlock";
