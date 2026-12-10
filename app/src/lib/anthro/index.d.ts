// Types for the copied index.js (ours, not the model project's): only what the app uses.
import type { AnthroPerson } from './predict.js'
export { PhotoError } from './photo.js'
export { PredictError } from './predict.js'
export class Refused extends Error {
  reasons: string[]
}
export interface Package {
  manifest: unknown
  config: unknown
}
interface FetchLike {
  (url: URL): Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>
}
export function loadPackage(o: { baseUrl: string; ort: unknown; fetch?: FetchLike; sessionOptions?: object }): Promise<Package>
export function createMeasure(backend: {
  kind: 'device'
  pkg: Package
}): (front: Blob, side: Blob, person: AnthroPerson, tilt?: object) => Promise<unknown>
