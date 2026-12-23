"use client";
import { useEffect, useState } from "react";
import api from "@/lib/api";
import { fetchCurrentUser } from "@/lib/current-user";
import type { Company, User } from "@/types";
import { ChatPanel, type Budget } from "@/components/ai/Assistant";
import Icon, { type IconName } from "@/components/ai/icons";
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
const icons: Record<string, IconName> = {
  Chat: "chat",
  "Excel import": "upload",
  "Import history": "history",
  Usage: "usage",
  Settings: "settings",
};
const slug = (tab: string) => tab.toLowerCase().replace(" ", "-");
const tabFromUrl = () => {
  if (typeof window === "undefined") return "Chat";
  const wanted = new URLSearchParams(window.location.search).get("tab");
  return Object.keys(icons).find((t) => slug(t) === wanted) ?? "Chat";
};
const resetDate = (month: string) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number, 1)).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
  });
};

function Skeleton() {
  return (
    <div className={s.skeleton} role="status">
      <span className={s.srOnly}>Loading</span>
      <i />
      <i />
      <i />
    </div>
  );
}
export default function NavAI() {
  const [user, setUser] = useState<User>();
  const [status, setStatus] = useState<Budget>();
  const [tab, setTab] = useState(tabFromUrl);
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
      <div className={s.page}>
        <p role="alert" className={s.notice}>
          Unable to load Nav AI.
          <button onClick={() => refresh((n) => n + 1)}>Try again</button>
        </p>
      </div>
    );
  if (!user || !status)
    return (
      <div className={s.page}>
        <Skeleton />
      </div>
    );
  const products = status.admin || user.canManageProducts;
  if (!products && !user.canManageSales && !user.canManageExpenses)
    return (
      <div className={s.page}>
        <p className={s.notice}>
          Nav AI requires access to products, sales or expenses.
        </p>
      </div>
    );
  const tabs = [
    "Chat",
    ...(products ? ["Excel import", "Import history"] : []),
    "Usage",
    ...(status.admin ? ["Settings"] : []),
  ];
  const current = tabs.includes(tab) ? tab : "Chat";
  const left = Math.max(0, status.limit - status.used);
  const low = status.used >= status.limit * 0.8;
  const open = (next: string) => {
    setTab(next);
    window.history.replaceState(
      null,
      "",
      next === "Chat" ? "/nav-ai" : "/nav-ai?tab=" + slug(next),
    );
  };
  return (
    <div className={s.page}>
      <div className={s.head}>
        <nav className={s.tabs} aria-label="Nav AI sections">
          {tabs.map((t) => (
            <button
              key={t}
              aria-current={t === current ? "page" : undefined}
              aria-label={t}
              onClick={() => open(t)}
            >
              <Icon name={icons[t]} />
              <span className={s.longName}>{t}</span>
              <span className={s.shortName}>
                {t === "Excel import"
                  ? "Import"
                  : t === "Import history"
                    ? "History"
                    : t}
              </span>
            </button>
          ))}
        </nav>
        <div className={s.meter} data-low={low || undefined}>
          <span>
            {low && "Running low · "}
            <strong>{money(left)}</strong> of ₹{status.limit} AI budget left
          </span>
          <progress
            aria-label="Estimated monthly AI budget used, shared by the team"
            value={status.used}
            max={status.limit}
          />
        </div>
      </div>
      {!status.configured && (
        <p role="status" className={s.notice}>
          AI is not connected yet. Ask the administrator to add the OpenAI key
          on the server.
        </p>
      )}
      {current === "Chat" ? (
        status.chat ? (
          <ChatPanel user={user} />
        ) : (
          <p className={s.notice}>
            Chat is turned off for your account. A super admin can turn it on in
            Settings.
          </p>
        )
      ) : (
        <Section
          key={current}
          tab={current}
          status={status}
          version={revision}
          open={open}
        />
      )}
    </div>
  );
}

function Section({
  tab,
  status,
  version,
  open,
}: {
  tab: string;
  status: Budget;
  version: number;
  open: (tab: string) => void;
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
  const [saveError, setSaveError] = useState("");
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
    setSaveError("");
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
      setSaveError(
        "Could not save the change for " + m.name + ". Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }
  const everyone = members[0];
  const control = (m: Member, field: "chat" | "imports") => {
    if (!(field === "chat" ? m.eligibleChat : m.eligibleImport))
      return <span className={s.muted}>No module access</span>;
    if (m.userId !== 0 && !everyone[field])
      return <span className={s.muted}>Off for everyone</span>;
    return (
      <button
        type="button"
        role="switch"
        className={s.switch}
        aria-label={
          m.name + (field === "chat" ? ": chat access" : ": AI import access")
        }
        aria-checked={m[field]}
        disabled={saving}
        onClick={() => void toggle(m, field)}
      >
        <i aria-hidden="true" />
        <span>{m[field] ? "On" : "Off"}</span>
      </button>
    );
  };
  const people = [...stats].sort((a, b) => b.used - a.used);
  const most = people[0]?.used || 1;
  const count = (field: "chat" | "imports") =>
    stats.reduce((sum, r) => sum + r[field], 0);
  return (
    <section className={s.card}>
      <h2>{tab}</h2>
      {error ? (
        <p role="alert" className={s.notice}>
          {error}
          <button onClick={() => reload((n) => n + 1)}>Try again</button>
        </p>
      ) : !ready ? (
        <Skeleton />
      ) : (
        <>
          {options && (
            <>
              <p>
                Add products from a spreadsheet. Nothing is saved until you
                confirm.
              </p>
              <ol className={s.steps}>
                <li>
                  <strong>Choose how to import</strong>
                  Use Import Excel with our template at no AI cost, or AI Import
                  for unfamiliar headings and missing categories.
                </li>
                <li>
                  <strong>Pick a company</strong>
                  Leave SKU blank and codes are generated from the company
                  prefix.
                </li>
                <li>
                  <strong>Review, then confirm</strong>
                  Check prices, stock, categories and possible duplicates.
                </li>
              </ol>
              {!status.imports && (
                <p className={s.notice}>
                  AI Import is turned off for this account. You can still use
                  Import Excel.
                </p>
              )}
              <ProductImports {...options} allowAI={status.imports} />
            </>
          )}
          {tab === "Settings" && everyone && (
            <>
              <p>
                Choose who can use Nav AI. People still need access to products,
                sales or expenses. Changes save immediately.
              </p>
              {saveError && (
                <p role="alert" className={s.notice}>
                  {saveError}
                </p>
              )}
              <div className={s.master}>
                <div>
                  <strong>Whole team</strong>
                  <span>Turning this off overrides the settings below.</span>
                </div>
                <div>
                  <span>Chat</span>
                  {control(everyone, "chat")}
                </div>
                <div>
                  <span>AI import</span>
                  {control(everyone, "imports")}
                </div>
              </div>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th scope="col">Team member</th>
                    <th scope="col">Chat</th>
                    <th scope="col">AI import</th>
                  </tr>
                </thead>
                <tbody>
                  {members.slice(1).map((m) => (
                    <tr key={m.userId}>
                      <th scope="row">{m.name}</th>
                      <td>{control(m, "chat")}</td>
                      <td>{control(m, "imports")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {tab === "Usage" && (
            <>
              <p>
                {status.admin
                  ? "What the team has used this month."
                  : "What you have used this month. The budget is shared by the team."}
              </p>
              <dl className={s.tiles}>
                <div>
                  <dt>Budget left</dt>
                  <dd>{money(Math.max(0, status.limit - status.used))}</dd>
                  <dd>
                    {money(status.used)} used of ₹{status.limit}
                  </dd>
                </div>
                <div>
                  <dt>{status.admin ? "Chat calls" : "Your chat calls"}</dt>
                  <dd>{count("chat")}</dd>
                </div>
                <div>
                  <dt>{status.admin ? "Import calls" : "Your import calls"}</dt>
                  <dd>{count("imports")}</dd>
                </div>
                <div>
                  <dt>Budget resets</dt>
                  <dd>{resetDate(status.month)}</dd>
                  <dd>India time</dd>
                </div>
              </dl>
              <table className={s.table + " " + s.usage}>
                <thead>
                  <tr>
                    <th scope="col">Employee</th>
                    <th scope="col">Chat calls</th>
                    <th scope="col">Import calls</th>
                    <th scope="col">Estimated cost</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((r) => (
                    <tr key={r.id}>
                      <th scope="row">{r.name}</th>
                      <td>{r.chat}</td>
                      <td>{r.imports}</td>
                      <td>
                        <span className={s.cost}>
                          <span>{money(r.used)}</span>
                          <i aria-hidden="true">
                            <b style={{ width: (r.used / most) * 100 + "%" }} />
                          </i>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className={s.foot}>
                One question or workbook can use more than one call. Costs are
                estimates and include requests still in progress.
              </p>
            </>
          )}
          {tab === "Import history" &&
            (history.length ? (
              <>
                <p>The latest confirmed product imports, in India time.</p>
                <table className={s.table + " " + s.imports}>
                  <thead>
                    <tr>
                      <th scope="col">File</th>
                      <th scope="col">Method</th>
                      <th scope="col">Created</th>
                      <th scope="col">Updated</th>
                      <th scope="col">Skipped</th>
                      <th scope="col">Imported by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((r) => (
                      <tr key={r.id}>
                        <th scope="row">
                          {r.fileName || "Workbook"}
                        </th>
                        <td data-label="Method">
                          <span className={s.tag} data-ai={r.assisted || undefined}>
                            {r.assisted ? "AI Import" : "Excel"}
                          </span>
                        </td>
                        <td data-label="Created">{r.created}</td>
                        <td data-label="Updated">{r.updated}</td>
                        <td data-label="Skipped">{r.skipped}</td>
                        <td data-label="Imported by">
                          <span>
                            {r.name}
                            <small>
                              {new Date(r.createdAt).toLocaleString("en-IN", {
                                timeZone: "Asia/Kolkata",
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </small>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <div className={s.empty}>
                <Icon name="history" size={28} />
                <h3>No imports yet</h3>
                <p>Product imports you confirm will be listed here.</p>
                <button onClick={() => open("Excel import")}>
                  Import products
                </button>
              </div>
            ))}
        </>
      )}
    </section>
  );
}
