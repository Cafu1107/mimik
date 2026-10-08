import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react';
import { ACTION_GROUPS, defaultHold, HOLD_PRESETS } from '../../engine/actions';
import { MIN_HOLD_MS } from '../../engine/gestures';
import type { ActionId, GestureId } from '../../engine/types';
import { GESTURE_IDS } from '../../engine/types';
import { useT } from '../../i18n';
import { DEFAULT_BINDINGS, useSettings } from '../../state/settings';
import { LiveMeter } from '../Live';
import { QualityBadge, Slider } from '../kit';

export function Gestures() {
  const t = useT();
  const bindings = useSettings((s) => s.bindings);
  const profiles = useSettings((s) => s.profiles);
  const sensitivity = useSettings((s) => s.sensitivity);
  const set = useSettings((s) => s.set);

  const setAction = (g: GestureId, action: ActionId) => {
    const next = { ...bindings };
    if (action === 'none') delete next[g];
    else next[g] = { action, holdMs: Math.max(defaultHold(action), MIN_HOLD_MS[g] ?? 0) };
    set({ bindings: next });
  };

  const setHold = (g: GestureId, holdMs: number) => {
    const b = bindings[g];
    if (!b) return;
    set({ bindings: { ...bindings, [g]: { ...b, holdMs } } });
  };

  return (
    <section className="view">
      <header className="view-header">
        <h1>{t('gestures.title')}</h1>
        <p>{t('gestures.lead')}</p>
      </header>

      <div className="panel">
        <div className="row-between" style={{ alignItems: 'flex-end', gap: 24 }}>
          <div style={{ flex: 1, maxWidth: 520 }}>
            <Slider
              label={t('gestures.sensitivity')}
              value={sensitivity}
              onChange={(v) => set({ sensitivity: v })}
              left={t('gestures.sensitivity.low')}
              right={t('gestures.sensitivity.high')}
            />
          </div>
          <button type="button" className="btn btn-ghost" onClick={() => set({ bindings: { ...DEFAULT_BINDINGS } })}>
            <ArrowCounterClockwiseIcon size={18} weight="bold" />
            {t('gestures.resetDefaults')}
          </button>
        </div>
      </div>

      <div className="panel gesture-table">
        {GESTURE_IDS.map((g) => {
          const b = bindings[g];
          const minHold = MIN_HOLD_MS[g] ?? 0;
          return (
            <div className="gesture-row" key={g}>
              <div className="gesture-name">
                <b>{t(`gesture.${g}`)}</b>
                <QualityBadge q={profiles[g].quality} />
              </div>
              <LiveMeter gesture={g} />
              <label className="field">
                <span className="sr-only">{t('gestures.action')}</span>
                <select value={b?.action ?? 'none'} onChange={(e) => setAction(g, e.currentTarget.value as ActionId)}>
                  <option value="none">{t('action.none')}</option>
                  {ACTION_GROUPS.map((group) => (
                    <optgroup key={group.id} label={t(`gestures.group.${group.id}`)}>
                      {group.actions.map((a) => (
                        <option key={a} value={a}>
                          {t(`action.${a}`)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="sr-only">{t('gestures.hold')}</span>
                <select
                  value={b?.holdMs ?? ''}
                  disabled={!b}
                  onChange={(e) => setHold(g, Number(e.currentTarget.value))}
                  aria-label={t('gestures.hold')}
                >
                  {!b && <option value="">{t('gestures.holdShort')}</option>}
                  {b && !HOLD_PRESETS.includes(b.holdMs as (typeof HOLD_PRESETS)[number]) && (
                    <option value={b.holdMs}>{t('gestures.holdMs', { n: b.holdMs })}</option>
                  )}
                  {HOLD_PRESETS.filter((ms) => ms >= minHold).map((ms) => (
                    <option key={ms} value={ms}>
                      {ms === 0 ? t('gestures.holdInstant') : t('gestures.holdMs', { n: ms })}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          );
        })}
      </div>
    </section>
  );
}
