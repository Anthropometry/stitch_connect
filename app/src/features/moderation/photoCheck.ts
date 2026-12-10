/**
 * M6 clothing check on upload (spec §3, owner approval 2026-12-10). A small image classifier
 * (MediaPipe, EfficientNet-Lite0) runs on the tailor's phone; no photo is sent anywhere for it.
 * If the photo clearly looks like something other than clothing or fabric, the tailor is told and,
 * if they still post, the piece is flagged for the admin. It never blocks a post, and any failure
 * (old phone, no network) simply skips the check.
 */
import { fetchCheckedFrom, loadFileset } from '../camera/vision'

/** Our own copy of the model, checked like the camera files (AD-46 pattern). */
export const MODEL = {
  base: 'models/photo-check/1.0.0/',
  name: 'efficientnet_lite0.tflite',
  sha256: 'bc2ffe19c1118de0c0c2a9088992da5589722656e0fba81421385300a4a34b16',
  bytes: 5434517,
}

/** A flag only when the top guess is this sure, and no clothing or fabric guess is near the top. */
export const FLAG_SCORE = 0.6
export const CLOTHING_SCORE = 0.08

/**
 * ImageNet labels that are clothing, fabric, or things a tailor's photo often shows (a person
 * wearing clothes is usually guessed as a garment; cloth on a table as a quilt or a towel).
 */
const CLOTHING = new Set([
  'abaya', 'academic gown', 'apron', 'bathing cap', 'bib', 'bikini', 'bolo tie', 'bonnet', 'bow tie', 'brassiere',
  'buckle', 'cardigan', 'chain mail', 'cloak', 'cowboy hat', 'diaper', 'feather boa', 'fur coat', 'gown',
  'handkerchief', 'hoopskirt', 'jean', 'jersey', 'kimono', 'lab coat', 'maillot', 'military uniform', 'miniskirt',
  'mitten', 'overskirt', 'pajama', 'poncho', 'sarong', 'sock', 'sombrero', 'stole', 'suit', 'sweatshirt',
  'swimming trunks', 'trench coat', 'vestment', 'Windsor tie', 'wig', 'velvet', 'wool', 'quilt', 'bath towel',
  'dishrag', 'shower curtain', 'theater curtain', 'window shade', 'mosquito net', 'sleeping bag', 'pillow',
  'four-poster', 'studio couch', 'doormat', 'prayer rug', 'tapestry', 'sewing machine', 'thimble',
  'safety pin', 'mask', 'ski mask',
  'cap', 'mortarboard', 'necklace', 'bulletproof vest', 'breastplate', 'cuirass', 'shield',
  'wardrobe', 'chiffonier', 'shoji',
])

export interface Guess {
  label: string
  score: number
}

/** Decides from the classifier's top guesses: the label to flag, or null. Pure, so it is tested. */
export function verdict(guesses: Guess[]): string | null {
  if (!guesses.length) return null
  if (guesses.some((g) => CLOTHING.has(g.label) && g.score >= CLOTHING_SCORE)) return null
  const top = guesses[0]
  return top.score >= FLAG_SCORE && !CLOTHING.has(top.label) ? top.label : null
}

type Classifier = import('@mediapipe/tasks-vision').ImageClassifier
let loading: Promise<Classifier> | null = null

function load(): Promise<Classifier> {
  loading ??= (async () => {
    const [fileset, model, vision] = await Promise.all([
      loadFileset(),
      fetchCheckedFrom(MODEL.base, MODEL.name, MODEL),
      import('@mediapipe/tasks-vision'),
    ])
    return vision.ImageClassifier.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: model },
      runningMode: 'IMAGE',
      maxResults: 5,
    })
  })().catch((e) => {
    loading = null
    throw e
  })
  return loading
}

/** The label to flag for this photo, or null (clothing, unsure, or the check could not run). */
export async function checkPhoto(file: Blob): Promise<string | null> {
  try {
    const [classifier, bitmap] = await Promise.all([load(), createImageBitmap(file)])
    try {
      const result = classifier.classify(bitmap)
      const guesses = (result.classifications[0]?.categories ?? []).map((c) => ({ label: c.categoryName, score: c.score }))
      return verdict(guesses)
    } finally {
      bitmap.close()
    }
  } catch {
    return null
  }
}
