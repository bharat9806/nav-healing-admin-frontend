"use client";
import { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import Link from "next/link";
import api from "@/lib/api";
import Dialog from "@/components/ui/Dialog";
import type { User } from "@/types";
import s from "./Assistant.module.scss";

type Message = { question: string; answer: string };
export type Budget = {
  admin: boolean;
  chat: boolean;
  imports: boolean;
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
        ₹{budget.used.toFixed(2)} of ₹{budget.limit} · ₹
        {Math.max(0, budget.limit - budget.used).toFixed(2)} left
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
  if (!(
    user.role === "SUPER_ADMIN" ||
    user.canManageProducts ||
    user.canManageSales ||
    user.canManageExpenses
  ))
    return null;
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
          <ChatPanel user={user} close={() => setOpen(false)} />
        </Dialog>
      )}
    </>
  );
}
type Thread = { thread: string; question: string; createdAt: string };
export function ChatPanel({ user, close }: { user: User; close?: () => void }) {
  const [thread, setThread] = useState("");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    const changed = () => refresh((n) => n + 1);
    window.addEventListener("nav-conversations", changed);
    async function load() {
      setLoading(true);
      try {
        const { data } = await api.get<Thread[]>("/ai/threads");
        const id = data[0]?.thread ?? "";
        const rows = id
          ? (await api.get<Message[]>("/ai/threads/" + id)).data
          : [];
        if (active) {
          setThreads(data);
          setThread(id);
          setMessages(rows);
          setError("");
        }
      } catch (e) {
        if (active)
          setError(
            isAxiosError(e) && e.response?.status === 403
              ? "Chat is disabled for your account."
              : "Unable to load conversations.",
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
      window.removeEventListener("nav-conversations", changed);
    };
  }, [revision]);
  async function select(id: string) {
    setLoading(true);
    setError("");
    try {
      const rows = id
        ? (await api.get<Message[]>("/ai/threads/" + id)).data
        : [];
      setThread(id);
      setMessages(rows);
      setQuestion("");
    } catch {
      setError("Unable to open this conversation.");
    } finally {
      setLoading(false);
    }
  }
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
    if (!loading && messages.length)
      end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy, loading, error]);
  if (!examples.length) return null;
  const send = async () => {
    const text = question.trim();
    if (!text || loading || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.post<{ answer: string; thread: string }>(
        "/ai/chat",
        { question: text, thread: thread || undefined },
      );
      setThread(result.data.thread);
      window.dispatchEvent(new Event("nav-budget"));
      window.dispatchEvent(new Event("nav-conversations"));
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
    <section className={close ? s.panel : s.panel + " " + s.inline}>
      <div className={s.top}>
        {close ? (
          <Link href="/nav-ai" onClick={close}>
            Open Nav AI ↗
          </Link>
        ) : (
          <h2>My conversations</h2>
        )}
        <button disabled={busy || loading} onClick={() => void select("")}>
          + New chat
        </button>
        {close && (
          <button onClick={close} aria-label="Close chat">
            Close
          </button>
        )}
      </div>
      <select
        aria-label="My saved conversations"
        disabled={busy || loading}
        value={thread}
        onChange={(e) => void select(e.target.value)}
      >
        <option value="">{loading ? "Loading…" : "New conversation"}</option>
        {threads.map((t) => (
          <option key={t.thread} value={t.thread}>
            {new Date(t.createdAt).toLocaleDateString("en-IN")} ·{" "}
            {t.question.slice(0, 90)}
          </option>
        ))}
      </select>
      {close && <Usage refresh={version} />}
      <div className={s.thread} aria-live="polite">
        {!messages.length && !loading && !error && !busy && (
          <>
            <h3>What would you like to check?</h3>
            <p>
              Ask in English, Hindi or Hinglish. I can look up reports within
              your permissions. I can’t change records.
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
              <p>Upload spreadsheets under Excel import in Nav AI.</p>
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
        Chats are saved to your account. GPT-5.4 mini receives your messages and
        relevant report data. Leave out patient and personal details. Verify
        important figures.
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
          disabled={busy || loading}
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
        <button disabled={busy || loading || !question.trim()} type="submit">
          Send
        </button>
      </form>
    </section>
  );
}
