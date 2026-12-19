const { randomUUID } = require("node:crypto"),
  assert = require("node:assert/strict");
const schema = "test_" + randomUUID().replaceAll("-", "");
process.env.PGOPTIONS = "-c search_path=" + schema;
const { db, app, init } = require("./server");
const q = (sql, params) => db.query(sql, params).then((r) => r.rows);
async function test() {
  await q("create schema " + schema);
  let server;
  try {
    await init();
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    async function api(path, token, body, status = 200) {
      const r = await fetch(
        "http://127.0.0.1:" + server.address().port + "/" + path,
        {
          method: body ? "POST" : "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      const d = await r.json();
      assert.equal(r.status, status, JSON.stringify(d).slice(0, 150));
      return d;
    }
    const login = async (name) =>
      (
        await api("auth", "", {
          email: name + "@vaultx.test",
          password: "VaultX!2026",
        })
      ).token;
    const customer = await login("suleman"),
      admin = await login("admin"),
      staff = await login("staff");
    await api("api/data", "bad", null, 401);
    const fresh = (
      await api("auth", "", {
        register: true,
        name: "Test User",
        email: "new@example.com",
        password: "password1",
      })
    ).token;
    assert.equal(
      (await api("api/data?id=1003", fresh)).accounts[0].balance,
      "0.00",
    );
    const pay = (kind, amount, to, ref = randomUUID(), status = 200) =>
      api("api/pay", customer, { kind, amount, to, ref }, status);
    const balances = () => q("select id,balance from accounts order by id");
    const original = await balances();
    await assert.rejects(
      q("call move_money(1002,1002,1003,5000,$1,true)", [randomUUID()]),
      /Injected failure/,
    );
    assert.deepEqual(await balances(), original);
    console.log("PASS rollback after debit", original);
    const ref = randomUUID();
    await pay("Transfer", 5000, 1003, ref);
    await pay("Transfer", 5000, 1003, ref, 400);
    const moved = await balances();
    assert.equal(+moved[1].balance, +original[1].balance - 5000);
    assert.equal(+moved[2].balance, +original[2].balance + 5000);
    await pay("Deposit", 50000);
    await pay("Withdraw", 1);
    const d = await api("api/data?id=1003", customer);
    assert.equal(d.id, 1002);
    assert.equal(d.accounts.length, 1);
    assert.ok(d.alerts.length >= 2);
    await api("api/manage", staff, { ref: d.alerts[0].ref });
    await api("api/manage", staff, { id: 1002, freeze: true }, 400);
    await api("api/manage", admin, { id: 1002, freeze: true });
    await pay("Withdraw", 1, null, undefined, 400);
    await api("api/manage", admin, { id: 1002, freeze: false });
    await api("api/lab", customer, {}, 400);
    const plans = await api("api/lab", admin, {});
    console.log(
      "PASS authentication, registration, permissions, payments, duplicate rejection, alerts, freeze and plans",
      plans,
    );
    const amount = Number((await balances())[1].balance) - 100;
    const c1 = await db.connect(),
      c2 = await db.connect();
    try {
      await c1.query("begin");
      const sql = "call move_money(1002,1002,1001,$1,$2)";
      await c1.query(sql, [amount, randomUUID()]);
      const other = assert.rejects(
        c2.query(sql, [amount, randomUUID()]),
        /Insufficient funds/,
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      const blocked = (
        await q("select cardinality(pg_blocking_pids($1)) n", [c2.processID])
      )[0].n;
      await c1.query("commit");
      await other;
      assert.ok(blocked > 0);
    } finally {
      await c1.query("rollback");
      c1.release();
      c2.release();
    }
    assert.equal((await balances())[1].balance, "100.00");
    assert.deepEqual(
      await q("select * from summary where balance<>ledger"),
      [],
    );
    assert.deepEqual(
      await q(
        "select ref from entries group by ref having sum(delta)<>0 or count(*)<>2",
      ),
      [],
    );
    console.log(
      "PASS two concurrent withdrawals, one blocked then rejected, PKR 100 left. Ledger reconciled.",
    );
  } finally {
    server?.close();
    await q("drop schema " + schema + " cascade");
  }
}
test()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.end());
