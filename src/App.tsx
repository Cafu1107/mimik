import {
  ChatCircleTextIcon,
  CrosshairIcon,
  GearSixIcon,
  MinusIcon,
  ScanIcon,
  SmileyIcon,
  SquareIcon,
  TargetIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useEffect, type ComponentType } from 'react';
import { controller } from './engine/controller';
import { useT } from './i18n';
import { native } from './native/bridge';
import { setRuntime, useRuntime, type View } from './state/runtime';
import { useSettings } from './state/settings';
import { ControlButtons, HotkeyKeys, StatePill } from './ui/Controls';
import { Notice } from './ui/kit';
import { Compact } from './ui/views/Compact';
import { Gestures } from './ui/views/Gestures';
import { Home } from './ui/views/Home';
import { Practice } from './ui/views/Practice';
import { SettingsView } from './ui/views/Settings';
import { Setup } from './ui/views/Setup';
import { Speak } from './ui/views/Speak';
import { Welcome } from './ui/views/Welcome';

const LOGO = `${import.meta.env.BASE_URL}logo.svg`;

const NAV: { id: View; icon: ComponentType<{ size?: number; weight?: 'regular' | 'bold' }> }[] = [
  { id: 'home', icon: CrosshairIcon },
  { id: 'setup', icon: ScanIcon },
  { id: 'gestures', icon: SmileyIcon },
  { id: 'speak', icon: ChatCircleTextIcon },
  { id: 'practice', icon: TargetIcon },
  { id: 'settings', icon: GearSixIcon },
];

function useThemeAndLang() {
  const theme = useSettings((s) => s.theme);
  const lang = useSettings((s) => s.lang);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
}

function TitleBar() {
  const t = useT();
  return (
    <header className="titlebar">
      <div className="titlebar-brand" data-tauri-drag-region>
        <img src={LOGO} alt="" />
        <span>{t('app.name')}</span>
      </div>
      <div className="titlebar-drag" data-tauri-drag-region />
      <div className="titlebar-status">
        <StatePill />
      </div>
      <div className="window-buttons">
        <button type="button" aria-label={t('window.minimize')} onClick={() => void native.window.minimize()}>
          <MinusIcon size={16} />
        </button>
        <button type="button" aria-label={t('window.maximize')} onClick={() => void native.window.toggleMaximize()}>
          <SquareIcon size={14} />
        </button>
        <button type="button" className="close" aria-label={t('window.close')} onClick={() => void native.window.close()}>
          <XIcon size={16} />
        </button>
      </div>
    </header>
  );
}

function Sidebar() {
  const t = useT();
  const view = useRuntime((s) => s.view);
  const sourceReady = useSettings((s) => (s.pointerSource === 'eyes' ? s.gazeModel !== null : s.calibrated));
  const scanned = useSettings((s) => s.scanned);
  const hotkey = useRuntime((s) => s.hotkey);
  return (
    <nav className="sidebar" aria-label="Mimik">
      {NAV.map(({ id, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className="nav-item"
          aria-current={view === id ? 'page' : undefined}
          onClick={() => setRuntime({ view: id })}
        >
          <Icon size={20} weight={view === id ? 'bold' : 'regular'} />
          {t(`nav.${id}`)}
          {id === 'setup' && (!sourceReady || !scanned) && (
            <span className="badge">{sourceReady || scanned ? '1' : '2'}</span>
          )}
        </button>
      ))}
      <div className="sidebar-spacer" />
      <div className="control-card">
        <ControlButtons />
        {hotkey && (
          <div className="hotkey">
            <span>{t('control.hotkey')}</span>
            <HotkeyKeys />
          </div>
        )}
      </div>
    </nav>
  );
}

function CurrentView() {
  const view = useRuntime((s) => s.view);
  switch (view) {
    case 'setup':
      return <Setup />;
    case 'gestures':
      return <Gestures />;
    case 'speak':
      return <Speak />;
    case 'practice':
      return <Practice />;
    case 'settings':
      return <SettingsView />;
    default:
      return <Home />;
  }
}

function GlobalNotice() {
  const notice = useRuntime((s) => s.notice);
  if (!notice) return null;
  return (
    <div className="toast">
      <Notice tone="danger" onClose={() => setRuntime({ notice: null })}>
        {notice}
      </Notice>
    </div>
  );
}

export function App() {
  const onboarded = useSettings((s) => s.onboarded);
  const compact = useRuntime((s) => s.compact);
  useThemeAndLang();

  useEffect(() => {
    void controller.boot();
    // Show the window only after the first paint: no white flash on start.
    requestAnimationFrame(() => requestAnimationFrame(() => void native.window.show()));
  }, []);

  if (compact) return <Compact />;
  return (
    <div className="app">
      <TitleBar />
      {onboarded ? (
        <div className="shell">
          <Sidebar />
          <main className="main">
            <CurrentView />
          </main>
        </div>
      ) : (
        <Welcome />
      )}
      <GlobalNotice />
    </div>
  );
}
