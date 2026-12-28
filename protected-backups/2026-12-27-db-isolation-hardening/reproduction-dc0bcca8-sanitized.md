# Sanitized Account Deletion Reproduction Evidence

Run ID: `dc0bcca8-9346-49db-8eba-37fd79f90332`
Scope: `tests/accountDeletionDatabase.test.mjs`, parent test and its subtests, original order.

PostgreSQL startup and all four schema stages completed. Targeted results:

```text
FAIL real auth middleware rejects a custom session after deletion is requested (1361.8413ms)
PASS ownership, stale authentication, and failed DB connection fail closed (249.3623ms)
PASS idempotency, pending access denial, and session revocation are durable (458.9889ms)
PASS two separate request processes create one durable job (1328.4401ms)
PASS active rides and unsettled payouts require review and create no job (576.3404ms)
PASS ambiguous cross-project identities and approval history require review (276.6617ms)
PASS request transaction interruption rolls back job, account lock, and audit event (291.0153ms)
PASS permanent mocked provider failure keeps account denied with recovery evidence (303.4017ms)
PASS rollback refuses to remove a pending deletion job or its audit state (567.9282ms)
PASS mocked provider timeout retries after restart and preserves audit/financial records (1566.9388ms)
PASS two separate worker processes claim one job and call only the mocked provider (1185.1583ms)
FAIL isolated PostgreSQL deletion saga, recovery, and multi-process enforcement (8822.9022ms)
tests 12; pass 10; fail 2; cancelled 0; skipped 0; duration_ms 9296.2465
```

The first failure occurred third, after the two initial passes listed above.

```text
test at tests\accountDeletionDatabase.test.mjs:195:15
Error: Synthetic database isolation rejected configuration: DATABASE_URL differs from the approved isolated URL.
    at failClosed (src\lib\databaseIsolation.ts:36:9)
    at assertSyntheticDatabaseTarget (src\lib\databaseIsolation.ts:69:56)
    at src\db\index.ts:13:3
```

The parent failure accompanies its failing child. A separate local Node test-runner experiment confirmed that failed children and their parent contribute separately to the failure count. The two-worker failure in the earlier full run was not reproduced here.

Cleanup initially failed because `pg_ctl-stop` exceeded its 30000 ms limit. Sanitized PostgreSQL lifecycle evidence:

```text
2026-12-27 19:08:13.889 MST [5488] listening on IPv4 address 127.0.0.1, port 5433
2026-12-27 19:08:14.242 MST [5488] database system is ready to accept connections
2026-12-27 19:08:50.509 MST [5488] received fast shutdown request
2026-12-27 19:08:50.634 MST [10212] checkpoint starting: shutdown fast
2026-12-27 19:10:14.170 MST [10212] checkpoint complete; sync=81.834 s; total=83.576 s
2026-12-27 19:10:16.572 MST [5488] database system is shut down
```

Recorded runner PID 11292 and cluster PIDs 5488 and 10212 were absent; port 5433 was closed before manual ownership-verified cleanup. The original PostgreSQL service remained running.