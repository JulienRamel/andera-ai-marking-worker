import { defineFunction } from '@andera-top/worker-core'
import { log } from '@andera-top/worker-core/dist/utils/logger'
import { readImage } from '../helpers/input'
import { addAiLabel } from '../helpers/label'
import { signImage } from '../helpers/signature'
import { addWatermark } from '../helpers/watermark'

export const markImage = defineFunction({
  description: 'Mark an AI-generated image: invisible watermark, "made with AI" label and C2PA signature. Call it last: any later change breaks the signature.',
  params: {
    image: { type: 'string', description: 'PNG, JPEG or WebP image, in base64.', required: true },
  },
  config: { timeout: 20000, maxRetries: 1, logResult: false },
  handler: async params => {
    const start = performance.now()
    const { buffer } = await readImage(params.image)
    const watermarked = addAiLabel(await addWatermark(buffer))
    const watermarkedAt = performance.now()
    const signed = await signImage(watermarked)
    const end = performance.now()
    const timings = { watermarkMs: Math.round(watermarkedAt - start), signatureMs: Math.round(end - watermarkedAt) }
    log('[MARK_IMAGE]', `Marked in ${Math.round(end - start)}ms`, timings)

    return { image: signed.toString('base64'), mimeType: 'image/png', ...timings }
  },
})
