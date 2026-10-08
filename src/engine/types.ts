export interface Vec2 {
  x: number;
  y: number;
}

/** Facial movements Mimik can listen for. Left/right are from the user's point of view. */
export const GESTURE_IDS = [
  'browRaise',
  'jawOpen',
  'smile',
  'pucker',
  'browDown',
  'winkLeft',
  'winkRight',
  'mouthLeft',
  'mouthRight',
  'eyesClosed',
] as const;
export type GestureId = (typeof GESTURE_IDS)[number];

export const ACTION_IDS = [
  'none',
  'leftClick',
  'rightClick',
  'doubleClick',
  'middleClick',
  'dragToggle',
  'scrollMode',
  'togglePause',
  'recenter',
  'speakBoard',
  'keyboard',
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
] as const;
export type ActionId = (typeof ACTION_IDS)[number];

export interface Binding {
  action: ActionId;
  /** How long the expression must be held before the action fires. */
  holdMs: number;
}

export type Bindings = Partial<Record<GestureId, Binding>>;

export type GestureValues = Record<GestureId, number>;

export type Quality = 'great' | 'good' | 'weak' | 'none' | 'untested';

/** What the capability scan learned about one facial movement for this user. */
export interface GestureProfile {
  /** Resting level (95th percentile while relaxed). */
  rest: number;
  /** Typical level when the user performs the movement on purpose. */
  peak: number;
  quality: Quality;
}

export type GestureProfiles = Record<GestureId, GestureProfile>;

/**
 * Comfortable head range for one user. Ranges are positive magnitudes in pose
 * units, measured separately per direction so a limited side is respected.
 */
export interface HeadCalibration {
  cx: number;
  cy: number;
  left: number;
  right: number;
  up: number;
  down: number;
  /** Multiplier that turns raw yaw into "positive = screen right". */
  signX: 1 | -1;
  /** Multiplier that turns raw pitch into "positive = screen down". */
  signY: 1 | -1;
}

export type PointerMode = 'absolute' | 'joystick';

/** What steers the pointer: where the eyes look, or where the head points. */
export type PointerSource = 'eyes' | 'head';

export type ControlState = 'off' | 'active' | 'paused';
