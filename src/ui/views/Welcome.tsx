import { CpuIcon, ShieldCheckIcon, UserFocusIcon, VideoCameraIcon } from '@phosphor-icons/react';
import { controller } from '../../engine/controller';
import { useT } from '../../i18n';
import { setRuntime } from '../../state/runtime';
import { useSettings } from '../../state/settings';
import { Segmented } from '../kit';

const LOGO = `${import.meta.env.BASE_URL}logo.svg`;

export function Welcome() {
  const t = useT();
  const lang = useSettings((s) => s.lang);
  const set = useSettings((s) => s.set);

  const begin = () => {
    set({ onboarded: true });
    setRuntime({ view: 'setup' });
    void controller.startCamera();
  };

  return (
    <div className="welcome">
      <div className="welcome-copy">
        <div className="row-between">
          <img src={LOGO} alt="Mimik" />
          <Segmented
            label={t('settings.language')}
            value={lang}
            onChange={(v) => set({ lang: v })}
            options={[
              { value: 'tr', label: 'Türkçe' },
              { value: 'en', label: 'English' },
            ]}
          />
        </div>
        <h1>{t('welcome.title')}</h1>
        <p>{t('welcome.body')}</p>
        <div>
          <button type="button" className="btn btn-primary btn-lg" onClick={begin}>
            <VideoCameraIcon size={20} weight="bold" />
            {t('welcome.cta')}
          </button>
        </div>
      </div>
      <div className="welcome-points">
        <div className="point">
          <div className="point-icon">
            <ShieldCheckIcon size={22} weight="bold" />
          </div>
          <div>
            <b>{t('welcome.point1.title')}</b>
            <p>{t('welcome.point1.body')}</p>
          </div>
        </div>
        <div className="point">
          <div className="point-icon">
            <UserFocusIcon size={22} weight="bold" />
          </div>
          <div>
            <b>{t('welcome.point2.title')}</b>
            <p>{t('welcome.point2.body')}</p>
          </div>
        </div>
        <div className="point">
          <div className="point-icon">
            <CpuIcon size={22} weight="bold" />
          </div>
          <div>
            <b>{t('welcome.point3.title')}</b>
            <p>{t('welcome.point3.body')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
