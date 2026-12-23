"use client";
import { useEffect, useId, useRef, useState } from "react";
import { isAxiosError } from "axios";
import Link from "next/link";
import api from "@/lib/api";
import Dialog from "@/components/ui/Dialog";
import type { User } from "@/types";
import Icon, { type IconName } from "./icons";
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
        <Icon name="leaf" />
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
type Example = { area: string; icon: IconName; text: string };

const dayKey = (value: Date) =>
  value.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function groupByDay(threads: Thread[]) {
  const today = dayKey(new Date());
  const yesterday = dayKey(new Date(Date.now() - 86_400_000));
  const groups: { label: string; items: Thread[] }[] = [
    { label: "Today", items: [] },
    { label: "Yesterday", items: [] },
    { label: "Earlier", items: [] },
  ];
  for (const t of threads) {
    const day = dayKey(new Date(t.createdAt));
    groups[day === today ? 0 : day === yesterday ? 1 : 2].items.push(t);
  }
  return groups.filter((g) => g.items.length);
}

function examplesFor(user: User): Example[] {
  const admin = user.role === "SUPER_ADMIN";
  const products = admin || user.canManageProducts;
  const sales = admin || user.canManageSales;
  const list: Example[] = [];
  if (products)
    list.push(
      { area: "Stock", icon: "stock", text: "Which products are low on stock?" },
      { area: "Expiry", icon: "expiry", text: "What expires in the next 60 days?" },
    );
  if (sales)
    list.push(
      { area: "Sales", icon: "sales", text: "Aaj kitni sale hui?" },
      { area: "Compare", icon: "usage", text: "Compare sales this month with last month." },
    );
  if (products && sales)
    list.push({ area: "Top products", icon: "leaf", text: "Which 10 products sold the most this month?" });
  if (admin || user.canManageExpenses)
    list.push({ area: "Expenses", icon: "expenses", text: "What were our expenses last month?" });
  return list;
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <button
      type="button"
      className={s.copy}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("failed");
        }
      }}
    >
      <Icon name={state === "done" ? "check" : "copy"} size={15} />
      <span aria-live="polite">
        {state === "done" ? "Copied" : state === "failed" ? "Could not copy" : "Copy answer"}
      </span>
    </button>
  );
}

export function ChatPanel({ user, close }: { user: User; close?: () => void }) {
  const panelId = useId();
  const [thread, setThread] = useState("");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState("");
  const [filter, setFilter] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [revision, refresh] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const busy = pending !== "";
  const examples = examplesFor(user);

  useEffect(() => {
    let active = true;
    // Another open chat panel saved a message, so show the latest conversation.
    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== panelId)
        refresh((n) => n + 1);
    };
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
          setLoadFailed(false);
        }
      } catch (e) {
        if (active) {
          setLoadFailed(true);
          setError(
            isAxiosError(e) && e.response?.status === 403
              ? "Chat is disabled for your account."
              : "Unable to load conversations.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
      window.removeEventListener("nav-conversations", changed);
    };
  }, [revision, panelId]);

  useEffect(() => {
    if (!loading && log.current)
      log.current.scrollTop =
        messages.length || pending ? log.current.scrollHeight : 0;
  }, [messages, pending, loading, error]);

  // Grow the question box with its text, up to the CSS max-height.
  useEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = box.scrollHeight + 2 + "px";
  }, [question]);

  if (!examples.length) return null;

  async function select(id: string) {
    setHistoryOpen(false);
    setLoading(true);
    setError("");
    try {
      const rows = id
        ? (await api.get<Message[]>("/ai/threads/" + id)).data
        : [];
      setThread(id);
      setMessages(rows);
      setQuestion("");
      setLoadFailed(false);
    } catch {
      setError("Unable to open this conversation.");
    } finally {
      setLoading(false);
    }
  }

  async function send() {
    const text = question.trim();
    if (!text || loading || busy) return;
    setPending(text);
    setQuestion("");
    setError("");
    try {
      const { data } = await api.post<{ answer: string; thread: string }>(
        "/ai/chat",
        { question: text, thread: thread || undefined },
      );
      setThread(data.thread);
      setMessages((prev) => [...prev, { question: text, answer: data.answer }]);
      setThreads((prev) => [
        {
          thread: data.thread,
          question: text,
          createdAt: new Date().toISOString(),
        },
        ...prev.filter((t) => t.thread !== data.thread),
      ]);
      window.dispatchEvent(
        new CustomEvent("nav-conversations", { detail: panelId }),
      );
    } catch (e) {
      const msg = isAxiosError(e) ? e.response?.data?.message : null;
      setQuestion(text);
      setError(
        typeof msg === "string"
          ? msg
          : "Could not get an answer. Your question is still in the box, so you can send it again.",
      );
    } finally {
      setPending("");
      setVersion((v) => v + 1);
      window.dispatchEvent(new Event("nav-budget"));
      requestAnimationFrame(() => input.current?.focus());
    }
  }

  const term = filter.trim().toLowerCase();
  const groups = groupByDay(
    term
      ? threads.filter((t) => t.question.toLowerCase().includes(term))
      : threads,
  );
  const newChat = (
    <button
      type="button"
      className={s.newChat}
      disabled={busy || loading}
      onClick={() => void select("")}
    >
      <Icon name="plus" size={16} />
      New chat
    </button>
  );

  return (
    <section
      className={s.panel + " " + (close ? s.drawer : s.inline)}
      data-history={historyOpen || undefined}
    >
      <div className={s.bar}>
        <h2>{close ? "Nav AI" : "Chat"}</h2>
        <button
          type="button"
          className={s.quiet}
          aria-expanded={historyOpen}
          onClick={() => setHistoryOpen((v) => !v)}
        >
          <Icon name="history" size={16} />
          {historyOpen ? "Back to chat" : "History"}
        </button>
        {newChat}
        {close && (
          <>
            <Link
              className={s.iconOnly}
              href="/nav-ai"
              onClick={close}
              aria-label="Open the full Nav AI page"
              title="Open full page"
            >
              <Icon name="expand" />
            </Link>
            <button
              type="button"
              className={s.iconOnly}
              onClick={close}
              aria-label="Close chat"
              title="Close"
            >
              <Icon name="close" />
            </button>
          </>
        )}
      </div>

      <aside className={s.rail} aria-label="Your conversations">
        <div className={s.railTop}>{newChat}</div>
        {threads.length > 5 && (
          <label className={s.filter}>
            <Icon name="search" size={16} />
            <input
              type="search"
              aria-label="Search your conversations"
              placeholder="Search conversations"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
        )}
        <div className={s.threads}>
          {!loading && !groups.length && (
            <p className={s.none}>
              {term
                ? "No conversations match your search."
                : "Your conversations will appear here."}
            </p>
          )}
          {groups.map((g) => (
            <div key={g.label}>
              <h3>{g.label}</h3>
              <ul>
                {g.items.map((t) => (
                  <li key={t.thread}>
                    <button
                      type="button"
                      aria-current={t.thread === thread ? "true" : undefined}
                      disabled={busy || loading}
                      title={t.question}
                      onClick={() => void select(t.thread)}
                    >
                      <span>{t.question}</span>
                      {g.label === "Earlier" && (
                        <small>
                          {new Date(t.createdAt).toLocaleDateString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            day: "numeric",
                            month: "short",
                          })}
                        </small>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </aside>

      <div className={s.main}>
        {close && (
          <div className={s.drawerBudget}>
            <Usage refresh={version} />
          </div>
        )}
        <div className={s.thread} ref={log} role="log" aria-busy={busy || loading}>
          <div className={s.column}>
            {loading && (
              <div className={s.skeleton} role="status">
                <span className={s.srOnly}>Loading conversation</span>
                <i />
                <i />
                <i />
              </div>
            )}
            {!loading && !messages.length && !busy && !loadFailed && (
              <div className={s.welcome}>
                <span className={s.mark}>
                  <Icon name="leaf" size={24} />
                </span>
                <h3>What would you like to check?</h3>
                <p>
                  Ask in English, Hindi or Hinglish. I can look up reports you
                  have access to. I can’t change records.
                </p>
                <div className={s.examples}>
                  {examples.map((e) => (
                    <button
                      type="button"
                      key={e.text}
                      onClick={() => {
                        setQuestion(e.text);
                        input.current?.focus();
                      }}
                    >
                      <Icon name={e.icon} />
                      <span>
                        <small>{e.area}</small>
                        {e.text}
                      </span>
                    </button>
                  ))}
                </div>
                {close && (user.role === "SUPER_ADMIN" || user.canManageProducts) && (
                  <p className={s.hint}>
                    To add products from a spreadsheet, use Excel import on the
                    Nav AI page.
                  </p>
                )}
              </div>
            )}
            {!loading &&
              messages.map((m, i) => (
                <article key={i} className={s.turn}>
                  <p className={s.question}>
                    <span className={s.srOnly}>You asked: </span>
                    {m.question}
                  </p>
                  <div className={s.answer}>
                    <span className={s.mark}>
                      <Icon name="leaf" size={16} />
                    </span>
                    <div>
                      <p>{m.answer}</p>
                      <CopyButton text={m.answer} />
                    </div>
                  </div>
                </article>
              ))}
            {busy && (
              <article className={s.turn}>
                <p className={s.question}>{pending}</p>
                <div className={s.answer}>
                  <span className={s.mark}>
                    <Icon name="leaf" size={16} />
                  </span>
                  <p className={s.working}>
                    Checking your records
                    <span className={s.dots} aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  </p>
                </div>
              </article>
            )}
            {error && (
              <div role="alert" className={s.error}>
                <p>{error}</p>
                {loadFailed && (
                  <button type="button" onClick={() => refresh((n) => n + 1)}>
                    Try again
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <form
          className={s.composer}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <div className={s.box}>
            <textarea
              rows={1}
              ref={input}
              aria-label="Question"
              aria-describedby={panelId + "note"}
              placeholder="Ask about stock, sales or expenses"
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
            <button
              type="submit"
              disabled={busy || loading || !question.trim()}
              aria-label="Send question"
              title="Send"
            >
              <Icon name="send" size={20} />
            </button>
          </div>
          <small id={panelId + "note"}>
            Messages and related report data go to GPT-5.4 mini, and chats are
            saved to your account. Leave out patient and personal details.
            Verify important figures.
            {question.length > 1000 && (
              <strong> {1200 - question.length} characters left.</strong>
            )}
          </small>
        </form>
      </div>
    </section>
  );
}
