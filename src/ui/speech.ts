import { useEffect, useState } from 'react';
import type { Lang } from '../state/settings';

const synth = (): SpeechSynthesis | null => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

export function useVoices(lang: Lang): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    const s = synth();
    if (!s) return;
    const update = () => {
      try {
        setVoices(s.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang)));
      } catch {
        setVoices([]);
      }
    };
    update();
    s.addEventListener('voiceschanged', update);
    return () => s.removeEventListener('voiceschanged', update);
  }, [lang]);
  return voices;
}

/** Speaks text with the chosen (or best matching) voice. Returns false if speech is unavailable. */
export function speak(text: string, lang: Lang, voiceURI: string | null): boolean {
  const s = synth();
  if (!s) return false;
  try {
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'tr' ? 'tr-TR' : 'en-US';
    const voices = s.getVoices();
    const voice =
      voices.find((v) => v.voiceURI === voiceURI) ?? voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ?? null;
    if (voice) u.voice = voice;
    u.rate = 0.95;
    s.speak(u);
    return voice !== null;
  } catch {
    return false;
  }
}

let audio: AudioContext | null = null;

/** Three rising beeps to get attention before the help phrase. Works without any voice installed. */
export function alarm(): void {
  try {
    audio ??= new AudioContext();
    const ctx = audio;
    void ctx.resume();
    const now = ctx.currentTime;
    [0, 0.28, 0.56].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 740 + i * 180;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.35, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.24);
    });
  } catch {
    /* no audio device */
  }
}
