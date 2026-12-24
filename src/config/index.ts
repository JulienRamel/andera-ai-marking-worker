import { config as coreConfig } from '@andera-top/worker-core/dist/config'
import path from 'path'

interface MarkingWorkerConfig {
  marking: {
    modelsPath: string
    certificatePath: string
    privateKeyPath: string
    timestampUrl?: string
    generatorName: string
    watermarkId: string
    watermarkStrength: number
    maxPixels: number
  }
  port: number
  websocketPort: number
}

export type Config = typeof coreConfig & MarkingWorkerConfig

const root = path.resolve(__dirname, '../..')

export const config: Config = {
  ...coreConfig,
  marking: {
    modelsPath: path.resolve(root, process.env.MODELS_PATH || 'models'),
    certificatePath: path.resolve(root, process.env.SIGN_CERTIFICATE_PATH || 'certs/sign.pem'),
    privateKeyPath: path.resolve(root, process.env.SIGN_PRIVATE_KEY_PATH || 'certs/sign.key'),
    timestampUrl: process.env.TIMESTAMP_URL || undefined,
    generatorName: process.env.GENERATOR_NAME || '',
    watermarkId: process.env.WATERMARK_ID || '',
    watermarkStrength: Number(process.env.WATERMARK_STRENGTH || '0.95'),
    maxPixels: Number(process.env.MAX_PIXELS || '32000000'),
  },
  port: Number(process.env.PORT || '3000'),
  websocketPort: Number(process.env.WEBSOCKET_PORT || '3001'),
}
