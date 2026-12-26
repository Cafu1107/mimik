import { describe, expect, it } from 'vitest';
import { HintFilter, measureHint, type GreyFrame } from './conditions';

/** A face in the middle of the frame, `eyes` wide between the outer eye corners. */
const face = (eyes = 0.13) => {
  const points = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  points[0] = { x: 0.5 - eyes * 0.9, y: 0.25 };
  points[1] = { x: 0.5 + eyes * 0.9, y: 0.75 };
  points[33] = { x: 0.5 - eyes / 2, y: 0.42 };
  points[263] = { x: 0.5 + eyes / 2, y: 0.42 };
  return points;
};

const frame = (faceLight: number, roomLight: number, lm = face()): GreyFrame => {
  const w = 32;
  const h = 24;
  const px = Array.from({ length: w * h }, (_, i) => {
    const u = ((i % w) + 0.5) / w;
    const v = (Math.floor(i / w) + 0.5) / h;
    return u >= lm[0].x && u <= lm[1].x && v >= 0.25 && v <= 0.75 ? faceLight : roomLight;
  });
  return { w, h, px };
};

describe('camera hints', () => {
  it('says nothing in an ordinary room', () => {
    expect(measureHint(frame(130, 110), face())).toBeNull();
    expect(measureHint(frame(150, 40), face())).toBeNull(); // a dark wall behind a lit face is fine
    expect(measureHint(frame(120, 210), face())).toBeNull(); // a white wall too
  });

  it('notices bad light', () => {
    expect(measureHint(frame(30, 25), face())).toBe('dark');
    expect(measureHint(frame(60, 190), face())).toBe('backlight');
    expect(measureHint(frame(12, 12), null)).toBe('dark'); // too dark to even find the face
    expect(measureHint(frame(90, 90), null)).toBeNull(); // nobody there, but the light is fine
  });

  it('notices distance, and does not mistake a tilted head for a far one', () => {
    expect(measureHint(frame(130, 110), face(0.04))).toBe('far');
    expect(measureHint(frame(130, 110), face(0.33))).toBe('near');
    const tilted = face();
    tilted[33] = { x: 0.48, y: 0.35 };
    tilted[263] = { x: 0.52, y: 0.5 };
    expect(measureHint(frame(130, 110), tilted)).toBeNull();
    expect(measureHint(null, face(0.04))).toBe('far');
    expect(measureHint(null, null)).toBeNull();
  });

  it('waits before speaking up and before going quiet', () => {
    const f = new HintFilter(2500, 1200);
    expect(f.update('dark', 0)).toBeNull();
    expect(f.update('dark', 2000)).toBeNull();
    expect(f.update(null, 2200)).toBeNull(); // a passing shadow
    expect(f.update('dark', 2400)).toBeNull();
    expect(f.update('dark', 4900)).toBe('dark');
    expect(f.update(null, 5000)).toBe('dark');
    expect(f.update(null, 6200)).toBeNull();
  });
});
