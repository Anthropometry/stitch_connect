/**
 * The live camera is on hold (owner, 2026-12-11: "Yes hide the live camera, not delete it", M8 spec §11,
 * AD-54). Measuring from photos is by upload only: front, side and back. The live camera's code and tests
 * stay; setting this to `true` brings it back on every screen.
 */
export const LIVE_CAMERA = false
