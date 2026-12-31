import { AppError } from '../../utils/AppError.js'
import { SUPPORTED_PROVIDERS, assertProviderConfigured, getAiConfig } from '../config.js'
import { createGeminiProvider } from './gemini.js'

const PROVIDER_FACTORIES = {
  gemini: (config, options) => createGeminiProvider(config, options),
  openai: () => {
    throw new AppError(
      501,
      'LLM provider "openai" is reserved but not wired yet. Set LLM_PROVIDER=gemini.'
    )
  },
  claude: () => {
    throw new AppError(
      501,
      'LLM provider "claude" is reserved but not wired yet. Set LLM_PROVIDER=gemini.'
    )
  }
}

export const createLlmProvider = (config = getAiConfig(), options = {}) => {
  assertProviderConfigured(config)

  const factory = PROVIDER_FACTORIES[config.provider]
  if (!factory || !SUPPORTED_PROVIDERS.includes(config.provider)) {
    throw new AppError(500, 'Unsupported LLM_PROVIDER configuration')
  }

  return factory(config, options)
}
