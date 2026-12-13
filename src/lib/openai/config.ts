const DEFAULT_TEXT_MODEL = "gpt-6.1-terra";
const MINI_TTS_MODEL = "gpt-4o-mini-tts";

function getReasoningEffort(value: string | undefined) {
  switch (value) {
    case "none":
    case "minimal":
    case "low":
    case "medium":
    case "high":
    case "xhigh":
    case "max":
      return value;
    default:
      return "low";
  }
}

export function getOpenAIConfig(env: NodeJS.ProcessEnv = process.env) {
  const speechModel = env.OPENAI_TTS_MODEL ?? MINI_TTS_MODEL;

  return {
    translationModel: env.OPENAI_TRANSLATION_MODEL ?? DEFAULT_TEXT_MODEL,
    analysisModel: env.OPENAI_TEXT_ANALYSIS_MODEL ?? DEFAULT_TEXT_MODEL,
    enrichmentModel: env.OPENAI_ENRICHMENT_MODEL ?? DEFAULT_TEXT_MODEL,
    reasoningEffort: getReasoningEffort(env.OPENAI_REASONING_EFFORT),
    speechModel,
    speechVoice: env.OPENAI_TTS_VOICE ?? "marin",
    speechUsesLegacyVoices: speechModel.startsWith("tts-1"),
    speechSupportsInstructions: speechModel.startsWith(MINI_TTS_MODEL),
  };
}
