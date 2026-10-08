import { PlayIcon, TrophyIcon } from '@phosphor-icons/react';
import { useRef, useState } from 'react';
import { useT } from '../../i18n';
import { useRuntime } from '../../state/runtime';
import { useSettings } from '../../state/settings';
import { Notice } from '../kit';

const TOTAL = 12;
const SIZE_START = 128;
const SIZE_END = 56;

interface Target {
  x: number;
  y: number;
  size: number;
}

interface Result {
  avgMs: number;
  accuracy: number;
  record: boolean;
}

function nextTarget(i: number, prev: Target | null, w: number, h: number): Target {
  const size = Math.round(SIZE_START + ((SIZE_END - SIZE_START) * i) / (TOTAL - 1));
  const m = size / 2 + 12;
  for (let tries = 0; tries < 30; tries++) {
    const x = m + Math.random() * Math.max(w - 2 * m, 1);
    const y = m + Math.random() * Math.max(h - 2 * m, 1);
    // Keep consecutive targets apart so every trial is a real movement.
    if (!prev || Math.hypot(x - prev.x, y - prev.y) > Math.min(w, h) * 0.3) return { x, y, size };
  }
  return { x: w / 2, y: h / 2, size };
}

export function Practice() {
  const t = useT();
  const control = useRuntime((s) => s.control);
  const best = useSettings((s) => s.practiceBestMs);
  const set = useSettings((s) => s.set);
  const arena = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const run = useRef({ shownAt: 0, times: [] as number[], misses: 0 });

  const size = () => {
    const r = arena.current?.getBoundingClientRect();
    return { w: r?.width ?? 800, h: r?.height ?? 480 };
  };

  const start = () => {
    const { w, h } = size();
    run.current = { shownAt: performance.now(), times: [], misses: 0 };
    setResult(null);
    setIndex(0);
    setTarget(nextTarget(0, null, w, h));
  };

  const hit = () => {
    const r = run.current;
    r.times.push(performance.now() - r.shownAt);
    const i = index + 1;
    if (i >= TOTAL) {
      const avgMs = r.times.reduce((a, b) => a + b, 0) / r.times.length;
      const accuracy = TOTAL / (TOTAL + r.misses);
      const record = best === null || avgMs < best;
      if (record) set({ practiceBestMs: Math.round(avgMs) });
      setTarget(null);
      setResult({ avgMs, accuracy, record });
      return;
    }
    const { w, h } = size();
    r.shownAt = performance.now();
    setIndex(i);
    setTarget((prev) => nextTarget(i, prev, w, h));
  };

  const secs = (ms: number) => t('practice.seconds', { n: (ms / 1000).toFixed(2) });

  return (
    <section className="view">
      <header className="view-header">
        <h1>{t('practice.title')}</h1>
        <p>{t('practice.lead')}</p>
      </header>

      {control === 'off' && <Notice>{t('practice.needControl')}</Notice>}

      <div
        className="arena"
        ref={arena}
        onClick={(e) => {
          if (target && e.target === e.currentTarget) run.current.misses += 1;
        }}
      >
        {target ? (
          <>
            <span className="arena-hud mono">{t('practice.progress', { n: index + 1, total: TOTAL })}</span>
            <button
              type="button"
              key={index}
              className="target"
              aria-label={t('practice.target')}
              style={{ left: target.x, top: target.y, width: target.size, height: target.size, ['--size' as string]: `${target.size}px` }}
              onClick={hit}
            />
          </>
        ) : (
          <div className="arena-center">
            {result && (
              <div className="stats">
                <div className="stat">
                  <span>{t('practice.avg')}</span>
                  <strong className="mono">{secs(result.avgMs)}</strong>
                </div>
                <div className="stat">
                  <span>{t('practice.accuracy')}</span>
                  <strong className="mono">{Math.round(result.accuracy * 100)}%</strong>
                </div>
                <div className="stat">
                  <span>{result.record ? t('practice.newBest') : t('practice.best')}</span>
                  <strong className="mono">
                    {result.record && <TrophyIcon size={22} weight="fill" style={{ marginRight: 6, verticalAlign: -3 }} />}
                    {best !== null ? secs(best) : ''}
                  </strong>
                </div>
              </div>
            )}
            <button type="button" className="btn btn-primary btn-lg" onClick={start}>
              <PlayIcon size={20} weight="fill" />
              {result ? t('practice.again') : t('practice.start')}
            </button>
            {!result && best !== null && (
              <span className="muted">
                {t('practice.best')}: <span className="mono">{secs(best)}</span>
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
