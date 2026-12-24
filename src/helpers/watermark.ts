import { Trustmark } from '@contentauth/c2pa-node'
import sharp from 'sharp'
import { FunctionInputError } from '@andera-top/worker-core/dist/dynamic/functionRunner'
import { config } from '../config'

export const WATERMARK_ALGORITHM = 'com.adobe.trustmark.P'
// The watermark holds 40 bits with the strongest error correction: 5 ASCII characters
const ID_LENGTH = 5
// Part of the width and height kept around the center, for a screenshot with some of the page around the photo
const CENTER_CROPS = [0.95, 0.9, 0.85, 0.8]
// Enough to find the watermark (the model reads 224px), whatever the size of the image received
const SEARCH_SIZE = 1024
// The model needs gigabytes of memory for very thin images
const MAX_ASPECT_RATIO = 4

let trustmark: Trustmark | null = null

export async function loadWatermark() {
  if (!/^[\x21-\x7e]+$/.test(config.marking.watermarkId) || config.marking.watermarkId.length !== ID_LENGTH)
    throw new Error(`WATERMARK_ID must be ${ID_LENGTH} ASCII characters`)
  trustmark = await Trustmark.newTrustmark({ variant: 'P', version: 'BCH_SUPER', modelPath: config.marking.modelsPath })
}

export function unloadWatermark() {
  trustmark = null
}

export function isWatermarkLoaded() {
  return trustmark !== null
}

export function watermarkBits() {
  return [...config.marking.watermarkId].map(char => char.charCodeAt(0).toString(2).padStart(8, '0')).join('')
}

// Decodes any supported format to an upright PNG, the input TrustMark reads
async function toPng(image: Buffer) {
  return open(image).rotate().png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true })
}

// Returns a PNG with the invisible watermark
export async function addWatermark(image: Buffer) {
  const { data, info } = await toPng(image)
  const { width, height } = info
  if (Math.max(width / height, height / width) > MAX_ASPECT_RATIO)
    throw new FunctionInputError(`The image must not be more than ${MAX_ASPECT_RATIO} times longer than wide`)
  // Raw RGB pixels, without a header
  const pixels = await model().encode(data, config.marking.watermarkStrength, watermarkBits())
  if (pixels.length !== width * height * 3) throw new Error('Unexpected watermark output')

  const output = sharp(pixels, { raw: { width, height, channels: 3 } })
  // The watermark drops the transparency: put it back when there is some
  if (info.channels === 4 && !(await sharp(data).stats()).isOpaque) {
    const alpha = await sharp(data).extractChannel('alpha').raw().toBuffer()
    output.joinChannel(alpha, { raw: { width, height, channels: 1 } })
  }
  return output.png({ compressionLevel: 6 }).toBuffer()
}

export async function hasWatermark(image: Buffer, signal?: AbortSignal) {
  // A damaged file has no readable watermark
  const decoded = await open(image)
    .rotate()
    .resize({ width: SEARCH_SIZE, height: SEARCH_SIZE, fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .png({ compressionLevel: 1 })
    .toBuffer({ resolveWithObject: true })
    .catch(() => null)
  if (!decoded) return false
  const { data, info } = decoded
  if (await decodes(data)) return true

  // Screenshots: without the plain border first, then closer to the center
  const trimmed = await sharp(data)
    .trim()
    .png({ compressionLevel: 1 })
    .toBuffer()
    .catch(() => null)
  if (trimmed && (await decodes(trimmed))) return true

  for (const part of CENTER_CROPS) {
    signal?.throwIfAborted()
    const width = Math.round(info.width * part)
    const height = Math.round(info.height * part)
    const area = { left: Math.floor((info.width - width) / 2), top: Math.floor((info.height - height) / 2), width, height }
    if (width > 0 && height > 0 && (await decodes(await sharp(data).extract(area).png({ compressionLevel: 1 }).toBuffer()))) return true
  }
  return false
}

async function decodes(png: Buffer) {
  try {
    return (await model().decode(png)) === watermarkBits()
  } catch {
    // TrustMark throws when it finds no watermark
    return false
  }
}

function model() {
  if (!trustmark) throw new Error('Watermark model not loaded')
  return trustmark
}

function open(image: Buffer) {
  return sharp(image, { limitInputPixels: config.marking.maxPixels, failOn: 'error' })
}
