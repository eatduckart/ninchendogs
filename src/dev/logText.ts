/** Plain-text form of the log, for the Log tab's Copy button and bug reports. */
import type { LogEntry } from './log';

export function formatEntry(entry: LogEntry): string {
  const repeats = entry.count > 1 ? ` x${entry.count} (last ${iso(entry.lastAt)})` : '';
  const head = `${iso(entry.at)} ${entry.level} ${entry.source}${repeats}: ${entry.message}`;
  return entry.detail ? `${head}\n  ${entry.detail.replace(/\n/g, '\n  ')}` : head;
}

/** `header` lines (build, device) come first so a pasted log explains itself. */
export function formatLog(list: readonly LogEntry[], header: readonly string[]): string {
  return [...header, '', ...(list.length > 0 ? list.map(formatEntry) : ['(no entries)'])].join('\n');
}

function iso(ms: number): string {
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? String(ms) : date.toISOString();
}
