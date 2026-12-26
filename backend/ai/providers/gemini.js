import { AppError } from '../../utils/AppError.js'
import { LAB_EMBEDDING_BATCH_SIZE } from '../middlewares/labValidation.js'

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models'
const MAX_EMBEDDING_RETRIES = 3
const EMBEDDING_RETRY_BASE_MS = 500

const EMBEDDING_TASK_TYPES = new Set([
  'RETRIEVAL_DOCUMENT',
  'RETRIEVAL_QUERY',
  'QUESTION_ANSWERING',
  'SEMANTIC_SIMILARITY'
])

// MRL embeddings can be truncated to a smaller prefix (default 768).
// Always L2-normalize after truncation so cosine ranking stays consistent.
export const normalizeEmbedding = (values, dimension) => {
  if (!Array.isArray(values) || !values.length) {
    throw new AppError(502, 'AI provider returned an invalid embedding')
  }
  const truncated = values.slice(0, dimension)
  const norm = Math.sqrt(truncated.reduce((sum, value) => sum + value * value, 0))
  if (!Number.isFinite(norm) || norm === 0) {
    throw new AppError(502, 'AI provider returned an invalid embedding')
  }
  return truncated.map((value) => value / norm)
}

// Free Gemini tier may use prompts to improve Google products; use only fake data there.
const embedTextForModel = (text, { embeddingModel, taskType, title }) => {
  if (embeddingModel.startsWith('gemini-embedding-2')) {
    // Embeddings 2 does not support taskType; it uses task prefixes in the text.
    if (taskType === 'RETRIEVAL_DOCUMENT') {
      return `title: ${title || 'none'} | text: ${text}`
    }
    return `task: question answering | query: ${text}`
  }
  return text
}

const redactSecret = (text, secret) => {
  let output = String(text || '')
  if (secret) output = output.split(secret).join('[REDACTED]')
  return output.replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]')
}

const toGeminiContents = (messages = []) => {
  const contents = []

  for (const msg of messages) {
    if (msg.role === 'user') {
      contents.push({
        role: 'user',
        parts: [{ text: String(msg.text || '') }]
      })
      continue
    }

    if (msg.role === 'assistant') {
      if (Array.isArray(msg.rawModelParts) && msg.rawModelParts.length) {
        contents.push({ role: 'model', parts: msg.rawModelParts })
        continue
      }

      const parts = []
      if (msg.text) parts.push({ text: String(msg.text) })
      if (Array.isArray(msg.toolCalls)) {
        for (const call of msg.toolCalls) {
          parts.push({
            functionCall: {
              name: call.name,
              args: call.args || {}
            }
          })
        }
      }
      if (parts.length) contents.push({ role: 'model', parts })
      continue
    }

    if (msg.role === 'tool' && Array.isArray(msg.toolResults)) {
      const parts = msg.toolResults.map((entry) => ({
        functionResponse: {
          name: entry.name,
          response: { result: entry.result }
        }
      }))
      if (parts.length) contents.push({ role: 'user', parts })
    }
  }

  return contents
}

const toGeminiTools = (tools = []) => {
  if (!tools.length) return undefined
  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters
      }))
    }
  ]
}

const normalizeGeminiResponse = (data) => {
  const candidate = data?.candidates?.[0]
  const parts = candidate?.content?.parts || []

  const textParts = []
  const toolCalls = []

  for (const part of parts) {
    if (typeof part.text === 'string' && !part.thought) {
      textParts.push(part.text)
    } else if (part.functionCall && part.functionCall.name) {
      toolCalls.push({
        id: part.functionCall.id || `${part.functionCall.name}_${toolCalls.length}`,
        name: part.functionCall.name,
        args: part.functionCall.args && typeof part.functionCall.args === 'object'
          ? part.functionCall.args
          : {}
      })
    }
  }

  return {
    text: textParts.join('\n').trim(),
    toolCalls,
    finishReason: candidate?.finishReason || 'UNKNOWN',
    usage: data?.usageMetadata || null,
    rawModelParts: parts
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export const createGeminiProvider = (config, { fetchImpl = fetch, sleep = defaultSleep } = {}) => {
  const apiKey = config?.keys?.gemini
  const model = config?.model
  const timeoutMs = config?.timeoutMs || 20000

  if (!model) {
    throw new AppError(503, 'AI model is not configured on the server (set LLM_MODEL)')
  }
  if (!apiKey) {
    throw new AppError(503, 'AI provider credentials are not configured on the server')
  }

  // Never include the API key in the URL; send it only in x-goog-api-key header.
  const endpoint = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`

  const generate = async ({
    systemPrompt,
    messages = [],
    tools = [],
    temperature = 0.2,
    responseMimeType,
    responseSchema
  }) => {
    const body = {
      contents: toGeminiContents(messages),
      generationConfig: {
        temperature,
        ...(responseMimeType ? { responseMimeType } : {}),
        ...(responseSchema ? { responseSchema } : {})
      }
    }

    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: String(systemPrompt) }] }
    }

    const geminiTools = toGeminiTools(tools)
    if (geminiTools) body.tools = geminiTools

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    let response
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(body),
        signal: controller.signal
      })
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw new AppError(504, 'AI provider request timed out')
      }
      throw new AppError(502, 'Unable to reach AI provider')
    } finally {
      clearTimeout(timer)
    }

    if (!response.ok) {
      // Do not log request URLs, headers, API keys, or raw upstream payloads.
      let upstreamReason = ''
      try {
        const errorJson = await response.json()
        upstreamReason = redactSecret(errorJson?.error?.status || '', apiKey)
      } catch {
        // Ignore unparseable error bodies.
      }
      const statusSuffix = upstreamReason ? ` (${upstreamReason})` : ''
      throw new AppError(
        502,
        `AI provider returned an error (HTTP ${response.status})${statusSuffix}`
      )
    }

    let data
    try {
      data = await response.json()
    } catch {
      throw new AppError(502, 'AI provider returned an invalid response')
    }

    return normalizeGeminiResponse(data)
  }

  const embedTexts = async (texts, {
    taskType = 'RETRIEVAL_DOCUMENT',
    title,
    batchSize = LAB_EMBEDDING_BATCH_SIZE
  } = {}) => {
    const embeddingModel = config?.embedding?.model
    const dimension = config?.embedding?.dimension || 768

    if (!embeddingModel) {
      throw new AppError(503, 'Embedding model is not configured on the server (set EMBEDDING_MODEL)')
    }
    if (!EMBEDDING_TASK_TYPES.has(taskType)) {
      throw new AppError(400, 'Unsupported embedding task type')
    }
    if (!Array.isArray(texts) || !texts.length) return []

    // API key stays in the header only; URLs and keys are never logged.
    const embeddingEndpoint = `${GEMINI_BASE_URL}/${encodeURIComponent(embeddingModel)}:batchEmbedContents`

    const embedBatch = async (batch) => {
      const useTaskType = !embeddingModel.startsWith('gemini-embedding-2')
      const body = {
        requests: batch.map((text) => ({
          model: `models/${embeddingModel}`,
          content: {
            parts: [{ text: embedTextForModel(text, { embeddingModel, taskType, title }) }]
          },
          embedContentConfig: {
            ...(useTaskType ? { taskType } : {}),
            outputDimensionality: dimension,
            autoTruncate: true
          }
        }))
      }

      for (let attempt = 0; attempt < MAX_EMBEDDING_RETRIES; attempt += 1) {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), timeoutMs)
        let response
        try {
          response = await fetchImpl(embeddingEndpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey
            },
            body: JSON.stringify(body),
            signal: controller.signal
          })
        } catch (error) {
          if (error?.name === 'AbortError') {
            throw new AppError(504, 'Embedding request timed out')
          }
          throw new AppError(502, 'Unable to reach embedding provider')
        } finally {
          clearTimeout(timer)
        }

        if (response.status === 429 && attempt < MAX_EMBEDDING_RETRIES - 1) {
          await sleep(EMBEDDING_RETRY_BASE_MS * (2 ** attempt))
          continue
        }

        if (!response.ok) {
          let upstreamReason = ''
          try {
            const errorJson = await response.json()
            upstreamReason = redactSecret(errorJson?.error?.status || '', apiKey)
          } catch {
            // Ignore unparseable error bodies.
          }
          const statusSuffix = upstreamReason ? ` (${upstreamReason})` : ''
          throw new AppError(
            response.status === 429 ? 429 : 502,
            `Embedding provider returned an error (HTTP ${response.status})${statusSuffix}`
          )
        }

        let data
        try {
          data = await response.json()
        } catch {
          throw new AppError(502, 'Embedding provider returned an invalid response')
        }
        if (!Array.isArray(data?.embeddings) || data.embeddings.length !== batch.length) {
          throw new AppError(502, 'Embedding provider returned an invalid response')
        }
        return data.embeddings.map((entry) => normalizeEmbedding(entry?.values, dimension))
      }

      throw new AppError(429, 'Embedding provider rate limit reached; try again shortly')
    }

    const results = []
    for (let index = 0; index < texts.length; index += batchSize) {
      const batch = texts.slice(index, index + batchSize)
      results.push(...(await embedBatch(batch)))
    }
    return results
  }

  return {
    name: 'gemini',
    model,
    generate,
    embedTexts
  }
}
