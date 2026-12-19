CREATE TABLE people (
 id int generated always as identity(start with 1001) primary key,
 name text not null, email text unique not null, hash text not null,
 role text not null default 'customer' check(role in ('customer','employee','admin','system'))
);
CREATE TABLE accounts (
 id int primary key references people, balance numeric(18,2) not null default 0,
 frozen boolean not null default false, check(id=1001 or balance>=0)
);
CREATE TABLE payments (
 ref uuid primary key, actor int references people not null,
 src int references accounts not null, dst int references accounts not null,
 amount numeric(14,2) not null check(amount>0), at timestamptz default clock_timestamp() not null,
 check(src<>dst)
);
CREATE INDEX outgoing ON payments(src,at desc);
CREATE INDEX incoming ON payments(dst,at desc);
CREATE TABLE entries (
 ref uuid references payments, account int references accounts, delta numeric(14,2) not null,
 at timestamptz not null, primary key(account,at,ref)
) PARTITION BY RANGE(at);
DO $$
DECLARE d date;
BEGIN
 FOR i IN -2..2 LOOP
 d:=date_trunc('month',now())+i*interval '1 month';
 EXECUTE format('CREATE TABLE entries_%s PARTITION OF entries FOR VALUES FROM (%L) TO (%L)',to_char(d,'YYYYMM'),d,d+interval '1 month');
 END LOOP;
END $$;
CREATE TABLE entries_other PARTITION OF entries DEFAULT;
CREATE TABLE alerts(ref uuid primary key references payments,reason text not null, reviewed_by int references people);
CREATE TABLE audit(id bigint generated always as identity primary key, actor int references people, event text, at timestamptz default clock_timestamp());
CREATE FUNCTION record_payment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO entries VALUES(new.ref,new.src,-new.amount,new.at),(new.ref,new.dst,new.amount,new.at);
 INSERT INTO audit(actor,event) VALUES(new.actor,'Posted '||new.ref);
 IF new.amount>=50000 THEN
 INSERT INTO alerts VALUES(new.ref,'Large payment ≥ PKR 50,000');
 ELSIF new.src<>1001 AND (SELECT count(*) FROM payments WHERE src=new.src AND at>=new.at-interval '1 minute')>=3 THEN
 INSERT INTO alerts VALUES(new.ref,'3+ outgoing payments in one minute');
 END IF;
 RETURN new;
END $$;
CREATE TRIGGER post AFTER INSERT ON payments FOR EACH ROW EXECUTE FUNCTION record_payment();

CREATE PROCEDURE move_money(who int,s int,d int,n numeric,r uuid,simulate_failure boolean default false)
LANGUAGE plpgsql AS $$
BEGIN
 IF s=d OR n<=0 OR n<>round(n,2) OR n>999999999999 THEN RAISE EXCEPTION 'Invalid amount or destination'; END IF;
 IF NOT EXISTS(SELECT FROM people WHERE id=who AND role='customer' AND (who=s OR (s=1001 AND who=d))) THEN RAISE EXCEPTION 'Access denied'; END IF;
 -- Acquire both locks in a consistent order, then read current balances.
 PERFORM id FROM accounts WHERE id IN(s,d) ORDER BY id FOR UPDATE;
 IF (SELECT count(*) FROM accounts WHERE id IN(s,d))<>2 THEN RAISE EXCEPTION 'Account not found'; END IF;
 IF EXISTS(SELECT FROM accounts WHERE id IN(s,d) AND frozen) THEN RAISE EXCEPTION 'Account frozen'; END IF;
 IF s<>1001 AND (SELECT balance FROM accounts WHERE id=s)<n THEN RAISE EXCEPTION 'Insufficient funds'; END IF;
 UPDATE accounts SET balance=balance-n WHERE id=s;
 IF simulate_failure THEN RAISE EXCEPTION 'Injected failure after debit'; END IF;
 UPDATE accounts SET balance=balance+n WHERE id=d;
 INSERT INTO payments(ref,actor,src,dst,amount) VALUES(r,who,s,d,n);
END $$;
CREATE VIEW summary AS
 SELECT a.id,p.name,a.balance,a.frozen,coalesce(sum(e.delta),0) ledger
 FROM accounts a JOIN people p USING(id) LEFT JOIN entries e ON e.account=a.id
 GROUP BY a.id,p.name;
CREATE VIEW statement AS
 SELECT e.*,CASE WHEN e.delta>0 THEN p.src ELSE p.dst END peer,
 sum(delta) OVER(PARTITION BY account ORDER BY e.at,e.ref) running
 FROM entries e JOIN payments p USING(ref);
