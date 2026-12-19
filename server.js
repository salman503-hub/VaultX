const express = require("express"),
  jwt = require("jsonwebtoken"),
  crypto = require("node:crypto"),
  fs = require("node:fs"),
  { Pool } = require("pg"),
  scrypt = require("node:util").promisify(crypto.scrypt);
const app = express(),
  db = new Pool({
    connectionString: process.env.DATABASE_URL || "postgres://localhost/vaultx",
  });
const key = crypto.randomBytes(48),
  uuid = crypto.randomUUID;
const hash = async (pass, salt = uuid()) =>
  salt + ":" + (await scrypt(pass, salt, 64)).toString("hex");
async function tx(fn) {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
async function init() {
  await tx(async (c) => {
    if ((await c.query("select to_regclass('people') t")).rows[0].t) return;
    await c.query(fs.readFileSync("schema.sql", "utf8"));
    for (const [name, user, role] of [
      ["Cash desk", "cash", "system"],
      ["Muhammad Suleman", "suleman", "customer"],
      ["Sara Khan", "sara", "customer"],
      ["Omar Ali", "omar", "customer"],
      ["Ayesha Noor", "admin", "admin"],
      ["Ali Raza", "staff", "employee"],
    ]) {
      const { id } = (
        await c.query(
          "insert into people(name,email,role,hash) values($1,$2,$3,$4) returning id",
          [name, user + "@vaultx.test", role, await hash("VaultX!2026")],
        )
      ).rows[0];
      if (id <= 1004)
        await c.query("insert into accounts(id) values($1)", [id]);
    }
    // Seed historical payments in chronological order. The trigger creates the journal.
    for (let i = 30; i >= 0; i--) {
      const [s, d, n] =
        i === 30
          ? [1001, 1002, 125000]
          : i % 5 === 0
            ? [1001, 1002, 15000 + i * 110]
            : i % 3 === 0
              ? [1002, 1001, 2000 + i * 31]
              : [1002, 1003 + (i % 2), 850 + i * 84];
      await c.query(
        "insert into payments values($1,1002,$2,$3,$4,now()-$5::int*interval '1 day')",
        [uuid(), s, d, n, i],
      );
    }
    await c.query(
      "update accounts a set balance=s.ledger from summary s where s.id=a.id",
    );
  });
}
function check(ok, message = "Check the form fields") {
  if (!ok) throw Object.assign(Error(message), { safe: true });
}
app.use(express.json({ limit: "8kb" }), express.static("public"));
app.post("/auth", async ({ body: b }, res) => {
  const email = String(b.email).trim().toLowerCase();
  check(
    /^\S+@\S+\.\S+$/.test(email) &&
      email.length <= 128 &&
      typeof b.password === "string" &&
      b.password.length >= 8,
  );
  let id;
  if (b.register) {
    const name = String(b.name || "").trim();
    check(name.length >= 2 && name.length <= 60);
    id = await tx(async (c) => {
      const row = (
        await c.query(
          "insert into people(name,email,hash) values($1,$2,$3) returning id",
          [name, email, await hash(b.password)],
        )
      ).rows[0];
      await c.query("insert into accounts(id) values($1)", [row.id]);
      return row.id;
    });
  } else {
    const p = (
      await db.query("select * from people where email=$1 and role<>'system'", [
        email,
      ])
    ).rows[0];
    check(
      p &&
        crypto.timingSafeEqual(
          Buffer.from(p.hash),
          Buffer.from(await hash(b.password, p.hash.split(":")[0])),
        ),
      "Invalid credentials",
    );
    id = p.id;
  }
  res.json({ token: jwt.sign({ id }, key, { expiresIn: "4h" }) });
});
app.use("/api", async (req, res, next) => {
  let id;
  try {
    id = jwt.verify(req.headers.authorization?.slice(7), key).id;
  } catch {
    return res.status(401).json({ error: "Please sign in" });
  }
  req.user = (
    await db.query("select id,name,role from people where id=$1", [id])
  ).rows[0];
  if (!req.user) return res.sendStatus(401);
  next();
});
app.get("/api/data", async ({ user: u, query }, res) => {
  const staff = u.role !== "customer",
    id = staff ? Number(query.id || 1002) : u.id;
  check(Number.isInteger(id) && id > 1001);
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
  const accounts = await rows(
    "select * from summary where id>1001 and ($1 or id=$2) order by id",
    [staff, id],
  );
  const history = await rows(
    "select s.*,p.name,a.reason,a.reviewed_by from statement s join people p on p.id=s.peer left join alerts a using(ref) where account=$1 order by at desc,ref desc",
    [id],
  );
  const alerts = await rows(
    "select a.*,p.src,p.dst,p.amount,p.at from alerts a join payments p using(ref) where $1 or src=$2 or dst=$2 order by at desc",
    [staff, id],
  );
  const audit = staff
    ? await rows("select * from audit order by id desc limit 100")
    : [];
  res.json({ u, accounts, history, alerts, audit, id });
});
app.post("/api/pay", async ({ user: u, body: b }, res) => {
  check(
    u.role === "customer" &&
      ["Transfer", "Deposit", "Withdraw"].includes(b.kind),
  );
  check(
    /^\d{1,12}(\.\d{1,2})?$/.test(b.amount) && +b.amount > 0,
    "Enter a positive PKR amount",
  );
  const d =
    b.kind === "Transfer" ? Number(b.to) : b.kind === "Deposit" ? u.id : 1001;
  check(
    Number.isInteger(d) &&
      d > (b.kind === "Transfer" ? 1001 : 1000) &&
      d <= 2147483647,
    "Check destination ID",
  );
  await db.query("call move_money($1,$2,$3,$4,$5)", [
    u.id,
    b.kind === "Deposit" ? 1001 : u.id,
    d,
    b.amount,
    b.ref,
  ]);
  res.json({ ok: true });
});
app.post("/api/manage", async ({ user: u, body: b }, res) => {
  check(u.role !== "customer", "Staff only");
  await tx(async (c) => {
    let event;
    if (b.ref) {
      check(
        (
          await c.query(
            "update alerts set reviewed_by=$1 where ref=$2 and reviewed_by is null",
            [u.id, b.ref],
          )
        ).rowCount,
        "Already reviewed",
      );
      event = "Reviewed " + b.ref;
    } else {
      check(
        u.role === "admin" &&
          Number.isInteger(b.id) &&
          b.id > 1001 &&
          typeof b.freeze === "boolean",
        "Admin only",
      );
      check(
        (
          await c.query("update accounts set frozen=$1 where id=$2", [
            b.freeze,
            b.id,
          ])
        ).rowCount,
      );
      event = (b.freeze ? "Froze " : "Unfroze ") + b.id;
    }
    await c.query("insert into audit(actor,event) values($1,$2)", [
      u.id,
      event,
    ]);
  });
  res.json({ ok: true });
});
app.post("/api/lab", async ({ user: u }, res) => {
  check(u.role === "admin", "Admin only");
  res.json(
    await tx(async (c) => {
      const q = (sql) => c.query(sql);
      await q(
        "create temp table bench on commit drop as select i id, i%10000 account from generate_series(1,100000) i",
      );
      await q("analyze bench");
      const plan = async () =>
        (
          await q(
            "explain (analyze,buffers) select * from bench where account=1002",
          )
        ).rows
          .map((r) => r["QUERY PLAN"])
          .join("\n");
      const before = await plan();
      await q("create index on bench(account)");
      return { before, after: await plan() };
    }),
  );
});
app.use((e, req, res, next) => {
  const msg =
    e.safe || e.code === "P0001"
      ? e.message
      : e.code === "23505"
        ? "Duplicate email or payment reference"
        : "Request failed";
  if (msg === "Request failed") console.error(e.message);
  res.status(400).json({ error: msg });
});
if (require.main === module)
  init().then(() =>
    app.listen(3000, process.env.HOST || "127.0.0.1", () =>
      console.log("VaultX http://localhost:3000"),
    ),
  );
module.exports = { db, init, app };
