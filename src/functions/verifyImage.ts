import { defineFunction } from '@andera-top/worker-core'
import { readImage } from '../helpers/input'
import { readSignature } from '../helpers/signature'
import { hasWatermark } from '../helpers/watermark'

export const verifyImage = defineFunction({
  description: 'Tell whether an image was marked by this worker, from its C2PA signature and its invisible watermark.',
  params: {
    image: { type: 'string', description: 'PNG, JPEG or WebP image, in base64.', required: true },
  },
  config: { timeout: 20000, maxRetries: 0 },
  handler: async (params, context) => {
    const { buffer, mimeType } = await readImage(params.image)
    const [signature, watermark] = await Promise.all([readSignature(buffer, mimeType), hasWatermark(buffer, context?.signal)])

    return { marked: watermark || signature.status === 'valid', watermark, signature }
  },
})
