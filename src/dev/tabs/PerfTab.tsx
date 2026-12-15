/** Frame rate, frame time and renderer numbers from view.stats(), sampled every 500 ms. */
import type { Signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import type { Settings } from '../../config/settings';
import type { ViewStats } from '../../engine/types';
import { FRAME_BUDGET_MS, sparklineCeiling, sparklinePoints, sparklineY } from '../sparkline';
import type { DevHooks } from '../types';
import { attempt, Note, num, Rows, Section, type Read } from '../ui';

const SAMPLE_MS = 500;
/** 30 seconds of history. */
const SAMPLES = 60;
const SPARK = { width: 280, height: 56 } as const;

const readStats = (hooks: DevHooks): Read<ViewStats | null> => attempt(() => hooks.view()?.stats() ?? null);

export function PerfTab({ hooks, settings }: { readonly hooks: DevHooks; readonly settings: Signal<Settings> }) {
  const [stats, setStats] = useState(() => readStats(hooks));
  const [frames, setFrames] = useState<readonly number[]>([]);

  useEffect(() => {
    const id = setInterval(() => {
      const next = readStats(hooks);
      setStats(next);
      if (next.ok && next.value) {
        const ms = next.value.frameMs;
        setFrames((list) => [...list.slice(1 - SAMPLES), ms]);
      }
    }, SAMPLE_MS);
    return () => clearInterval(id);
  }, [hooks]);

  const { quality, reducedMotion } = settings.value;
  if (!stats.ok) return <Note>The stats are not available right now ({stats.message}).</Note>;
  const s = stats.value;
  const box = { ...SPARK, capacity: SAMPLES, ceiling: sparklineCeiling(frames) };
  const budgetY = sparklineY(FRAME_BUDGET_MS, box);
  const finite = frames.filter(Number.isFinite);
  const average = finite.length > 0 ? finite.reduce((a, b) => a + b, 0) / finite.length : NaN;

  return (
    <>
      <Section title="Frame time">
        <svg
          class="dev-spark"
          viewBox={`0 0 ${box.width} ${box.height}`}
          role="img"
          aria-label={`Frame time over the last ${Math.round((frames.length * SAMPLE_MS) / 1000)} seconds`}
        >
          <line class="dev-spark-budget" x1={0} x2={box.width} y1={budgetY} y2={budgetY} />
          <polyline class="dev-spark-line" points={sparklinePoints(frames, box)} />
        </svg>
        <Note>Dashed line: {num(FRAME_BUDGET_MS, 1)} ms, one frame at 60 fps. Newest on the right.</Note>
        <Rows
          rows={[
            ['Lowest', finite.length > 0 ? `${num(Math.min(...finite), 1)} ms` : '–'],
            ['Average', `${num(average, 1)} ms`],
            ['Highest', finite.length > 0 ? `${num(Math.max(...finite), 1)} ms` : '–'],
          ]}
        />
      </Section>
      <Section title="Renderer">
        {s ? (
          <Rows
            rows={[
              ['Frames per second', num(s.fps, 0)],
              ['Frame time', `${num(s.frameMs, 1)} ms`],
              ['Draw calls', String(s.drawCalls)],
              ['Active meshes', String(s.activeMeshes)],
              ['Triangles', s.triangles.toLocaleString()],
              ['Texture memory', `${num(s.textureMemoryMB, 1)} MB`],
              ['Hardware scaling', num(s.hardwareScaling, 2)],
              ['Renderer', s.renderer],
            ]}
          />
        ) : (
          <Note>The view is not ready yet.</Note>
        )}
        <Rows
          rows={[
            ['Quality setting', quality],
            ['Reduced motion setting', reducedMotion],
          ]}
        />
      </Section>
    </>
  );
}
