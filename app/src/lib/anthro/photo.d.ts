// Types for the copied photo.js (ours, not the model project's): only what the app uses.
export class PhotoError extends Error {}
export const CANVAS: [number, number]
export function silhouette(
  prob: Float32Array, h: number, w: number, view: 'front' | 'side', bodymFacing?: string | null, tilt?: { pitch: number; roll: number } | null,
): { mask: Uint8Array; facing: string; mirrored: boolean; notes: string[] }
