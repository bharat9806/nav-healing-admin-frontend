"use client";
import { useEffect, useState } from "react";
import api from "@/lib/api";
import { fetchCurrentUser } from "@/lib/current-user";
import type { Company, User } from "@/types";
import { ChatPanel, type Budget } from "@/components/ai/Assistant";
import ProductImports from "../products/ProductImports";
import s from "./nav.module.scss";

type Member = {
  name: string;
  userId: number;
  chat: boolean;
  imports: boolean;
  eligibleChat: boolean;
  eligibleImport: boolean;
};
type Stat = {
  name: string;
  id: number;
  chat: number;
  imports: number;
  used: number;
};
type Batch = {
  id: number;
  fileName: string | null;
  name: string;
  createdAt: string;
  assisted: boolean;
  created: number;
  updated: number;
  skipped: number;
};
type Category = {
  name: string;
  id: number;
  subcategories: { name: string; id: number }[];
};
const money = (v: number) => "₹" + v.toFixed(2);
export default function NavAI() {
  const [user, setUser] = useState<User>();
  const [status, setStatus] = useState<Budget>();
  const [tab, setTab] = useState("Chat");
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    const update = () => refresh((n) => n + 1);
    window.addEventListener("nav-budget", update);
    Promise.all([fetchCurrentUser(), api.get<Budget>("/ai/status")])
      .then(([u, r]) => {
        if (active) {
          setUser(u);
          setStatus(r.data);
          setFailed(false);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      window.removeEventListener("nav-budget", update);
    };
  }, [revision, tab]);
  if (failed)
    return (
      <p role="alert">
        Unable to load Nav AI.{" "}
        <button onClick={() => refresh((n) => n + 1)}>Retry</button>
      </p>
    );
  if (!user || !status) return <p>Loading Nav AI…</p>;
  const products = status.admin || user.canManageProducts;
  if (!products && !user.canManageSales && !user.canManageExpenses)
    return <p>Nav AI requires access to products, sales or expenses.</p>;
  const tabs = [
    "Chat",
    ...(products ? ["Excel import", "Import history"] : []),
    "Usage",
    ...(status.admin ? ["Settings"] : []),
  ];
  return (
    <div className={s.page}>
      <header className={s.hero}>
        <div>
          <strong>AI assistant</strong>
          <p>
            GPT-5.4 mini ·{" "}
            {status.configured
              ? "API key configured"
              : "Server API key required"}
          </p>
        </div>
        <div className={s.meter}>
          <div>
            <span>Shared budget · {status.month} IST</span>
            <strong>
              {money(Math.max(0, status.limit - status.used))} left
            </strong>
          </div>
          <progress
            aria-label="Monthly AI budget used"
            value={status.used}
            max={status.limit}
          />
          <small>
            Estimated usage {money(status.used)} of ₹{status.limit} · Resets on
            the 1st
          </small>
        </div>
      </header>
      <nav className={s.tabs} aria-label="Nav AI sections">
        {tabs.map((t) => (
          <button
            key={t}
            aria-current={t === tab ? "page" : undefined}
            onClick={() => setTab(t)}
          >
            <span className={s.longName}>{t}</span>
            <span className={s.shortName}>{t==="Excel import"?"Import":t==="Import history"?"History":t}</span>
          </button>
        ))}
      </nav>
      {tab === "Chat" ? (
        status.chat ? (
          <ChatPanel user={user} />
        ) : (
          <p>Chat is disabled. A super admin can enable it in Settings.</p>
        )
      ) : (
        <Section key={tab} tab={tab} status={status} version={revision} />
      )}
    </div>
  );
}

function Section({
  tab,
  status,
  version,
}: {
  tab: string;
  status: Budget;
  version: number;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [stats, setStats] = useState<Stat[]>([]);
  const [history, setHistory] = useState<Batch[]>([]);
  const [options, setOptions] = useState<{
    companyOptions: Company[];
    categoryOptions: Category[];
  }>();
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retry, reload] = useState(0);
  const usageVersion = tab === "Usage" ? version : 0;
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        if (tab === "Settings") {
          const r = await api.get<Member[]>("/ai/team");
          if (live) setMembers(r.data);
        }
        if (tab === "Usage") {
          const r = await api.get<Stat[]>("/ai/usage");
          if (live) setStats(r.data);
        }
        if (tab === "Import history") {
          const r = await api.get<Batch[]>("/ai/imports");
          if (live) setHistory(r.data);
        }
        if (tab === "Excel import") {
          const [companies, categories] = await Promise.all([
            api.get<Company[]>("/companies"),
            api.get<Category[]>("/categories"),
          ]);
          if (live)
            setOptions({
              companyOptions: companies.data,
              categoryOptions: categories.data,
            });
        }
        if (live) {
          setReady(true);
          setError("");
        }
      } catch {
        if (live) setError("Could not load this section.");
      }
    }
    void load();
    return () => {
      live = false;
    };
  }, [tab, retry, usageVersion]);
  async function toggle(m: Member, field: "chat" | "imports") {
    const next = { ...m, [field]: !m[field] };
    setSaving(true);
    try {
      await api.patch("/ai/team", {
        userId: m.userId,
        chat: next.chat,
        imports: next.imports,
      });
      setMembers((list) =>
        list.map((row) => (row.userId === m.userId ? next : row)),
      );
      window.dispatchEvent(new Event("nav-budget"));
    } catch {
      setError("Could not save changes. Reload to check permissions.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className={s.card}>
      <h2>{tab}</h2>
      {error ? (
        <p role="alert">
          {error} <button onClick={() => reload((n) => n + 1)}>Reload</button>
        </p>
      ) : !ready ? (
        <p>Loading…</p>
      ) : (
        <>
          {options && (
            <>
              <p>
                Use AI Import for spreadsheets with unfamiliar headings or
                missing categories. Use Import Excel with the template to skip
                AI charges.
              </p>
              <p>
                Choose an existing company and leave SKU blank to generate
                codes. Review the preview and duplicates before confirming.
              </p>
              {!status.imports && (
                <p>AI imports are disabled for this account.</p>
              )}
              <div className={s.actions}>
                <ProductImports {...options} allowAI={status.imports} />
              </div>
            </>
          )}
          {tab === "Settings" && (
            <>
              <p>
                Everyone controls access across the team. Individual settings
                apply when the team setting is on. Existing module permissions
                still apply. Changes save immediately.
              </p>
              <div className={s.scroll}>
                <table>
                  <thead>
                    <tr>
                      <th>Access</th>
                      <th>Chat</th>
                      <th>AI import</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => (
                      <tr key={m.userId}>
                        <th>{m.name}</th>
                        {(["chat", "imports"] as const).map((field) => {
                          const eligible =
                            field === "chat"
                              ? m.eligibleChat
                              : m.eligibleImport;
                          const blocked = m.userId !== 0 && !members[0][field];
                          return (
                            <td key={field}>
                              {!eligible ? (
                                "No module access"
                              ) : blocked ? (
                                "Off for everyone"
                              ) : (
                                <button
                                  role="switch"
                                  aria-label={m.name + " " + field}
                                  aria-checked={m[field]}
                                  disabled={saving}
                                  onClick={() => void toggle(m, field)}
                                >
                                  {m[field] ? "On" : "Off"}
                                </button>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {tab === "Usage" && (
            <>
              <p>
                {status.admin ? "Team usage" : "Your usage"} this month. One
                question or workbook can use multiple API calls. Estimates
                include pending reservations.
              </p>
              <div className={s.scroll}>
                <table>
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Chat calls</th>
                      <th>Import calls</th>
                      <th>Estimated cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.map((r) => (
                      <tr key={r.id}>
                        <th>{r.name}</th>
                        <td>{r.chat}</td>
                        <td>{r.imports}</td>
                        <td>{money(r.used)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {tab === "Import history" && (
            <>
              <p>
                {history.length
                  ? "Latest confirmed product imports · India time"
                  : "No confirmed product imports recorded yet."}
              </p>
              {!!history.length && (
                <div className={s.scroll}>
                  <table>
                    <thead>
                      <tr>
                        {[
                          "Date",
                          "Employee",
                          "File",
                          "Method",
                          "Created",
                          "Updated",
                          "Skipped",
                        ].map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((r) => (
                        <tr key={r.id}>
                          <td>
                            {new Date(r.createdAt).toLocaleString("en-IN", {
                              timeZone: "Asia/Kolkata",
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </td>
                          <td>{r.name}</td>
                          <td>{r.fileName || "Workbook"}</td>
                          <td>{r.assisted ? "AI" : "Excel"}</td>
                          <td>{r.created}</td>
                          <td>{r.updated}</td>
                          <td>{r.skipped}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
