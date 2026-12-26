import { FunctionInputError } from '@andera-top/worker-core/dist/dynamic/functionRunner'
import sharp from 'sharp'
import { config } from '../config'

const MIME_TYPES: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }

export async function readImage(base64: string) {
  const buffer = Buffer.from(base64, 'base64')
  // sharp throws at once on an empty buffer, and rejects on an unreadable one
  const { format, width, height } = await (async () => sharp(buffer, { limitInputPixels: false }).metadata())().catch(() => ({
    format: '',
    width: 0,
    height: 0,
  }))
  const mimeType = MIME_TYPES[format ?? '']
  if (!mimeType) throw new FunctionInputError('The image must be a PNG, JPEG or WebP file')
  if (width * height > config.marking.maxPixels) throw new FunctionInputError(`The image must not exceed ${config.marking.maxPixels} pixels`)
  return { buffer, mimeType }
}
