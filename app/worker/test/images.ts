/** Smallest well-formed pictures for tests (the Worker now reads their structure to remove metadata). */
const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)))

/** JPEG: start, JFIF header, start of picture data, two data bytes, end. */
export const JPEG = bytes(
  [0xff, 0xd8],
  [0xff, 0xe0, 0x00, 0x10], 'JFIF', [0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00],
  [0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00],
  [0x12, 0x34, 0xff, 0xd9],
)
/** PNG: signature, IHDR (1×1), IEND. CRCs are not checked by the Worker. */
export const PNG = bytes(
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  [0, 0, 0, 13], 'IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0], [0, 0, 0, 0],
  [0, 0, 0, 0], 'IEND', [0xae, 0x42, 0x60, 0x82],
)
/** WebP: RIFF header and one 4-byte VP8 chunk. */
export const WEBP = bytes('RIFF', [16, 0, 0, 0], 'WEBP', 'VP8 ', [4, 0, 0, 0], [1, 2, 3, 4])
