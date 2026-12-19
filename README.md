# VaultX | Advanced DBMS mini project

**Muhammad Suleman** · Advanced Database Management Systems

A local banking simulation for a university demonstration. Use fictional data only. Deposits and withdrawals move simulated PKR between the customer and a cash desk. No external payment services are connected.

![Customer dashboard](Dashboard.png)

## Start on Windows

1. Extract the ZIP. Start Docker Desktop with Linux containers and wait for it to be ready.
2. Double-click Start-Windows.bat. The initial build downloads images and npm packages. Alternatively open a terminal in this folder and run the commands below.
3. Open http://localhost:3000 and sign in. The database is initialized once and survives restarts.

~~~sh
docker compose up -d --build
docker compose logs web
docker compose exec web npm test
~~~

Stop with `docker compose down`. Keep the named volume to keep your data. If port 3000 is occupied, change only the first 3000 in the compose port mapping and open the new port manually.

## Native alternative

Install Node.js 24 and PostgreSQL with a dedicated empty database called vaultx. Use a database owner with schema creation privileges. In PowerShell replace USER and PASSWORD with your PostgreSQL credentials, URL-encoding special characters.

~~~powershell
$env:DATABASE_URL="postgres://USER:PASSWORD@127.0.0.1:5432/vaultx"
npm ci
npm run build
npm test
npm start
~~~

Leave the terminal open. Open http://localhost:3000. If PowerShell blocks npm scripts use npm.cmd. Rebuild after editing app.jsx or style.css. Restarting the server expires sessions.

## Demo credentials

Use VaultX!2026 for every sample login.

| Email | Role | Access |
| --- | --- | --- |
| suleman@vaultx.test | Customer 1002 | Own statement, transfer, deposit, withdraw |
| sara@vaultx.test | Customer 1003 | Verify receipt in a separate browser |
| omar@vaultx.test | Customer 1004 | Additional recipient |
| staff@vaultx.test | Employee | View customers, review alerts, inspect audit |
| admin@vaultx.test | Administrator | Employee tools plus freeze controls and database lab |

## Five-minute presentation

1. Sign in as Suleman and transfer PKR 5,000 to 1003. Show both statements using separate sessions. The dashboard polls every five seconds. Reports provides a trend for 7 or 30 calendar days. The statement and CSV include all rows matching the search, independent of chart period. Statement timestamps are UTC.
2. Deposit PKR 50,000. Open Security. Large payments and three or more outgoing customer payments in a minute trigger review. These are simple flags, never proof of fraud.
3. Sign in as admin. Review the alert and freeze 1002 under Customers. Show the audit record and frozen actions, then unfreeze. Staff cannot freeze accounts.
4. Run Database lab. Compare scan type, rows filtered, buffers and execution time for 100,000 synthetic rows. The temporary table is dropped at commit. Times vary with caching and hardware.
5. Run npm test using the command for your installation. Tests create and remove a unique schema in the same database. Show the injected exception after debit, unchanged balances, and two separate connections competing for the same funds. The second is observed waiting via pg_blocking_pids and fails after the first commits. Verify the final PKR 100 and balanced journal. See Test-results.txt for an example run.

## Database design and viva notes

React, Tailwind, Lucide and Recharts render the client. Express verifies signed JWTs, reads the current role and calls PostgreSQL via parameterized pg queries. Passwords use salted scrypt. The browser sends a unique payment reference. Replaying the same reference violates a primary key and rolls back the payment.

- people stores identity and role. Each customer has one accounts row sharing its primary key. Employees have none. Cash desk 1001 is the only account allowed below zero.
- payments references one actor and two accounts. Every payment creates two entries via record_payment. An alert references at most one payment and optionally one reviewer. Audit events identify their actor.
- Identity, payments, reviews and journal facts are separated to avoid repeated customer details. Cached balance and copied journal timestamps are deliberate redundancies for locking and partition routing. Reconcile using summary. This is not a claim of full BCNF.
- move_money runs in one transaction. Atomicity follows from statement rollback. Checks and foreign keys enforce consistency alongside the posting logic. Ordered row locks serialize conflicting transfers under READ COMMITTED. PostgreSQL WAL provides durability under normal synchronous settings.
- entries uses five monthly range partitions around installation time plus a default partition. Future dates outside this window remain in the default partition. statement computes running balances with a window function. viva.sql demonstrates reconciliation, partition placement, CTEs and monthly ranking.

Run viva.sql from pgAdmin on a native database, or with Docker using the following commands.

~~~sh
docker compose cp viva.sql db:/tmp/viva.sql
docker compose exec db psql -U postgres -d vaultx -f /tmp/viva.sql
~~~

## Backup and recovery exercise

Run once with a fresh recovery database name. These commands restore a separate copy without overwriting the original. Use a different name on repeated runs. Keep the dump private.

~~~sh
docker compose exec db pg_dump -U postgres -Fc -f /tmp/vaultx.dump vaultx
docker compose cp db:/tmp/vaultx.dump ./vaultx.dump
docker compose exec db createdb -U postgres vx_recovery
docker compose exec db pg_restore -U postgres --exit-on-error -d vx_recovery /tmp/vaultx.dump
docker compose exec db psql -U postgres -d vx_recovery -c "SELECT * FROM summary WHERE balance <> ledger"
~~~

Expect zero mismatches. Compare row counts and balances against the original before making further changes.

## Scope and verification

Tested natively with Node 24, PostgreSQL 19 and Chromium. Docker configuration targets PostgreSQL 17. Docker startup, Windows launcher and dump/restore commands were not executed in the build environment. Roles are enforced at the API layer, with a shared database owner for local setup. Direct database access can bypass application controls. The demo includes public passwords, simplified identity checks, no production rate limiting and no hardened secret management. Keep it local. Never use real funds or personal information.

## Updating an existing classroom database

Fresh installations use suleman@vaultx.test. If account 1002 still uses the original demo login, run the following once in the vaultx Query Tool after verifying that 1002 is the original sample account. This keeps the password, balances and transaction history.

```sql
UPDATE people SET name = 'Muhammad Suleman', email = 'suleman@vaultx.test'
WHERE id = 1002 AND role = 'customer' AND email LIKE '%@vaultx.test'
AND NOT EXISTS (SELECT 1 FROM people WHERE email = 'suleman@vaultx.test');
```
