import type { Lang } from './settings';

export type PhraseGroup = 'basic' | 'needs' | 'feelings';

/** Built-in phrases for people who communicate through the speech board. */
export const DEFAULT_PHRASES: Record<Lang, Record<PhraseGroup, string[]>> = {
  tr: {
    basic: ['Evet', 'Hayır', 'Teşekkür ederim', 'Bir dakika lütfen', 'Anlamadım, tekrar eder misin?'],
    needs: [
      'Su istiyorum',
      'Acıktım',
      'Tuvalete gitmem gerekiyor',
      'Ağrım var',
      'Üşüyorum',
      'Çok sıcak',
      'Pozisyonumu değiştirir misin?',
    ],
    feelings: ['İyiyim', 'Yoruldum', 'Mutluyum', 'Seni seviyorum'],
  },
  en: {
    basic: ['Yes', 'No', 'Thank you', 'One moment please', 'I did not understand, could you repeat?'],
    needs: [
      'I would like some water',
      'I am hungry',
      'I need to use the bathroom',
      'I am in pain',
      'I am cold',
      'It is too hot',
      'Could you change my position?',
    ],
    feelings: ['I am fine', 'I am tired', 'I am happy', 'I love you'],
  },
};
