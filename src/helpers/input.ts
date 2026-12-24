import sharp from 'sharp'
import { config } from '../config'

const MIME_TYPES: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }

export async function readImage(base64: string) {
  const buffer = Buffer.from(base64, 'base64')
  const { format } = await sharp(buffer, { limitInputPixels: config.marking.maxPixels })
    .metadata()
    .catch(() => ({ format: '' }))
  const mimeType = MIME_TYPES[format ?? '']
  if (!mimeType) throw new Error('The image must be a PNG, JPEG or WebP file')
  return { buffer, mimeType }
}
