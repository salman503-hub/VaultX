-- Run these read-only queries in the vaultx database.
SELECT * FROM summary;
-- A reconciled ledger returns zero rows for each of the next two queries.
SELECT * FROM summary WHERE balance <> ledger;
SELECT ref FROM entries GROUP BY ref HAVING count(*)<>2 OR sum(delta)<>0;
-- Show the physical monthly partitions used.
SELECT tableoid::regclass AS partition_name, count(*) FROM entries GROUP BY 1;
-- Rank customer outflows by month, excluding the cash desk.
WITH totals AS (
 SELECT date_trunc('month',at) AS month, account, -sum(delta) AS outgoing
 FROM entries WHERE delta<0 AND account<>1001 GROUP BY 1,2
)
SELECT *,dense_rank() OVER(PARTITION BY month ORDER BY outgoing DESC) AS position
FROM totals ORDER BY month DESC,position;
SELECT * FROM statement WHERE account=1002 ORDER BY at DESC,ref DESC LIMIT 10;
