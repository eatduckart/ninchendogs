import { RotateCw } from 'lucide-preact';
import { useEffect, useRef } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { useUi } from '../context';

/**
 * Shown when the dogs could not all be prepared. It stays calm and names no fault, and it
 * never shows one dog without the other: the whole home loads again on Try again.
 */
export function RetryView() {
  const { actions } = useUi();
  const button = useRef<HTMLButtonElement>(null);
  // The only thing to do here, so keyboard and switch users land on it.
  useEffect(() => button.current?.focus(), []);
  return (
    <main class="nd-screen">
      <p class="nd-wordmark">{s.appName}</p>
      <h1 class="nd-title">{s.retry.title}</h1>
      <p class="nd-helper">{s.retry.body}</p>
      <button ref={button} type="button" class="nd-button" onClick={() => actions.retryLoad()}>
        <RotateCw />
        {s.retry.action}
      </button>
    </main>
  );
}
