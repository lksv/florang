/**
 * Type definitions for CREDIT_RATES.json
 */
declare const _default: {
  _comment: string
  _credit_definition: string
  _last_updated: string
  rates: {
    text_input_tokens_per_credit: number
    text_output_tokens_per_credit: number
    cached_tokens_per_credit: number
    audio_input_tokens_per_credit: number
    audio_output_tokens_per_credit: number
    function_call_base: number
  }
  pricing_table: {
    text_input: { price_per_1m_tokens: number; credits_per_dollar: number }
    cached_input: { price_per_1m_tokens: number; credits_per_dollar: number }
    text_output: { price_per_1m_tokens: number; credits_per_dollar: number }
    audio_input: { price_per_1m_tokens: number; credits_per_dollar: number }
    cached_audio_input: { price_per_1m_tokens: number; credits_per_dollar: number }
    audio_output: { price_per_1m_tokens: number; credits_per_dollar: number }
  }
}

export default _default
