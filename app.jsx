import React, { useState as state, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  LayoutDashboard,
  ArrowUpRight,
  ArrowDownLeft,
  History,
  ShieldCheck,
  LogOut,
  SunMoon,
  Database,
  Plus,
  Minus,
  Download,
  BookOpen,
  Users,
  Landmark,
  Layers,
  ChartSpline,
} from "lucide-react";
const money = (n) =>
  Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const day = (t) =>
  new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const brand = (
  <h1 className="flex items-center gap-2 font-bold text-2xl">
    <Layers color="#39dfaf" size={30} />
    VaultX
  </h1>
);
async function api(path, b) {
  const r = await fetch("/" + path, {
    method: b ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + sessionStorage.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(b),
  });
  if (r.status === 401) {
    sessionStorage.clear();
    location.reload();
  }
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
function App() {
  const [data, set] = state(),
    [page, go] = state("Overview"),
    [err, error] = state(""),
    [reg, register] = state(false),
    [busy, lock] = state(false),
    [kind, pay] = state(""),
    [filter, search] = state(""),
    [lab, result] = state(),
    [range, period] = state(30);
  async function run(fn) {
    lock(true);
    error("");
    try {
      await fn();
    } catch (e) {
      error(e.message);
    } finally {
      lock(false);
    }
  }
  async function load(id = data?.id) {
    set(await api("api/data?id=" + (id || "")));
  }
  useEffect(() => {
    if (sessionStorage.token) run(() => load());
  }, []);
  useEffect(() => {
    if (!data) return;
    let live = true;
    const t = setInterval(async () => {
      try {
        const d = await api("api/data?id=" + data.id);
        if (live) set(d);
      } catch {
        if (live) error("Connection lost");
      }
    }, 5000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [data]);
  const notice = err && (
    <p role="alert" className="text-rose-500 my-3">
      {err}
    </p>
  );
  if (!data)
    return (
      <div className="login">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const b = Object.fromEntries(new FormData(e.target));
            run(async () => {
              sessionStorage.token = (
                await api("auth", { ...b, register: reg })
              ).token;
              await load();
            });
          }}
        >
          {brand}
          <h2 className="mt-8">
            {reg ? "Create a customer account" : "Welcome back"}
          </h2>
          <p>University banking simulation · PKR</p>
          {reg && (
            <label>
              Full name
              <input required name="name" />
            </label>
          )}
          <label>
            Email
            <input
              required
              type="email"
              name="email"
              defaultValue="suleman@vaultx.test"
            />
          </label>
          <label>
            Password
            <input
              required
              name="password"
              type="password"
              minLength="8"
              defaultValue="VaultX!2026"
            />
          </label>
          {notice}
          <button className="primary w-full mt-5" disabled={busy}>
            {reg ? "Create account" : "Sign in"} <ArrowUpRight />
          </button>
          <button
            type="button"
            className="w-full"
            onClick={() => register(!reg)}
          >
            {reg ? "Back to sign in" : "Register a customer"}
          </button>
          <small>
            Demo users · suleman, sara, staff or admin @vaultx.test
            <br />
            Shared password · VaultX!2026
          </small>
        </form>
      </div>
    );
  const { accounts, history: h, alerts, u, id, audit } = data,
    a = accounts.find((x) => x.id === id),
    staff = u.role !== "customer",
    admin = u.role === "admin";
  const nav = {
    Overview: LayoutDashboard,
    Transactions: History,
    Reports: ChartSpline,
    Security: ShieldCheck,
    ...(staff && { Customers: Users, "Audit log": BookOpen }),
    ...(admin && { "Database lab": Database }),
  };
  const filtered = h.filter((r) =>
    [r.name, r.ref, r.peer, r.delta, r.at]
      .join(" ")
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - range + 1);
  const recent = h.filter((r) => Date.parse(r.at) >= start.getTime());
  const sum = (sign) =>
    recent.reduce(
      (n, r) => n + Math.max(0, Math.round(sign * r.delta * 100)),
      0,
    ) / 100;
  const chart = Array.from({ length: range }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - range + i + 1);
    date.setHours(23, 59, 59, 999);
    return {
      date: day(date),
      balance: Number(h.find((r) => Date.parse(r.at) <= date)?.running || 0),
    };
  });
  function manage(b) {
    run(async () => {
      await api("api/manage", b);
      await load();
    });
  }
  function csv() {
    const lines = [
      ["Timestamp", "Reference", "Peer ID", "Net PKR", "Balance PKR"],
      ...filtered.map((r) => [r.at, r.ref, r.peer, r.delta, r.running]),
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([lines.map((l) => l.join(",")).join("\n")], {
        type: "text/csv",
      }),
    );
    link.download = "VaultX-" + id + ".csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }
  const overview = page === "Overview";
  return (
    <div className="shell">
      <aside>
        {brand}
        <small>WORKSPACE</small>
        <nav>
          {Object.entries(nav).map(([name, Icon]) => (
            <button
              key={name}
              className={page === name ? "on" : ""}
              onClick={() => {
                go(name);
                error("");
                search("");
              }}
            >
              <Icon />
              {name}
              {name === "Security" && (
                <b className="ml-auto">
                  {alerts.filter((x) => !x.reviewed_by).length}
                </b>
              )}
            </button>
          ))}
        </nav>
        <div className="mt-auto">
          <small>SIMULATION ONLY</small>
          <button
            onClick={() => {
              sessionStorage.clear();
              location.reload();
            }}
          >
            <LogOut />
            Sign out
          </button>
        </div>
      </aside>
      <main>
        <header>
          <h2>{page}</h2>
          <div className="flex items-center gap-3">
            <button
              aria-label="Toggle theme"
              onClick={() => document.body.classList.toggle("dark")}
            >
              <SunMoon />
            </button>
            <i>{u.name[0]}</i>
            <div>
              <strong>{u.name}</strong>
              <p className="capitalize">{u.role}</p>
            </div>
          </div>
        </header>
        {staff && (
          <select
            aria-label="View account"
            value={id}
            onChange={(e) => run(() => load(e.target.value))}
          >
            {accounts.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · VX {x.id}
              </option>
            ))}
          </select>
        )}
        {!kind && notice}
        {overview && (
          <div className="cards">
            <section className="balance">
              <div className="flex justify-between">
                <span>Available balance</span>
                <Landmark />
              </div>
              <h2 className="my-4">
                <span className="text-lg">PKR </span>
                {money(a.balance)}
              </h2>
              VX •••• {id}　·　{a.frozen ? "Frozen" : "Active"}
            </section>
            <section>
              <h3>{staff ? "Account checks" : "Quick actions"}</h3>
              {staff ? (
                <p className="mt-5">
                  {a.balance === a.ledger
                    ? "Ledger matches account balance"
                    : "Balance mismatch"}{" "}
                  · {a.name}
                </p>
              ) : (
                <div className="flex justify-around mt-5">
                  {[ArrowUpRight, Plus, Minus].map((Icon, j) => (
                    <button
                      key={j}
                      className="flex-col"
                      disabled={a.frozen}
                      onClick={() => {
                        error("");
                        pay(["Transfer", "Deposit", "Withdraw"][j]);
                      }}
                    >
                      <i>
                        <Icon />
                      </i>
                      {["Transfer", "Deposit", "Withdraw"][j]}
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
        {(overview || page === "Reports") && (
          <section>
            <div className="flex items-center justify-between">
              <h3>Balance trend</h3>
              <select
                aria-label="Period"
                value={range}
                onChange={(e) => period(+e.target.value)}
              >
                <option value="30">Last 30 days</option>
                <option value="7">Last 7 days</option>
              </select>
            </div>
            <div className="flex gap-8 my-4">
              <div>
                <p>Money in</p>
                <strong className="green">+ {money(sum(1))}</strong>
              </div>
              <div>
                <p>Money out</p>
                <strong>− {money(sum(-1))}</strong>
              </div>
            </div>
            <ResponsiveContainer width="100%" height={190}>
              <AreaChart data={chart}>
                <defs>
                  <linearGradient id="mint" x1="0" y1="0" x2="0" y2="1">
                    <stop stopColor="#12be97" stopOpacity=".33" />
                    <stop offset="100%" stopColor="#12be97" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  stroke="#899aa433"
                  strokeDasharray="4 5"
                />
                <XAxis
                  dataKey="date"
                  minTickGap={29}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  width={48}
                  tickFormatter={(x) => (x >= 1000 ? x / 1000 + "k" : x)}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={money}
                  contentStyle={{ background: "var(--panel)" }}
                />
                <Area
                  type="monotone"
                  dataKey="balance"
                  stroke="#0bb68d"
                  fill="url(#mint)"
                  strokeWidth={3}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </section>
        )}
        {(overview || page === "Transactions" || page === "Reports") && (
          <section>
            <div className="flex items-center justify-between">
              <h3>{overview ? "Recent transactions" : "Account statement"}</h3>
              {overview ? (
                <button onClick={() => go("Transactions")}>View all →</button>
              ) : (
                <button onClick={csv}>
                  <Download />
                  CSV
                </button>
              )}
            </div>
            {!overview && (
              <input
                placeholder="Search name, date, amount, ID or reference"
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
            )}
            {!filtered.length && <p>No transactions found.</p>}
            {filtered.slice(0, overview ? 5 : undefined).map((r) => (
              <div className="row" key={r.ref}>
                <i>{r.delta > 0 ? <ArrowDownLeft /> : <ArrowUpRight />}</i>
                <div>
                  <strong>{r.name}</strong>
                  <p>
                    {day(r.at)} ·{" "}
                    {r.peer === 1001
                      ? r.delta > 0
                        ? "Deposit"
                        : "Withdrawal"
                      : "VX " + r.peer}
                  </p>
                  {!overview && (
                    <small>
                      {r.at} · {r.ref}
                    </small>
                  )}
                </div>
                <div className="ml-auto text-right">
                  <strong className={r.delta > 0 ? "green" : ""}>
                    {r.delta > 0 ? "+" : ""}
                    {money(r.delta)}
                  </strong>
                  {!overview && <p>Bal. {money(r.running)}</p>}
                </div>
              </div>
            ))}
          </section>
        )}
        {page === "Security" && (
          <section>
            <h3>{staff ? "All payment alerts" : "My payment alerts"}</h3>
            {!alerts.length && <p>No alerts</p>}
            {alerts.map((r) => (
              <div className="row" key={r.ref}>
                <div>
                  {r.reason}
                  <p>
                    {day(r.at)} · {r.src} → {r.dst} · PKR {money(r.amount)}
                  </p>
                  <small>{r.ref}</small>
                </div>
                {r.reviewed_by ? (
                  "Reviewed"
                ) : staff ? (
                  <button
                    className="primary"
                    onClick={() => manage({ ref: r.ref })}
                  >
                    Mark reviewed
                  </button>
                ) : (
                  "Pending"
                )}
              </div>
            ))}
          </section>
        )}
        {page === "Customers" && (
          <section>
            {accounts.map((x) => (
              <div className="row" key={x.id}>
                <div>
                  {x.name} · {x.id}
                  <p>
                    {x.frozen ? "Frozen" : "Active"} · PKR {money(x.balance)}
                  </p>
                </div>
                {admin && (
                  <button
                    className="ml-auto"
                    onClick={() => manage({ id: x.id, freeze: !x.frozen })}
                  >
                    {x.frozen ? "Unfreeze" : "Freeze"}
                  </button>
                )}
              </div>
            ))}
          </section>
        )}
        {page === "Audit log" && (
          <section>
            {audit.map((r) => (
              <div className="row" key={r.id}>
                <div>
                  {r.event}
                  <p>
                    {r.at} · Actor {r.actor}
                  </p>
                </div>
              </div>
            ))}
          </section>
        )}
        {page === "Database lab" && (
          <section>
            <h3>Index experiment</h3>
            <p>
              Compare the same lookup on 100,000 temporary records before and
              after adding a B-tree index.
            </p>
            <button
              className="primary my-4"
              disabled={busy}
              onClick={() => run(async () => result(await api("api/lab", {})))}
            >
              Run EXPLAIN ANALYZE
            </button>
            {lab &&
              Object.entries(lab).map(([k, v]) => (
                <div key={k}>
                  <h3 className="capitalize">{k}</h3>
                  <pre>{v}</pre>
                </div>
              ))}
          </section>
        )}
      </main>
      {kind && (
        <div className="overlay">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const b = Object.fromEntries(new FormData(e.target));
              run(async () => {
                await api("api/pay", { ...b, kind, ref: crypto.randomUUID() });
                pay("");
                await load();
              });
            }}
          >
            <h2>{kind}</h2>
            <p>Simulation · VX {id}</p>
            {kind === "Transfer" && (
              <label>
                Destination ID
                <input name="to" required placeholder="1003" pattern="[0-9]+" />
              </label>
            )}
            <label>
              Amount in PKR
              <input
                autoFocus
                name="amount"
                type="number"
                step=".01"
                min=".01"
                required
              />
            </label>
            {notice}
            <button disabled={busy} className="primary mt-4 w-full">
              Confirm {kind.toLowerCase()}
            </button>
            <button
              disabled={busy}
              type="button"
              className="w-full"
              onClick={() => {
                pay("");
                error("");
              }}
            >
              Cancel
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
