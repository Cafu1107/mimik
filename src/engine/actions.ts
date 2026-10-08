import type { ActionId } from './types';

/** Keyboard shortcuts behind the key actions (parsed by the Rust side). */
export const KEY_COMBOS: Partial<Record<ActionId, string>> = {
  keyEnter: 'Enter',
  keyEscape: 'Escape',
  keySpace: 'Space',
  keyBackspace: 'Backspace',
  keyTab: 'Tab',
  keyRight: 'Right',
  keyLeft: 'Left',
  keyPageDown: 'PageDown',
  keyPageUp: 'PageUp',
  keyAltTab: 'Alt+Tab',
  keyVoiceTyping: 'Win+H',
  keyShowDesktop: 'Win+D',
  keyCopy: 'Ctrl+C',
  keyPaste: 'Ctrl+V',
  keyUndo: 'Ctrl+Z',
};

export const ACTION_GROUPS: { id: 'mouse' | 'mimik' | 'keys'; actions: ActionId[] }[] = [
  { id: 'mouse', actions: ['leftClick', 'rightClick', 'doubleClick', 'middleClick', 'dragToggle', 'scrollMode'] },
  { id: 'mimik', actions: ['togglePause', 'recenter', 'speakBoard', 'keyboard'] },
  {
    id: 'keys',
    actions: [
      'keyEnter',
      'keyEscape',
      'keySpace',
      'keyBackspace',
      'keyTab',
      'keyRight',
      'keyLeft',
      'keyPageDown',
      'keyPageUp',
      'keyAltTab',
      'keyVoiceTyping',
      'keyShowDesktop',
      'keyCopy',
      'keyPaste',
      'keyUndo',
    ],
  },
];

/** Sensible hold time when a user picks an action by hand. */
export function defaultHold(action: ActionId): number {
  switch (action) {
    case 'leftClick':
      return 150;
    case 'togglePause':
      return 1200;
    case 'recenter':
      return 900;
    case 'rightClick':
    case 'doubleClick':
    case 'middleClick':
      return 300;
    default:
      return 450;
  }
}

/** Hold presets offered in the UI. */
export const HOLD_PRESETS = [0, 150, 300, 600, 1200] as const;
