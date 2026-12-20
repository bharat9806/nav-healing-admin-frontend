"use client";
import { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import api from "@/lib/api";
import Dialog from "@/components/ui/Dialog";
import type { User } from "@/types";
import s from "./Assistant.module.scss";

type Message = { question: string; answer: string };
type Budget = {
  configured: boolean;
  used: number;
  limit: number;
  month: string;
};

export function Usage({ refresh = 0 }: { refresh?: number }) {
  const [budget, setBudget] = useState<Budget | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    api
      .get<Budget>("/ai/status")
      .then(({ data }) => {
        if (live) {
          setBudget(data);
          setFailed(false);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [refresh]);
  if (failed) return <p role="alert">Could not load AI usage.</p>;
  if (!budget) return <small>Checking the shared AI budget…</small>;
  return (
    <div className={s.budget}>
      <span>Shared AI budget · {budget.month} IST</span>
      <strong>
        ₹{budget.used.toFixed(2)} of ₹{budget.limit}
      </strong>
      <progress
        aria-label="Estimated monthly usage including reservations"
        value={budget.used}
        max={budget.limit}
      />
      {!budget.configured && (
        <span role="status">
          OpenAI is not connected. Ask the administrator to set the server API
          key.
        </span>
      )}
    </div>
  );
}

export default function Assistant({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const admin = user.role === "SUPER_ADMIN";
  const examples = [
    ...(admin || user.canManageProducts
      ? [
          "Which products are low on stock?",
          "What expires in the next 60 days?",
        ]
      : []),
    ...(admin || user.canManageSales
      ? ["Compare sales this month with last month.", "Aaj kitni sale hui?"]
      : []),
    ...(admin || user.canManageExpenses
      ? ["What were our expenses last month?"]
      : []),
  ];
  useEffect(() => {
    if (open) end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy, open, error]);
  if (!examples.length) return null;
  const send = async () => {
    const text = question.trim();
    if (!text || busy) return;
    setBusy(true);
    setError("");
    try {
      const context = messages
        .slice(-3)
        .map((m) => "Q: " + m.question + "\nA: " + m.answer.slice(0, 550))
        .join("\n")
        .slice(-3800);
      const result = await api.post<{ answer: string }>("/ai/chat", {
        question: text,
        context,
      });
      setMessages((prev) => [
        ...prev,
        { question: text, answer: result.data.answer },
      ]);
      setQuestion("");
    } catch (e) {
      const msg = isAxiosError(e) ? e.response?.data?.message : null;
      setError(
        typeof msg === "string"
          ? msg
          : "Could not get an answer. Please retry.",
      );
    } finally {
      setBusy(false);
      setVersion((v) => v + 1);
    }
  };
  return (
    <>
      <button
        className={s.launch}
        onClick={() => setOpen(true)}
        aria-label="Open Nav AI chat"
      >
        Nav AI
      </button>
      {open && (
        <Dialog className={s.shade} onClose={() => setOpen(false)}>
          <section className={s.panel}>
            <div className={s.top}>
              <h2>Nav AI</h2>
              <button
                disabled={busy}
                onClick={() => {
                  setMessages([]);
                  setQuestion("");
                  setError("");
                }}
              >
                Clear chat
              </button>
              <button onClick={() => setOpen(false)} aria-label="Close chat">
                Close
              </button>
            </div>
            <Usage refresh={version} />
            <div className={s.thread} aria-live="polite">
              {!messages.length && !busy && (
                <>
                  <h3>What would you like to check?</h3>
                  <p>
                    Ask in English, Hindi or Hinglish. I can look up reports
                    within your permissions. I can’t change records.
                  </p>
                  {examples.map((text) => (
                    <button
                      key={text}
                      onClick={() => {
                        setQuestion(text);
                        input.current?.focus();
                      }}
                    >
                      {text}
                    </button>
                  ))}
                  {(admin || user.canManageProducts) && (
                    <p>For Excel files, use Products → AI Import.</p>
                  )}
                </>
              )}
              {messages.map((m, i) => (
                <div key={i}>
                  <p className={s.question}>{m.question}</p>
                  <p>{m.answer}</p>
                </div>
              ))}
              {busy && <p>Checking your question…</p>}
              {error && <p role="alert">{error}</p>}
              <div ref={end} />
            </div>
            <small>
              GPT-5.4 mini receives your messages and relevant report data.
              Leave out patient and personal details. Verify important figures.
            </small>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <textarea
                rows={2}
                ref={input}
                aria-label="Question"
                placeholder="Ask Nav AI…"
                maxLength={1200}
                value={question}
                disabled={busy}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <button disabled={busy || !question.trim()} type="submit">
                Send
              </button>
            </form>
          </section>
        </Dialog>
      )}
    </>
  );
}
