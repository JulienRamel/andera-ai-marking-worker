import { defineService } from '@andera-top/worker-core'
import { log } from '@andera-top/worker-core/dist/utils/logger'
import { config } from '../config'
import { isSignerLoaded, loadSigner, unloadSigner } from '../helpers/signature'
import { isWatermarkLoaded, loadWatermark, unloadWatermark } from '../helpers/watermark'

// The model and the signing key stay in memory: marking an image only costs the work on that image
export default defineService({
  config: { restartOnFailure: true },
  start: async () => {
    const { generatorName, watermarkStrength, maxPixels } = config.marking
    if (!generatorName) throw new Error('GENERATOR_NAME is required')
    if (!(watermarkStrength > 0 && watermarkStrength <= 1)) throw new Error('WATERMARK_STRENGTH must be above 0, and 1 at most')
    if (!(maxPixels > 0)) throw new Error('MAX_PIXELS must be a positive number')
    await Promise.all([loadWatermark(), loadSigner()])
    log('[MARKING]', 'Watermark model and signing certificate loaded')
  },
  stop: async () => {
    unloadWatermark()
    unloadSigner()
  },
  status: async () => {
    if (!isWatermarkLoaded() || !isSignerLoaded()) throw new Error('Marking not ready')
    return { watermark: true, signer: true }
  },
}) as any
