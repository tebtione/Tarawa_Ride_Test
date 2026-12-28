import { spawn } from 'node:child_process';

export function runSynchronizedWorkers({ command = process.execPath, args, environment, timeoutMs = 30000 }) {
  return new Promise((resolve, reject) => {
    const children = [0, 1].map((index) => spawn(command, args, {
      cwd: process.cwd(),
      env: { ...process.env, ...environment, ACCOUNT_DELETION_BARRIER_WORKER_INDEX: String(index) },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      windowsHide: true,
    }));
    const outputs = ['', ''];
    const diagnostics = ['', ''];
    const results = [null, null];
    const ready = new Set();
    const closed = new Set();
    let claimant = null;
    let idleWorker = null;
    let released = false;
    let failure;

    function fail(message) {
      if (failure) return;
      failure = new Error(message);
      for (const child of children) {
        if (child.exitCode === null && child.signalCode === null) child.kill();
      }
    }

    function releaseClaimant() {
      if (released || claimant === null || idleWorker === null) return;
      if (claimant === idleWorker) return fail('A worker cannot both claim and observe the job as unavailable.');
      released = true;
      children[claimant].send({ type: 'continue' });
    }

    const timer = setTimeout(() => fail('Synchronized worker barrier timed out.'), timeoutMs);
    for (const [index, child] of children.entries()) {
      child.stdout.setEncoding('utf8').on('data', (chunk) => { outputs[index] += chunk; });
      child.stderr.setEncoding('utf8').on('data', (chunk) => { diagnostics[index] = (diagnostics[index] + chunk).slice(0, 300); });
      child.once('error', () => fail('A synchronized synthetic worker could not start.'));
      child.on('message', (message) => {
        if (!message || typeof message !== 'object') return fail('Malformed synthetic worker barrier message.');
        if (message.type === 'ready') {
          if (ready.has(index)) return fail('Duplicate synthetic worker readiness message.');
          ready.add(index);
          if (ready.size === 2) for (const worker of children) worker.send({ type: 'start' });
        } else if (message.type === 'claimed') {
          if (ready.size !== 2 || claimant !== null) return fail('Conflicting synthetic worker claims.');
          claimant = index;
          releaseClaimant();
        } else if (message.type === 'idle') {
          if (ready.size !== 2 || idleWorker !== null) return fail('Conflicting synthetic worker idle results.');
          idleWorker = index;
          releaseClaimant();
        } else fail('Unexpected synthetic worker barrier message.');
      });
      child.once('close', (code) => {
        closed.add(index);
        if (code !== 0) {
          const category = diagnostics[index].match(/type=(Error|TypeError|RangeError|error|unknown) code=([A-Z0-9_]{1,25}|unknown)/);
          fail(`Synthetic synchronized worker exited with ${code ?? 'a signal'}${category ? ` (type=${category[1]} code=${category[2]})` : ''}.`);
        }
        if (code === 0) {
          try { results[index] = JSON.parse(outputs[index]); }
          catch { fail('Synthetic synchronized worker returned malformed output.'); }
        }
        if (closed.size !== children.length) return;
        clearTimeout(timer);
        if (failure) return reject(failure);
        if (!released) return reject(new Error('Synthetic worker barrier did not verify a competing claim.'));
        resolve(results);
      });
    }
  });
}