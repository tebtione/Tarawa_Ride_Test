# Suspected Isolated Runner Stall Diagnostic

UTC snapshot: 2026-12-27T23:10:35.7670925Z

## Ownership and process evidence

- Existing runner: PID 12700, executable `C:\Program Files\nodejs\node.exe`, command `node scripts/run-isolated-regression.mjs`
- Parent chain: npm PID 2952 -> cmd PID 7920 -> Node PID 12700
- Temporary PostgreSQL postmaster: PID 11108, executable `C:\Program Files\PostgreSQL\19\bin\postgres.exe`
- Postmaster data directory: `C:\Users\tebak\AppData\Local\Temp\TarawaRideSynthetic-880aba77-c5a1-4c0d-8800-f33e67e8f97c\data`
- Listener: 127.0.0.1:5433, owned by PID 11108
- Original PostgreSQL service: 5432, listener owned by separate PID 4848
- Run directory ownership marker: `880aba77-c5a1-4c0d-8800-f33e67e8f97c`
- Run directory and marker match the runner's run identifier.
- The run directory is a normal directory, not a junction or reparse point.
- No unexpected direct runner descendants were visible beyond cmd/npm/postgreSQL children from the established chain.

## Sanitized PostgreSQL log

```text
2026-12-27 15:54:36.376 MST [11108] LOG: starting PostgreSQL 19.0 on x86_64-windows, compiled by msvc-19.44.35230, 64-bit
2026-12-27 15:54:36.378 MST [11108] LOG: listening on IPv4 address "127.0.0.1", port 5433
2026-12-27 15:54:36.739 MST [11964] LOG: database system was shut down at 2026-12-27 15:54:10 MST
2026-12-27 15:54:36.774 MST [11108] LOG: database system is ready to accept connections
2026-12-27 15:59:36.878 MST [10720] LOG: checkpoint starting: time
2026-12-27 15:59:39.363 MST [10720] LOG: checkpoint complete: time: wrote 20 buffers (0.1%), wrote 3 SLRU buffers; 0 WAL file(s) added, 0 removed, 0 recycled; write=2.138 s, sync=0.218 s, total=2.494 s; sync=0.218 s, distance=146 kB, estimate=146 kB
```

No credential, connection string, or database data is included.

## Source hashes before recovery

- `scripts/run-isolated-regression.mjs`: 2C68BC35E2DB3402E9F7B10EA30F4C3D38748AD67BAADE172BA46681CB8E6093
- `src/lib/databaseIsolation.ts`: 322755CFB9A806741731057840EC41EBE4A8222B0477AC73FF82489C6B32E500
- `src/db/index.ts`: 1B3028727BF422E3E1DEA2384FF90410CB2036B63C85F435ACA3691F9EC68BC3
- `src/db/drizzle.config.ts`: BE27E7BDA4E48D9D8BFB1E5740C675013F5A10D97ACC9C4D50BFE534D1224D12
- `tests/databaseIsolationNegative.test.mjs`: E0DC7519344A899E159CB3F4B7D9369B403A3D0DE83DCF53FBB7FCB1D6C48909
- `package.json`: 919B2426F1B3E40AE41718CFEC65E5B2343FD0E52C20AA39CDD14C787AA00AF2
- Existing APK: F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6

## Incomplete evidence

The original stall execution stage remains unconfirmed. No schema or test/build log artifacts were present. PostgreSQL readiness completed normally. The lack of a child subprocess and no 5433 TCP session indicate setup/test work was not producing observable child or network activity at the last snapshot, but those observations do not prove a specific root cause.
