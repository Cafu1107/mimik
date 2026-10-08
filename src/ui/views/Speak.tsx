import { CornersOutIcon, PlusIcon, SirenIcon, TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useT } from '../../i18n';
import { DEFAULT_PHRASES, type PhraseGroup } from '../../state/phrases';
import { useSettings } from '../../state/settings';
import { Notice } from '../kit';
import { alarm, speak, useVoices } from '../speech';

const GROUPS: PhraseGroup[] = ['basic', 'needs', 'feelings'];
const MAX_PHRASE = 140;

export function Speak() {
  const t = useT();
  const lang = useSettings((s) => s.lang);
  const phrases = useSettings((s) => s.phrases);
  const voiceURI = useSettings((s) => s.voiceURI);
  const set = useSettings((s) => s.set);
  const voices = useVoices(lang);
  const [last, setLast] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [draft, setDraft] = useState('');
  const mine = phrases ?? [];

  const say = (text: string) => {
    setLast(text);
    speak(text, lang, voiceURI);
  };

  const help = () => {
    alarm();
    const text = t('speak.help');
    setLast(text);
    // Let the beeps finish before the voice starts.
    window.setTimeout(() => speak(text, lang, voiceURI), 900);
    setShow(true);
  };

  const add = () => {
    const text = draft.trim().slice(0, MAX_PHRASE);
    if (!text) return;
    set({ phrases: [...mine, { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text }] });
    setDraft('');
  };

  const remove = (id: string) => set({ phrases: mine.filter((p) => p.id !== id) });

  return (
    <section className="view">
      <header className="view-header">
        <h1>{t('speak.title')}</h1>
        <p>{t('speak.lead')}</p>
      </header>

      <div className="speak-top">
        <div className="panel said" aria-live="polite">
          <span className="panel-hint">{t('speak.last')}</span>
          <strong>{last ?? t('speak.empty')}</strong>
        </div>
        <div className="panel" style={{ display: 'grid', gap: 10, alignContent: 'center', minWidth: 260 }}>
          <label className="field">
            <span className="field-label">{t('speak.voice')}</span>
            <select
              value={voiceURI ?? ''}
              onChange={(e) => set({ voiceURI: e.currentTarget.value || null })}
              disabled={voices.length === 0}
            >
              <option value="">{t('speak.voiceDefault')}</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn" disabled={!last} onClick={() => setShow(true)}>
            <CornersOutIcon size={18} weight="bold" />
            {t('speak.show')}
          </button>
        </div>
      </div>

      {voices.length === 0 && <Notice>{t('speak.noVoice')}</Notice>}

      <div className="phrase-grid">
        <button type="button" className="phrase help" onClick={help}>
          <SirenIcon size={28} weight="bold" />
          {t('speak.help')}
        </button>
      </div>

      {GROUPS.map((g) => (
        <div className="phrase-group" key={g}>
          <h2>{t(`speak.group.${g}`)}</h2>
          <div className="phrase-grid">
            {DEFAULT_PHRASES[lang][g].map((text) => (
              <button type="button" className="phrase" key={text} onClick={() => say(text)}>
                {text}
              </button>
            ))}
          </div>
        </div>
      ))}

      <div className="phrase-group">
        <h2>{t('speak.group.mine')}</h2>
        {mine.length > 0 && (
          <div className="phrase-grid">
            {mine.map((p) => (
              <div key={p.id} style={{ position: 'relative' }}>
                <button type="button" className="phrase" style={{ width: '100%' }} onClick={() => say(p.text)}>
                  {p.text}
                </button>
                <button
                  type="button"
                  className="phrase-remove"
                  aria-label={`${t('speak.remove')}: ${p.text}`}
                  onClick={() => remove(p.id)}
                >
                  <TrashIcon size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
        <form
          className="add-row"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <label className="field">
            <span className="sr-only">{t('speak.addLabel')}</span>
            <input
              className="input"
              value={draft}
              maxLength={MAX_PHRASE}
              placeholder={t('speak.addPlaceholder')}
              onChange={(e) => setDraft(e.currentTarget.value)}
              style={{ userSelect: 'text' }}
            />
          </label>
          <button type="submit" className="btn btn-dark" disabled={!draft.trim()}>
            <PlusIcon size={18} weight="bold" />
            {t('speak.add')}
          </button>
        </form>
      </div>

      {show && last && (
        <button type="button" className="big-show" onClick={() => setShow(false)}>
          <strong>{last}</strong>
          <span>{t('speak.closeShow')}</span>
        </button>
      )}
    </section>
  );
}
