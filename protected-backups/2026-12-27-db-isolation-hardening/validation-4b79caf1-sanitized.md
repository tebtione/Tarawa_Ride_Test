# Sanitized Account Deletion Validation Evidence

Run ID: `4b79caf1-38fc-480e-a3a2-2b759349ac62`
Scope: `tests/accountDeletionDatabase.test.mjs`, parent test and all subtests, original order.

```text
PASS ownership, stale authentication, and failed DB connection fail closed (244.4875ms)
PASS idempotency, pending access denial, and session revocation are durable (831.9151ms)
PASS real auth middleware rejects a custom session after deletion is requested (7935.035ms)
PASS two separate request processes create one durable job (943.4377ms)
PASS active rides and unsettled payouts require review and create no job (826.6559ms)
PASS ambiguous cross-project identities and approval history require review (266.8764ms)
PASS request transaction interruption rolls back job, account lock, and audit event (554.7955ms)
PASS permanent mocked provider failure keeps account denied with recovery evidence (559.508ms)
PASS rollback refuses to remove a pending deletion job or its audit state (305.3667ms)
PASS mocked provider timeout retries after restart and preserves audit/financial records (1061.4619ms)
PASS two separate worker processes claim one job and call only the mocked provider (1363.4014ms)
PASS isolated PostgreSQL deletion saga, recovery, and multi-process enforcement (15281.5586ms)
tests 12; pass 12; fail 0; cancelled 0; skipped 0; duration_ms 41356.9461
```

The targeted test command exited 0. Lint and production and offline web builds also exited 0. The runner explicitly skipped the Android build; its later generic statement that Android builds passed is incorrect.

The overall runner exited 1 because `pg_ctl-stop` exceeded 30000 ms and left the workspace and lock behind. PostgreSQL later completed a clean shutdown:

```text
2026-12-27 19:21:41.061 MST [10640] listening on IPv4 address 127.0.0.1, port 5433
2026-12-27 19:21:41.438 MST [10640] database system is ready to accept connections
2026-12-27 19:23:41.371 MST [10640] received fast shutdown request
2026-12-27 19:23:41.877 MST [2644] checkpoint starting: shutdown fast
2026-12-27 19:25:02.414 MST [2644] checkpoint complete; sync=76.596 s; total=80.652 s
2026-12-27 19:25:04.247 MST [10640] database system is shut down
```

The post-validation worker pass does not establish the root cause or resolution of the original intermittent worker failure. A full integrated regression was not executed.