"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const components: Components = {
  h1: ({ children }) => <h1 className="mb-2 mt-4 text-base font-semibold text-cyan-100 first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="mb-2 mt-4 text-sm font-semibold text-cyan-100 first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mb-1 mt-3 text-xs font-semibold text-cyan-50">{children}</h3>,
  p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-slate-50">{children}</strong>,
  blockquote: ({ children }) => <blockquote className="my-2 border-l-2 border-cyan-300/40 pl-3 text-slate-400">{children}</blockquote>,
  a: ({ children, href }) => (
    <a className="text-cyan-200 underline decoration-cyan-300/40 underline-offset-2" href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
  pre: ({ children }) => <pre className="my-2 overflow-x-auto rounded-lg bg-black/30 p-2 text-[11px]">{children}</pre>,
  code: ({ children, className }) =>
    className ? (
      <code className={className}>{children}</code>
    ) : (
      <code className="rounded bg-black/30 px-1 py-0.5 text-cyan-100">{children}</code>
    ),
  table: ({ children }) => (
    <div className="my-2 max-w-full overflow-x-auto rounded-lg border border-cyan-300/10">
      <table className="w-full border-collapse text-left text-[11px]">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border-b border-cyan-300/15 bg-cyan-300/[0.06] px-2 py-1.5 font-semibold text-cyan-100">{children}</th>,
  td: ({ children }) => <td className="border-b border-white/5 px-2 py-1.5 align-top text-slate-300">{children}</td>,
  hr: () => <hr className="my-3 border-white/10" />,
};

export function MarkdownContent({ children }: { children: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={components}>{children}</ReactMarkdown>;
}
