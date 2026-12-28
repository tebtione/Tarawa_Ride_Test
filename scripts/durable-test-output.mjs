import { closeSync, fsyncSync, openSync, readFileSync, writeSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { sanitizeEvidenceText } from './synthetic-test-reporter.mjs';

export function inspectDurableTestOutput(filePath, { runId, stage }) {
  const text = readFileSync(filePath, 'utf8');
  if (!text.endsWith('\n')) return { complete: false, processSucceeded: false, records: [] };
  let records;
  try { records = text.trim().split(/\r?\n/).map((line) => JSON.parse(line)); }
  catch { return { complete: false, processSucceeded: false, records: [] }; }
  if (records[0]?.type !== 'started' || records.some((record) => record.runId !== runId || record.stage !== stage)) {
    return { complete: false, processSucceeded: false, records: [] };
  }
  const last = records.at(-1);
  const complete = last?.type === 'finished' && last.outputComplete === true;
  return { complete, processSucceeded: complete && last.processSucceeded === true && last.exitCode === 0, records };
}

export function createDurableTestOutput(filePath, { runId, stage, maxLineLength = 16384 }) {
  const descriptor = openSync(filePath, 'wx', 0o600);
  const decoder = { stdout: new StringDecoder('utf8'), stderr: new StringDecoder('utf8') };
  const pending = { stdout: '', stderr: '' };
  let closed = false;
  let count = 0;

  function append(record) {
    const bytes = Buffer.from(`${JSON.stringify({ runId, stage, ...record })}\n`, 'utf8');
    let offset = 0;
    while (offset < bytes.length) {
      const written = writeSync(descriptor, bytes, offset, bytes.length - offset);
      if (written <= 0) throw new Error('Evidence journal write made no progress.');
      offset += written;
    }
    fsyncSync(descriptor);
    count += 1;
  }

  function writeText(stream, text, final = false) {
    pending[stream] += text;
    const lines = pending[stream].split(/\r?\n/);
    pending[stream] = final ? '' : lines.pop();
    if (final && lines.at(-1) === '') lines.pop();
    for (const line of lines) {
      if (line.length > maxLineLength) throw new Error('Evidence output line exceeded its bound.');
      append({ type: 'output', stream, text: sanitizeEvidenceText(line, maxLineLength) });
    }
    if (pending[stream].length > maxLineLength) throw new Error('Evidence output line exceeded its bound.');
  }

  try { append({ type: 'started', utc: new Date().toISOString() }); }
  catch (error) { closeSync(descriptor); throw error; }
  return {
    write(stream, chunk) {
      if (closed || !decoder[stream]) throw new Error('Evidence journal is unavailable.');
      writeText(stream, decoder[stream].write(chunk));
    },
    finish({ exitCode, signal, timedOut, outputIncomplete }) {
      if (closed) throw new Error('Evidence journal is already closed.');
      try {
        for (const stream of ['stdout', 'stderr']) writeText(stream, decoder[stream].end(), true);
        append({ type: 'finished', utc: new Date().toISOString(), exitCode, signal, timedOut, outputIncomplete, outputComplete: !timedOut && !outputIncomplete, processSucceeded: exitCode === 0 && !timedOut && !outputIncomplete });
      } finally {
        closeSync(descriptor);
        closed = true;
      }
      const { records } = inspectDurableTestOutput(filePath, { runId, stage });
      if (records.length !== count || records[0]?.type !== 'started' || records.at(-1)?.type !== 'finished' || records.some((record) => record.runId !== runId || record.stage !== stage)) {
        throw new Error('Evidence journal verification failed.');
      }
      return records.at(-1);
    },
    close() {
      if (!closed) {
        closeSync(descriptor);
        closed = true;
      }
    },
  };
}