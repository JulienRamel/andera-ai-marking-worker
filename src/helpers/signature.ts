import { Builder, CallbackSigner, Context, Reader } from '@contentauth/c2pa-node'
import { createPrivateKey, KeyObject, sign, X509Certificate } from 'crypto'
import { readFile } from 'fs/promises'
import { rootCertificates } from 'tls'
import { warn } from '@andera-top/worker-core/dist/utils/logger'
import { config } from '../config'
import { AI_SOURCE_TYPE } from './label'
import { WATERMARK_ALGORITHM, watermarkBits } from './watermark'

const TIMESTAMP_TIMEOUT = 3000
const CERTIFICATE_FAILURES = ['signingCredential.untrusted', 'signingCredential.expired']

let privateKey: KeyObject | null = null
let certificates: Buffer[] = []
let signer = { organization: '', name: '' }
let signContext: Context
let readContext: Context

export async function loadSigner() {
  const pem = await readFile(config.marking.certificatePath, 'utf8')
  const chain: string[] = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? []
  const key = createPrivateKey(await readFile(config.marking.privateKeyPath))
  const [certificate] = chain
  if (!certificate || !new X509Certificate(certificate).checkPrivateKey(key)) throw new Error('The signing key does not match the certificate')
  if (key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error('The signing key must be an EC P-256 key')

  // The authority that issued the certificate comes last: our own signatures are the only ones to trust
  const trustAnchors = chain[chain.length - 1]
  // Never fetch anything for a file: verified images come from anyone
  const verify = { remoteManifestFetch: false, ocspFetch: false }
  signContext = new Context({
    core: { timeStampRequestAttempts: 1, timeStampRequestTimeoutInMs: TIMESTAMP_TIMEOUT },
    builder: { thumbnail: { enabled: false } },
    verify: { ...verify, verifyAfterSign: false },
  } as any)
  // The trusted time proves that a signature was made before its certificate expired
  readContext = new Context({
    trust: { trustAnchors },
    tsaTrust: { trustAnchors: rootCertificates.join('\n') },
    verify: { ...verify, verifyTrust: true, verifyTimestampTrust: true },
  } as any)
  signer = subjectOf(new X509Certificate(certificate))
  certificates = chain.map(item => Buffer.from(item))
  privateKey = key
}

export function unloadSigner() {
  privateKey = null
}

export function isSignerLoaded() {
  return privateKey !== null
}

export async function signImage(png: Buffer) {
  const { timestampUrl } = config.marking
  if (!timestampUrl) return signWith(png)
  try {
    return await signWith(png, timestampUrl)
  } catch (error) {
    // An image without the trusted time is better than no image: our own time stays in the signature
    warn('[SIGNATURE]', 'Signed without the time authority:', error instanceof Error ? error.message : error)
    return signWith(png)
  }
}

async function signWith(png: Buffer, timestampUrl?: string) {
  const key = privateKey
  if (!key) throw new Error('Signing key not loaded')

  const generator = { name: config.marking.generatorName }
  const when = new Date().toISOString()
  const builder = await Builder.withJsonAsync(
    {
      claim_generator_info: [generator],
      format: 'image/png',
      assertions: [
        {
          label: 'c2pa.actions.v2',
          data: {
            actions: [
              { action: 'c2pa.created', digitalSourceType: AI_SOURCE_TYPE, softwareAgent: generator, when },
              { action: 'c2pa.watermarked.bound', softwareAgent: { name: 'TrustMark' }, when },
            ],
          },
        },
        { label: 'c2pa.soft-binding', data: { alg: WATERMARK_ALGORITHM, blocks: [{ scope: {}, value: `0*${watermarkBits()}` }] } },
      ],
    } as any,
    signContext
  )
  const callbackSigner = CallbackSigner.newSigner(
    { alg: 'es256', certs: certificates, reserveSize: 20000, tsaUrl: timestampUrl, directCoseHandling: false },
    async data => sign('sha256', data, { key, dsaEncoding: 'ieee-p1363' })
  )
  const output: { buffer: Buffer | null } = { buffer: null }
  await builder.signAsync(callbackSigner, { buffer: png, mimeType: 'image/png' }, output)
  if (!output.buffer) throw new Error('Signing returned no image')
  return output.buffer
}

// 'valid': signed by us and unchanged. 'modified': the file changed after a signature. 'other': unchanged, but signed by
// someone else, or by an expired certificate without a trusted time
export async function readSignature(image: Buffer, mimeType: string) {
  let store: any
  try {
    const reader = await Reader.fromAsset({ buffer: image, mimeType }, readContext)
    store = reader?.json()
  } catch {
    return { status: 'none' as const }
  }
  if (!store?.active_manifest) return { status: 'none' as const }

  const signature = store.manifests?.[store.active_manifest]?.signature_info
  const details = { signedBy: signature?.issuer as string | undefined, signedAt: signature?.time as string | undefined }
  // The same authority may certify other companies: its word on the name of the signer counts too
  const ours = signature?.issuer === signer.organization && signature?.common_name === signer.name
  if (store.validation_state === 'Trusted') return { status: ours ? ('valid' as const) : ('other' as const), ...details }

  const failures: { code: string }[] = store.validation_results?.activeManifest?.failure ?? []
  const onlyCertificate = failures.length > 0 && failures.every(failure => CERTIFICATE_FAILURES.includes(failure.code))
  return { status: onlyCertificate ? ('other' as const) : ('modified' as const), ...details }
}

function subjectOf(certificate: X509Certificate) {
  const field = (name: string) => certificate.subject.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1] ?? ''
  return { organization: field('O'), name: field('CN') }
}
