/** Small building blocks shared by the dev panel's tabs. */
import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

export type Read<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

/** Reads through a hook without letting a throw escape into a timer or a render. */
export function attempt<T>(read: () => T): Read<T> {
  try {
    return { ok: true, value: read() };
  } catch (error) {
    return { ok: false, message: messageOf(error) };
  }
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Re-reads `read` every `ms` while mounted; `refresh` re-reads at once, after a change. */
export function usePoll<T>(read: () => T, ms: number): readonly [T, () => void] {
  const latest = useRef(read);
  latest.current = read;
  const [value, setValue] = useState<T>(read);
  const refresh = useCallback(() => setValue(() => latest.current()), []);
  useEffect(() => {
    const id = setInterval(refresh, ms);
    return () => clearInterval(id);
  }, [ms, refresh]);
  return [value, refresh];
}

export function num(n: number, digits = 2): string {
  return Number.isFinite(n) ? n.toFixed(digits) : '–';
}

export function Section({ title, children }: { readonly title: string; readonly children: ComponentChildren }) {
  return (
    <section class="dev-section">
      <h3 class="dev-h">{title}</h3>
      {children}
    </section>
  );
}

export type RowList = readonly (readonly [label: string, value: ComponentChildren])[];

export function Rows({ rows }: { readonly rows: RowList }) {
  return (
    <dl class="dev-rows">
      {rows.map(([label, value]) => (
        <div class="dev-row" key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A level bar. Callers always print the number beside it, so the bar is never the only signal. */
export function Bar({ label, value, max }: { readonly label: string; readonly value: number; readonly max: number }) {
  const share = max > 0 && Number.isFinite(value) ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div class="dev-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <span style={{ width: `${Math.round(share * 1000) / 10}%` }} />
    </div>
  );
}

export function Note({ children }: { readonly children: ComponentChildren }) {
  return <p class="dev-note">{children}</p>;
}

/** Results of the last button press, announced politely. */
export function Status({ text }: { readonly text: string }) {
  return (
    <p class="dev-status" role="status">
      {text}
    </p>
  );
}
