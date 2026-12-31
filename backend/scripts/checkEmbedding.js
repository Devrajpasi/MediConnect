import 'dotenv/config'
import { getAiConfig } from '../ai/config.js'
import { createLlmProvider } from '../ai/providers/index.js'

// Dev-only smoke test for EMBEDDING_MODEL. Prints only vector length, L2 norm and
// success/failure — never the API key, request URL, prompt, or raw response.
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run checkEmbedding in production')
  process.exit(1)
}

const FAKE_SENTENCE = 'FAKE LAB SENTENCE: Glucose 95 mg/dL, report date 2026-01-15.'

const main = async () => {
  const config = getAiConfig()
  if (!config.embedding.model) {
    console.log('success: false (EMBEDDING_MODEL is not configured)')
    return
  }

  try {
    const provider = createLlmProvider(config)
    const [vector] = await provider.embedTexts([FAKE_SENTENCE], {
      taskType: 'RETRIEVAL_DOCUMENT'
    })
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0))
    console.log(`success: true, vectorLength: ${vector.length}, l2Norm: ${norm.toFixed(6)}`)
  } catch (error) {
    // Only print a safe status code, never upstream bodies, URLs, headers or keys.
    console.log(`success: false, status: ${error?.statusCode || 502}`)
  }
}

await main()
