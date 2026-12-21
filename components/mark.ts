/** Easecan's mark: a six-sided speech bubble whose point is at the top right, with two upright eyes. It is the first
    Easecan logo (a 512 x 521 drawing: a light face, a band thick on the left and fine on the right, the eyes as two
    bars), redrawn with its corners rounded and the eyes a little wider so they hold at 20px. MARK_BAND is the band
    (its outer edge and the face's edge: fill it even-odd), MARK_FACE the inside, MARK_EYES the eyes as [x, y, w, h],
    all in the box MARK_VIEW. The nav's logo (components/Nav.tsx) and the scanner's notch (components/grade/Buddy.tsx)
    draw it from here. */
export const MARK_VIEW = '44 -6 432 534';
export const MARK_BAND = 'M75.6 153.1L345.9 3.8A14 14 0 0 1 352.6 2.1L400.4 2A12 12 0 0 1 412.1 16.7L388.7 118.7A18 18 0 0 0 396.6 137.9L449.5 171.7A40 40 0 0 1 468 205.4L468 372.1A44 44 0 0 1 445.1 410.7L268.1 507.1A50 50 0 0 1 220.2 507.1L75 427.7A44 44 0 0 1 52.1 388.9L52.9 191.4A44 44 0 0 1 75.6 153.1ZM104.3 367.8L104.8 211.9A26 26 0 0 1 118.2 189.2L364.1 53.2A9 9 0 0 1 377.2 63.1L360.5 133.8A12 12 0 0 0 365.7 146.7L433.1 189.5A24 24 0 0 1 444.2 209.8L444.2 367.1A28 28 0 0 1 429.5 391.7L287.3 468.2A32 32 0 0 1 256.8 468.1L118.8 392.5A28 28 0 0 1 104.3 367.8Z';
export const MARK_FACE = 'M104.3 367.8L104.8 211.9A26 26 0 0 1 118.2 189.2L364.1 53.2A9 9 0 0 1 377.2 63.1L360.5 133.8A12 12 0 0 0 365.7 146.7L433.1 189.5A24 24 0 0 1 444.2 209.8L444.2 367.1A28 28 0 0 1 429.5 391.7L287.3 468.2A32 32 0 0 1 256.8 468.1L118.8 392.5A28 28 0 0 1 104.3 367.8Z';
export const MARK_EYES: readonly (readonly [number, number, number, number])[] = [[237.7, 195.4, 26, 119], [328.7, 195.4, 26, 119]];
/** the box's size, for laying out pieces over it in percent */
export const MARK_BOX = { x: 44, y: -6, w: 432, h: 534 };
