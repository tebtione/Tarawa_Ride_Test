import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  resolveIndependentWorkspace,
  writeOwnershipRecord,
  verifyOwnershipRecord,
  cleanupOwnedRun,
} from './run-isolated-regression.mjs';

const runId = randomUUID();
const root = resolveIndependentWorkspace(runId);
await fs.mkdir(path.dirname(root), { recursive: true });
await fs.mkdir(root, { recursive: false });
await writeOwnershipRecord(root, runId);
if (await verifyOwnershipRecord(root, runId) !== true) throw new Error('ownership verify failed');
await fs.writeFile(path.join(root, 'data'), 'synthetic-only', 'utf8');
await cleanupOwnedRun({
  root,
  runId,
  dataDirectory: path.join(root, 'data'),
  clusterStarted: false,
  stopCluster: async () => {},
});
process.stdout.write(`[independent-workspace-smoke run=${runId} status=PASS]\n`);
