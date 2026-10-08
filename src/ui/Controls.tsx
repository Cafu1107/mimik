import { PauseIcon, PlayIcon, StopIcon } from '@phosphor-icons/react';
import { controller } from '../engine/controller';
import { useT } from '../i18n';
import { useRuntime } from '../state/runtime';

export function StatePill() {
  const t = useT();
  const control = useRuntime((s) => s.control);
  const override = useRuntime((s) => s.override);
  return (
    <span className="state-pill" data-state={control}>
      {override && control !== 'off' ? t('control.override') : t(`control.state.${control}`)}
    </span>
  );
}

/** Start/stop lives in the sidebar so it is reachable from every view. */
export function ControlButtons({ size = 'lg' }: { size?: 'lg' | 'md' }) {
  const t = useT();
  const control = useRuntime((s) => s.control);
  const countdown = useRuntime((s) => s.countdown);
  const busy = useRuntime((s) => s.busy);
  const cls = size === 'lg' ? 'btn-lg btn-block' : 'btn-block';
  if (countdown !== null) {
    return (
      <button type="button" className={`btn btn-dark ${cls}`} onClick={() => controller.cancelCountdown()}>
        {t('control.countdown', { n: countdown })}
      </button>
    );
  }
  if (control === 'off') {
    return (
      <button
        type="button"
        className={`btn btn-primary ${cls}`}
        disabled={busy !== null}
        onClick={() => void controller.startControl()}
      >
        <PlayIcon size={20} weight="fill" />
        {t('control.start')}
      </button>
    );
  }
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <button type="button" className={`btn btn-dark ${cls}`} onClick={() => controller.togglePause()}>
        {control === 'paused' ? <PlayIcon size={20} weight="fill" /> : <PauseIcon size={20} weight="fill" />}
        {control === 'paused' ? t('control.resume') : t('control.pause')}
      </button>
      <button type="button" className="btn btn-ghost btn-block" onClick={() => void controller.stopControl()}>
        <StopIcon size={18} weight="fill" />
        {t('control.stop')}
      </button>
    </div>
  );
}

/** The emergency shortcut as key caps; nothing when no shortcut could be registered. */
export function HotkeyKeys() {
  const hotkey = useRuntime((s) => s.hotkey);
  if (!hotkey) return null;
  const parts = hotkey.split('+');
  return (
    <span className="keys">
      {parts.map((k, i) => (
        <span key={k} className="keys">
          {i > 0 && '+'}
          <kbd>{k}</kbd>
        </span>
      ))}
    </span>
  );
}
