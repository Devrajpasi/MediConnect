import { LAB_CHUNK_OVERLAP, LAB_CHUNK_SIZE } from '../middlewares/labValidation.js'

const LAB_ROW_RE = /[A-Za-z].*\d/
const UNIT_OR_RANGE_RE = /(\d\s*[-–—]\s*\d|\b(?:mg|mmol|umol|µmol|g|kg|ml|L|%|U|IU|ng|pg|mm|cm|bpm|mmHg|cells|ratio)\b)/i
const NEW_TEST_ROW_RE = /[A-Za-z]{2,}.*\d/

const isLabRow = (line) => LAB_ROW_RE.test(line) && UNIT_OR_RANGE_RE.test(line)

// Group lines into atomic blocks so a lab row and its continuation lines
// (units, reference range, flag, date) are not split across chunks.
const toBlocks = (text) => {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  const blocks = []
  for (const line of lines) {
    const previous = blocks[blocks.length - 1]
    if (
      previous &&
      isLabRow(previous) &&
      !NEW_TEST_ROW_RE.test(line) &&
      (previous.length + 1 + line.length) <= LAB_CHUNK_SIZE
    ) {
      blocks[blocks.length - 1] = `${previous}\n${line}`
    } else {
      blocks.push(line)
    }
  }
  return blocks
}

const overlapFromBlocks = (blocks, overlap) => {
  let tail = ''
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const candidate = blocks[index] + (tail ? `\n${tail}` : '')
    if (candidate.length > overlap) break
    tail = candidate
  }
  if (tail) return tail
  const last = blocks[blocks.length - 1] || ''
  return last.slice(-overlap).trim()
}

// Page-aware chunking: ~800 chars with ~100 overlap, never crossing a page boundary.
export const chunkLabPages = (pages = [], {
  chunkSize = LAB_CHUNK_SIZE,
  overlap = LAB_CHUNK_OVERLAP
} = {}) => {
  const chunks = []
  let chunkIndex = 0

  const makeChunk = (page, text) => {
    const clean = text.trim()
    if (!clean) return null
    const chunk = { page, chunkIndex, text: clean }
    chunkIndex += 1
    chunks.push(chunk)
    return chunk
  }

  for (const entry of pages) {
    const page = Number(entry?.page)
    if (!Number.isInteger(page) || page < 1) continue
    const blocks = toBlocks(entry?.text)
    if (!blocks.length) continue

    let currentBlocks = []
    let currentLength = 0
    let carry = ''

    const flush = () => {
      if (!currentBlocks.length) return
      makeChunk(page, [carry, ...currentBlocks].filter(Boolean).join('\n'))
      carry = overlapFromBlocks(currentBlocks, overlap)
      currentBlocks = []
      currentLength = carry.length
    }

    for (const block of blocks) {
      // Hard-split unusually long single blocks while keeping tail overlap.
      if (block.length > chunkSize) {
        flush()
        let start = 0
        while (start < block.length) {
          const slice = block.slice(start, start + chunkSize)
          const emitted = makeChunk(page, [carry, slice].filter(Boolean).join('\n'))
          carry = emitted ? overlapFromBlocks([slice], overlap) : ''
          start += chunkSize - overlap
          if (start >= block.length) break
        }
        continue
      }

      const separator = currentBlocks.length ? 1 : (carry ? 1 : 0)
      if (currentLength + separator + block.length > chunkSize && currentBlocks.length) {
        flush()
      }
      currentBlocks.push(block)
      currentLength = [carry, ...currentBlocks].filter(Boolean).join('\n').length
    }
    flush()
  }

  return chunks
}
