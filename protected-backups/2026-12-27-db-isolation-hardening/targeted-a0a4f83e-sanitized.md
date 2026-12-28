# Sanitized Targeted Database Validation Evidence

Run ID: `a0a4f83e-6132-418f-b26f-4acdab63eab7`

- Scope: isolated account-deletion parent and all of its subtests, not the complete integrated suite.
- Test process: exit 1; 13 reported tests, 11 passed, 2 failed, 0 skipped, 0 cancelled; duration 45601.7184 ms.
- Failed leaf: `mocked provider timeout retries after restart and preserves audit/financial records`, `tests/accountDeletionDatabase.test.mjs:388`; duration 2139.2206 ms.
- Assertion at `tests/accountDeletionDatabase.test.mjs:451`: expected delete count 2 and revoke count 2; actual delete count 1 and revoke count 2.
- The enclosing `isolated PostgreSQL deletion saga, recovery, and multi-process enforcement` parent also failed with `subtestsFailed`; parent duration 25452.4938 ms. This is not a second independent leaf failure.
- The real authentication middleware test, stale-worker ownership test, and synchronized two-worker test passed in this run. The two-worker test duration was 1144.2588 ms.
- The test stage exited 1 rather than timing out. Post-test lint and web build stages in this runner were not reached.
- `pg_ctl-stop-request` exited 0 at 03:39:15.512 UTC. Independent owned shutdown verification timed out after 120000 ms, and the runner exited 1.

Sanitized PostgreSQL lifecycle:

```text
2026-12-27 20:37:36.075 MST [12328] listening on IPv4 address 127.0.0.1, port 5433
2026-12-27 20:37:36.430 MST [12328] database system is ready to accept connections
2026-12-27 20:39:15.494 MST [12328] received fast shutdown request
2026-12-27 20:39:15.774 MST [12712] checkpoint starting: shutdown fast
2026-12-27 20:41:17.223 MST [12712] checkpoint complete; sync=119.625 s; total=121.523 s
2026-12-27 20:41:20.047 MST [12328] database system is shut down
```

Resource sampling during the session: 55 samples; available RAM 2403-2864 MiB; maximum commit 9.22 GiB; maximum pages input 570.2/sec and output 0/sec; maximum disk queue length 13.73; maximum total CPU 82.8%; maximum concurrent Node processes 4; maximum aggregate Node CPU 95%; maximum aggregate Node private working set 119.1 MiB. Sampling adds overhead and does not prove a cause.

The structured test and lifecycle records are retained under `.tarawa-run-evidence/a0a4f83e-6132-418f-b26f-4acdab63eab7/`. Recorded runner PID 784 and postmaster PID 12328 were absent and port 5433 was closed before manual ownership-verified cleanup.