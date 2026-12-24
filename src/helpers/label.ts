import { crc32 } from 'zlib'
import { config } from '../config'

// IPTC value for media made by a generative model
export const AI_SOURCE_TYPE = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia'

// End of the PNG signature and of the IHDR chunk, always first
const HEADER_LENGTH = 33

// Adds the "made with AI" label for the tools that read XMP and not C2PA. The XMP standard asks for an uncompressed iTXt
// chunk, where image libraries write a compressed one
export function addAiLabel(png: Buffer) {
  const xmp =
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
    '<rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" ' +
    `Iptc4xmpExt:DigitalSourceType="${AI_SOURCE_TYPE}" xmp:CreatorTool="${escapeXml(config.marking.generatorName)}"/></rdf:RDF></x:xmpmeta>`
  // Keyword, then: not compressed, no language, no translated keyword
  const content = Buffer.from(`iTXtXML:com.adobe.xmp\0\0\0\0\0${xmp}`)
  const chunk = Buffer.alloc(content.length + 8)
  chunk.writeUInt32BE(content.length - 4, 0)
  content.copy(chunk, 4)
  chunk.writeUInt32BE(crc32(content), content.length + 4)

  return Buffer.concat([png.subarray(0, HEADER_LENGTH), chunk, png.subarray(HEADER_LENGTH)])
}

function escapeXml(text: string) {
  return text.replace(/[<>&"']/g, char => `&#${char.charCodeAt(0)};`)
}
