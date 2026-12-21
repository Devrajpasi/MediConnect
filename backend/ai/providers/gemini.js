import { AppError } from '../../utils/AppError.js'

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models'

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

export const createGeminiProvider = (config, { fetchImpl = fetch } = {}) => {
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

  return {
    name: 'gemini',
    model,
    generate
  }
}
