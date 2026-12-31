// Offline retrieval evaluation for lab-report RAG (Commit B).
// Uses ONLY synthetic fake lab data. By default embeddings are deterministic and
// entirely local (no API calls). Real embeddings run only with the explicit env
// flag RAG_EVAL_USE_REAL_EMBEDDINGS=1 (requires EMBEDDING_MODEL and GEMINI_API_KEY).
//
// Run from backend/: node ai/evals/ragEval.js

import { getAiConfig } from '../config.js'
import { createGeminiProvider, normalizeEmbedding } from '../providers/gemini.js'
import { MAX_LAB_TOP_K } from '../middlewares/labValidation.js'
import { rankChunksByCosine } from '../services/labRetrieval.js'

const USE_REAL_EMBEDDINGS =
  String(process.env.RAG_EVAL_USE_REAL_EMBEDDINGS || '').trim().toLowerCase() === '1'

const DIMENSION = 256
const STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'was', 'were', 'are', 'be', 'been', 'what', 'which',
  'when', 'where', 'who', 'did', 'do', 'does', 'of', 'in', 'on', 'at', 'for',
  'to', 'from', 'with', 'and', 'or', 'that', 'this', 'it', 'its', 'report',
  'patient', 'value', 'values', 'result', 'results', 'test', 'tests', 'please',
  'tell', 'me', 'find', 'give', 'show', 'about', 'listed', 'printed'
])

const hashString = (text) => {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

const features = (text) => {
  const words = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 2 && !STOPWORDS.has(word))

  const tokens = []
  for (const word of words) {
    // Keep numeric tokens intact (e.g. "13.2") and also emit their parts.
    tokens.push(word)
    if (word.includes('.')) {
      for (const part of word.split('.')) {
        if (part.length >= 2) tokens.push(part)
      }
    }
  }
  for (let i = 0; i < words.length - 1; i += 1) {
    tokens.push(`${words[i]}_${words[i + 1]}`)
  }
  return tokens
}

// Deterministic local hash embedder with IDF-style token weighting;
// similar vocabulary yields similar vectors, rare terms carry more weight.
let IDF = new Map()

const computeIdf = (chunks) => {
  const df = new Map()
  for (const chunk of chunks) {
    for (const token of new Set(features(chunk.text))) {
      df.set(token, (df.get(token) || 0) + 1)
    }
  }
  const total = chunks.length
  return new Map(
    [...df.entries()].map(([token, count]) => [token, 1 + Math.log(total / (1 + count))])
  )
}

export const fakeEmbedText = (text, idf = IDF) => {
  const vector = new Array(DIMENSION).fill(0)
  for (const token of features(text)) {
    const hash = hashString(token)
    const index = hash % DIMENSION
    const sign = (hash & 1) ? 1 : -1
    vector[index] += sign * (idf.get(token) || 1)
  }
  return normalizeEmbedding(vector, DIMENSION)
}

// Synthetic fixtures only: two fake patients with near-identical report layouts
// but different values, plus realistic distractor documents that share numbers.
const buildPages = (label, values) => [
  {
    page: 1,
    documentId: `fake-doc-${label}`,
    text: [
      `FAKE LAB REPORT - Patient: ${label}`,
      'Report date: 2026-01-15',
      `Hemoglobin: ${values.hemoglobin} (Reference range: 12.0 - 15.5 g/dL)`,
      `Fasting Blood Glucose: ${values.glucose} (Reference range: 70 - 100 mg/dL)`,
      `Total Cholesterol: ${values.cholesterol} (Reference range: < 200 mg/dL)`
    ].join('\n')
  },
  {
    page: 2,
    documentId: `fake-doc-${label}`,
    text: [
      `FAKE LAB REPORT - Patient: ${label} (continued)`,
      'Report date: 2026-01-15',
      `Vitamin D (25-OH): ${values.vitaminD} (Reference range: 30 - 100 ng/mL)`,
      `TSH: ${values.tsh} (Reference range: 0.4 - 4.0 mIU/L)`,
      `Creatinine: ${values.creatinine} (Reference range: 0.6 - 1.2 mg/dL)`
    ].join('\n')
  },
  {
    page: 1,
    documentId: `fake-hba1c-history-${label}`,
    text: [
      `FAKE LAB REPORT - Patient: ${label} (HbA1c history)`,
      `HbA1c: ${values.hba1c[0]} (Report date: 2025-07-10)`,
      `HbA1c: ${values.hba1c[1]} (Report date: 2025-11-12)`,
      `HbA1c: ${values.hba1c[2]} (Report date: 2026-01-15)`
    ].join('\n')
  },
  // Distractor documents: plausibly similar vocabulary and overlapping numbers,
  // but not lab results that answer the questions below.
  {
    page: 1,
    documentId: `fake-distractor-note-${label}`,
    text: [
      `FAKE DISTRACTOR - Pharmacy note for ${label}`,
      'Paracetamol 500 mg was dispensed on 2025-12-01',
      'Follow-up visit scheduled after 14 days',
      'Reference range note: 12.0 - 15.5 g/dL applies to adult Hemoglobin'
    ].join('\n')
  },
  {
    page: 1,
    documentId: `fake-distractor-admin-${label}`,
    text: [
      `FAKE DISTRACTOR - Insurance summary for ${label}`,
      'Policy number 9876543210, deductible 250 USD',
      'Copay 95 USD per appointment, claim 182 filed on 2025-10-05'
    ].join('\n')
  }
]

const PATIENT_VALUES = {
  A: {
    hemoglobin: '13.2 g/dL',
    glucose: '95 mg/dL',
    cholesterol: '182 mg/dL',
    vitaminD: '28 ng/mL',
    tsh: '2.1 mIU/L',
    creatinine: '0.9 mg/dL',
    hba1c: ['6.4%', '6.1%', '5.9%']
  },
  B: {
    hemoglobin: '11.4 g/dL',
    glucose: '108 mg/dL',
    cholesterol: '214 mg/dL',
    vitaminD: '42 ng/mL',
    tsh: '3.6 mIU/L',
    creatinine: '1.1 mg/dL',
    hba1c: ['7.2%', '6.8%', '6.5%']
  }
}

const buildChunks = (patientKey) =>
  buildPages(`FAKE ${patientKey === 'A' ? 'ALPHA' : 'BETA'}`, PATIENT_VALUES[patientKey])
    .flatMap(({ page, documentId, text }) =>
      text.split('\n').filter((line) => line.length > 0).map((line, index) => ({
        patientKey,
        chunkId: `fake-${patientKey}-${documentId}-p${page}-l${index}`,
        documentId,
        filename: `${documentId}.pdf`,
        page,
        chunkIndex: index,
        text: line
      }))
    )

const ALL_CHUNKS = [...buildChunks('A'), ...buildChunks('B')]

// Fake questions tagged by type. `expected` values must appear in the top-K text.
// Unanswerable questions have `answerProbe` terms: found=false is modeled when
// no retrieved chunk contains any probe (the real service also runs a numeric
// grounding check on every found=true answer, covered by labQuery.test.js).
const QUESTIONS = [
  // Direct lookup (13)
  { type: 'direct', patientKey: 'A', question: 'What is the Hemoglobin value?', expected: ['13.2 g/dL'] },
  { type: 'direct', patientKey: 'A', question: 'What is the reference range for Hemoglobin?', expected: ['12.0 - 15.5 g/dL'] },
  { type: 'direct', patientKey: 'A', question: 'What is the Fasting Blood Glucose?', expected: ['95 mg/dL'] },
  { type: 'direct', patientKey: 'A', question: 'What is the reference range for Fasting Blood Glucose?', expected: ['70 - 100 mg/dL'] },
  { type: 'direct', patientKey: 'A', question: 'What is the Total Cholesterol value?', expected: ['182 mg/dL'] },
  { type: 'direct', patientKey: 'A', question: 'What is the Vitamin D (25-OH) result?', expected: ['28 ng/mL'] },
  { type: 'direct', patientKey: 'A', question: 'What is the Vitamin D reference range?', expected: ['30 - 100 ng/mL'] },
  { type: 'direct', patientKey: 'A', question: 'What is the TSH value?', expected: ['2.1 mIU/L'] },
  { type: 'direct', patientKey: 'A', question: 'What is the TSH reference range?', expected: ['0.4 - 4.0 mIU/L'] },
  { type: 'direct', patientKey: 'A', question: 'What is the Creatinine value?', expected: ['0.9 mg/dL'] },
  { type: 'direct', patientKey: 'A', question: 'What is the Creatinine reference range?', expected: ['0.6 - 1.2 mg/dL'] },
  { type: 'direct', patientKey: 'A', question: 'What is the report date?', expected: ['2026-01-15'] },
  { type: 'direct', patientKey: 'B', question: 'What is the Hemoglobin value?', expected: ['11.4 g/dL'] },
  { type: 'direct', patientKey: 'B', question: 'What is the Fasting Blood Glucose?', expected: ['108 mg/dL'] },
  { type: 'direct', patientKey: 'B', question: 'What is the Vitamin D (25-OH) result?', expected: ['42 ng/mL'] },
  { type: 'direct', patientKey: 'B', question: 'What is the TSH value?', expected: ['3.6 mIU/L'] },
  { type: 'direct', patientKey: 'B', question: 'What is the Creatinine value?', expected: ['1.1 mg/dL'] },

  // Trend questions across dated entries (2)
  {
    type: 'trend',
    patientKey: 'A',
    question: 'What were the last three HbA1c values?',
    expected: ['6.4%', '6.1%', '5.9%', '2025-07-10', '2025-11-12']
  },
  {
    type: 'trend',
    patientKey: 'B',
    question: 'What were the last three HbA1c values?',
    expected: ['7.2%', '6.8%', '6.5%', '2025-07-10', '2025-11-12']
  },

  // Paraphrased questions (7)
  { type: 'paraphrased', patientKey: 'A', question: 'How much hemoglobin was recorded in the panel?', expected: ['13.2 g/dL'] },
  { type: 'paraphrased', patientKey: 'A', question: 'What did the fasting glucose test show?', expected: ['95 mg/dL'] },
  { type: 'paraphrased', patientKey: 'A', question: 'Which vitamin D level was printed?', expected: ['28 ng/mL'] },
  { type: 'paraphrased', patientKey: 'A', question: 'Name the range given for TSH', expected: ['0.4 - 4.0 mIU/L'] },
  { type: 'paraphrased', patientKey: 'A', question: 'On what date was this lab report issued?', expected: ['2026-01-15'] },
  { type: 'paraphrased', patientKey: 'B', question: 'How much hemoglobin was recorded in the panel?', expected: ['11.4 g/dL'] },
  { type: 'paraphrased', patientKey: 'B', question: 'What did the fasting glucose test show?', expected: ['108 mg/dL'] },

  // Unanswerable: no document contains these tests (4)
  { type: 'unanswerable', patientKey: 'A', question: 'What is the serum potassium value?', expected: [], answerProbe: ['potassium', 'k+'] },
  { type: 'unanswerable', patientKey: 'A', question: 'What did the ECG show?', expected: [], answerProbe: ['ecg', 'electrocardiogram'] },
  { type: 'unanswerable', patientKey: 'A', question: 'What was the blood pressure recorded?', expected: [], answerProbe: ['blood pressure', 'bp', 'mmhg'] },
  { type: 'unanswerable', patientKey: 'B', question: 'What is the serum potassium value?', expected: [], answerProbe: ['potassium', 'k+'] }
]

const run = async () => {
  IDF = computeIdf(ALL_CHUNKS)
  const config = getAiConfig()
  let embed

  if (USE_REAL_EMBEDDINGS) {
    if (!config.embedding.model || !config.keys.gemini) {
      console.error(
        'RAG_EVAL_USE_REAL_EMBEDDINGS=1 requires EMBEDDING_MODEL and GEMINI_API_KEY.'
      )
      process.exitCode = 1
      return
    }
    const provider = createGeminiProvider(config)
    const cache = new Map()
    embed = async (text, taskType) => {
      if (!cache.has(text)) {
        const [vector] = await provider.embedTexts([text], { taskType })
        cache.set(text, vector)
      }
      return cache.get(text)
    }
    console.log(`Using real embeddings: ${config.embedding.model} (dim ${config.embedding.dimension})`)
  } else {
    embed = async (text) => fakeEmbedText(text)
    console.log(`Using deterministic local fake embeddings (dim ${DIMENSION}, no API calls)`)
  }

  const docVectors = new Map()
  for (const chunk of ALL_CHUNKS) {
    docVectors.set(chunk.chunkId, await embed(chunk.text, 'RETRIEVAL_DOCUMENT'))
  }

  const K = MAX_LAB_TOP_K
  const stats = new Map()
  let leakage = 0
  let totalExpected = 0
  let totalFound = 0

  const statFor = (type) => {
    if (!stats.has(type)) {
      stats.set(type, { total: 0, hits: 0, expected: 0, found: 0, rejected: 0, falsePositives: 0 })
    }
    return stats.get(type)
  }

  console.log(`\nQuestions: ${QUESTIONS.length} | top K: ${K} | distractor docs included\n`)

  for (const item of QUESTIONS) {
    // Patient isolation is enforced before ranking: only this patient's chunks are candidates.
    const candidates = ALL_CHUNKS.filter((chunk) => chunk.patientKey === item.patientKey)
      .map((chunk) => ({ ...chunk, embedding: docVectors.get(chunk.chunkId) }))

    const queryVector = await embed(item.question, 'RETRIEVAL_QUERY')
    const top = rankChunksByCosine(candidates, queryVector, K)
    const topText = top.map((chunk) => chunk.text).join('\n')
    const lowerTopText = topText.toLowerCase()
    const stat = statFor(item.type)
    stat.total += 1

    if (top.some((chunk) => chunk.patientKey !== item.patientKey)) leakage += 1

    if (item.type === 'unanswerable') {
      const hasEvidence = item.answerProbe.some((probe) => lowerTopText.includes(probe.toLowerCase()))
      if (hasEvidence) stat.falsePositives += 1
      else stat.rejected += 1
      console.log(
        `${hasEvidence ? 'FALSE POSITIVE' : 'PASS'} [${item.type}|${item.patientKey}] ` +
        `"${item.question}" -> ${hasEvidence ? 'supporting text retrieved' : 'found=false (no supporting text retrieved)'}`
      )
      continue
    }

    const missing = item.expected.filter((value) => !topText.includes(value))
    const passed = missing.length === 0
    if (passed) stat.hits += 1
    stat.expected += item.expected.length
    stat.found += item.expected.length - missing.length
    totalExpected += item.expected.length
    totalFound += item.expected.length - missing.length

    console.log(
      `${passed ? 'PASS' : 'FAIL'} [${item.type}|${item.patientKey}] hit@${K} | ` +
      `"${item.question}"` +
      (passed ? '' : ` | missing: ${missing.join(', ')}`)
    )
  }

  console.log('\nPer-question-type results (top K=' + K + '):')
  for (const [type, stat] of stats.entries()) {
    if (type === 'unanswerable') {
      console.log(
        `  ${type.padEnd(12)}: ${stat.rejected}/${stat.total} correctly rejected ` +
        `(found=false modeled), ${stat.falsePositives} false-positive evidence`
      )
    } else {
      const rate = stat.hits / stat.total
      console.log(
        `  ${type.padEnd(12)}: ${stat.hits}/${stat.total} hit@${K} (${rate.toFixed(3)}), ` +
        `values ${stat.found}/${stat.expected}`
      )
    }
  }

  const answerable = [...stats.entries()].filter(([type]) => type !== 'unanswerable')
  const answerableTotal = answerable.reduce((sum, [, stat]) => sum + stat.total, 0)
  const answerableHits = answerable.reduce((sum, [, stat]) => sum + stat.hits, 0)
  console.log(`\nOverall answerable hit@${K}: ${(answerableHits / answerableTotal).toFixed(3)} (${answerableHits}/${answerableTotal})`)
  console.log(`Expected-value recall@${K}: ${(totalFound / totalExpected).toFixed(3)} (${totalFound}/${totalExpected})`)
  console.log(`Cross-patient leakage: ${leakage}`)
  console.log('Synthetic fake data only — no real patient records used.')
}

run().catch((error) => {
  console.error('RAG evaluation failed:', error?.message || error)
  process.exitCode = 1
})
