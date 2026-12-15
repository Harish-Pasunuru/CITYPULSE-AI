// Context-aware chat surface. Requests are explicit and use only the selected view context.

"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, RotateCw } from "lucide-react";
import type { AiContextInput } from "@/lib/ai/context";
import { MarkdownContent } from "./MarkdownContent";

export interface AIChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  status?: "sent" | "failed";
  error?: string;
  model?: string;
}

interface AIChatProps {
  context: AiContextInput;
  disabled?: boolean;
  placeholder?: string;
  onExchange?: (messages: AIChatMessage[]) => void;
}

function messageId(prefix: string): string {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
}

export function AIChat({ context, disabled = false, placeholder = "Ask about this scenario…", onExchange }: AIChatProps) {
  const [messages, setMessages] = useState<AIChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: pending ? "smooth" : "auto" });
  }, [messages, pending]);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function submit(userMessage: AIChatMessage, retry: boolean): Promise<void> {
    if (pending || disabled) return;
    setError(null);
    setNotice(null);
    const preceding = messages.filter((message) => message.id !== userMessage.id && message.status !== "failed");
    const outgoing = retry ? [...preceding, userMessage] : [...messages, userMessage];
    if (retry) {
      setMessages((previous) => previous.map((message) => (message.id === userMessage.id ? { ...message, error: undefined } : message)));
    } else {
      setMessages((previous) => [...previous, userMessage]);
      setDraft("");
    }
    setPending(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          messages: outgoing.map(({ role, content }) => ({ role, content })),
          topic: "chat",
          context,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; reply?: string; error?: string; model?: string };
      if (!response.ok || !payload.ok || !payload.reply) {
        throw new Error(payload.error ?? `The AI service responded with HTTP ${response.status}.`);
      }
      const sentMessage = { ...userMessage, status: "sent" as const, error: undefined };
      const assistantMessage: AIChatMessage = {
        id: messageId("a"),
        role: "assistant",
        content: payload.reply,
        model: payload.model,
      };
      const completed = retry
        ? [...preceding, sentMessage, assistantMessage]
        : [...messages, sentMessage, assistantMessage];
      setMessages(completed);
      setNotice("Reply generated. Mapped, estimated, synthetic and simulated data remain distinct.");
      onExchange?.(completed);
    } catch (requestError) {
      if (requestError instanceof DOMException && requestError.name === "AbortError") {
        setNotice("Request cancelled. Retry the same message when ready.");
        setMessages((previous) => previous.map((message) => (message.id === userMessage.id ? { ...message, status: "failed" } : message)));
      } else {
        const message = requestError instanceof Error ? requestError.message : "The AI request failed.";
        setMessages((previous) =>
          previous.map((item) => (item.id === userMessage.id ? { ...item, status: "failed", error: message } : item)),
        );
      }
    } finally {
      setPending(false);
      abortRef.current = null;
    }
  }

  function send(): void {
    const content = draft.trim();
    if (!content || pending || disabled || messages.some((message) => message.status === "failed")) return;
    void submit({ id: messageId("u"), role: "user", content, status: "sent" }, false);
  }

  function cancel(): void {
    abortRef.current?.abort();
  }

  async function copyResponse(message: AIChatMessage): Promise<void> {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      window.setTimeout(() => setCopiedId((id) => (id === message.id ? null : id)), 1500);
    } catch {
      setError("Could not copy the response. Check clipboard permissions and try again.");
    }
  }

  return (
    <section className="glass rounded-2xl p-4" aria-label="AI assistant chat">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-white">Ask about this scenario</h3>
          <p className="mt-0.5 max-w-md text-[11px] leading-snug text-slate-400">
            Replies explain the data on this page. Mapped, estimated, synthetic and simulated values are kept separate.
          </p>
        </div>
        <span className="rounded-full border border-cyan-300/20 bg-cyan-300/5 px-2 py-0.5 text-[10px] text-cyan-100">External processing</span>
      </div>

      <div ref={listRef} className="mt-3 max-h-[min(60vh,28rem)] min-h-24 space-y-3 overflow-y-auto overscroll-contain pr-1" aria-live="polite">
        {messages.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            The assistant can only use the selected city and simulation shown here. It cannot see your device location beyond an approximate city-scale coordinate.
          </p>
        ) : null}
        {messages.map((message) => (
          <div key={message.id} className={message.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div
              className={`min-w-0 max-w-[92%] rounded-xl px-3 py-2 text-[12px] leading-relaxed sm:max-w-[85%] ${
                message.role === "user" ? "bg-cyan-300/15 text-cyan-50" : "border border-white/10 bg-white/[0.04] text-slate-200"
              }`}
            >
              {message.role === "assistant" ? <MarkdownContent>{message.content}</MarkdownContent> : <p className="whitespace-pre-wrap">{message.content}</p>}
              {message.model ? <p className="mt-2 border-t border-white/5 pt-1 text-[10px] text-slate-500">{message.model}</p> : null}
              {message.status === "failed" ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-amber-300/10 pt-2">
                  <span role={message.error ? "alert" : undefined} className="text-[10px] text-amber-200">{message.error ?? "Request cancelled."}</span>
                  <button
                    type="button"
                    disabled={pending || disabled}
                    onClick={() => void submit(message, true)}
                    className="inline-flex items-center gap-1 rounded-md border border-amber-300/20 px-2 py-1 text-[10px] text-amber-100 disabled:opacity-40"
                  >
                    <RotateCw className="h-3 w-3" aria-hidden="true" /> Retry
                  </button>
                </div>
              ) : null}
              {message.role === "assistant" ? (
                <button
                  type="button"
                  onClick={() => void copyResponse(message)}
                  aria-label={copiedId === message.id ? "Response copied" : "Copy response"}
                  className="mt-2 inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[10px] text-slate-400 hover:text-cyan-100"
                >
                  {copiedId === message.id ? <Check className="h-3 w-3" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
                  {copiedId === message.id ? "Copied" : "Copy"}
                </button>
              ) : null}
            </div>
          </div>
        ))}
        {pending ? (
          <div className="flex justify-start" role="status" aria-label="AI is generating a response">
            <div className="flex items-center gap-2 rounded-xl border border-cyan-300/10 bg-white/[0.04] px-3 py-2 text-[12px] text-slate-400">
              <span className="flex gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-200" />
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-200 [animation-delay:150ms]" />
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-200 [animation-delay:300ms]" />
              </span>
              Generating response…
            </div>
          </div>
        ) : null}
      </div>

      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={disabled || pending || messages.some((message) => message.status === "failed")}
          placeholder={placeholder}
          aria-label="Message for the AI assistant"
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-[12px] text-slate-100 placeholder:text-slate-500 focus:border-cyan-300/40 focus:outline-none"
        />
        {pending ? (
          <button type="button" onClick={cancel} className="rounded-xl border border-amber-300/30 px-3 py-2 text-[11px] text-amber-100">
            Cancel
          </button>
        ) : (
          <button
            type="submit"
            disabled={disabled || !draft.trim() || messages.some((message) => message.status === "failed")}
            className="rounded-xl border border-cyan-300/30 bg-cyan-300/15 px-3 py-2 text-[11px] font-medium text-cyan-50 disabled:opacity-40"
          >
            Send
          </button>
        )}
      </form>
      {error ? <p role="alert" className="mt-2 text-[11px] text-amber-200">{error}</p> : null}
      {notice && !pending ? <p className="mt-2 text-[10px] text-slate-500">{notice}</p> : null}
    </section>
  );
}
