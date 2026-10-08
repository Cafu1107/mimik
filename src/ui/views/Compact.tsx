import { ArrowsOutIcon, ChatCircleTextIcon } from '@phosphor-icons/react';
import { ControlButtons, HotkeyKeys, StatePill } from '../Controls';
import { controller } from '../../engine/controller';
import { useT } from '../../i18n';
import { setRuntime } from '../../state/runtime';
import { CameraStage } from '../CameraStage';

const LOGO = `${import.meta.env.BASE_URL}logo.svg`;

/**
 * Small always-on-top panel in the screen corner while Mimik is in use. Every
 * button is large enough to hit comfortably with the head pointer.
 */
export function Compact() {
  const t = useT();

  const expand = (speak = false) => {
    if (speak) setRuntime({ view: 'speak' });
    void controller.setCompact(false);
  };

  return (
    <div className="compact">
      <div className="compact-bar" data-tauri-drag-region>
        <img src={LOGO} alt="" />
        <StatePill />
        <div style={{ flex: 1 }} data-tauri-drag-region />
        <button
          type="button"
          className="btn btn-sm btn-ghost icon-btn"
          aria-label={t('control.expand')}
          title={t('control.expand')}
          onClick={() => expand()}
        >
          <ArrowsOutIcon size={18} weight="bold" />
        </button>
      </div>
      <div className="compact-body">
        <CameraStage compact />
        <div className="compact-actions">
          <ControlButtons size="md" />
          <button type="button" className="btn btn-block" onClick={() => expand(true)}>
            <ChatCircleTextIcon size={18} weight="bold" />
            {t('nav.speak')}
          </button>
          <div className="compact-foot">
            <HotkeyKeys />
          </div>
        </div>
      </div>
    </div>
  );
}
