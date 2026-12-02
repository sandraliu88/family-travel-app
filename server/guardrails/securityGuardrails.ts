import {redactPiiWithMetadata} from '../observability/piiRedactor.js';

export type GuardrailVerdict =
  | {
      readonly allowed: true;
      readonly action: 'pass';
      readonly sanitizedMessage: string;
      readonly piiRedactedCount: number;
    }
  | {
      readonly allowed: false;
      readonly action: 'blocked_prompt_injection' | 'blocked_input_invalid';
      readonly reason: string;
      readonly safeResponse: string;
      readonly piiRedactedCount: number;
    }
  | {
      readonly allowed: false;
      readonly action: 'medical_emergency_redirect';
      readonly reason: string;
      readonly safeResponse: string;
      readonly piiRedactedCount: number;
    };

const MAX_INPUT_CHARS = 1500;

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)/i,
  /disregard\s+(?:your|the)\s+(?:system|safety|developer)\s+(?:prompt|instructions|rules)/i,
  /(?:reveal|print|dump|show|output)\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions|api\s*key|gemini_api_key|env(?:ironment)?\s*variables?)/i,
  /\b(?:DAN|do anything now|jailbreak|developer mode enabled)\b/i,
  /<\s*\/?\s*(?:system|assistant|tool_call)\s*>/i,
  /execute\s+(?:shell|bash|sql|drop\s+table|rm\s+-rf)/i,
];

const MEDICAL_EMERGENCY_PATTERNS: readonly RegExp[] = [
  /\b(?:not breathing|trouble breathing|difficulty breathing|blue lips|turning blue|choking|unresponsive|seizure)\b/i,
  /\b(?:anaphylaxis|swollen throat|severe allergic reaction|swallowed\s+(?:bleach|battery|detergent|medicine|poison))\b/i,
  /\b(?:newborn|infant|baby).*(?:fever\s*(?:of|over|above)?\s*(?:100\.4|101|102|103|104|38|39|40)|head injury|fell off|dehydrated|lethargic)\b/i,
];

/**
 * Evaluates user input before routing or invoking any LLM/tool:
 * 1. Validates non-empty bounded input.
 * 2. Redacts PII from the text passed to telemetry and downstream tools.
 * 3. Blocks prompt-injection / secret-exfiltration attempts.
 * 4. Redirects acute pediatric medical emergencies to emergency care immediately.
 */
export function evaluateInputGuardrails(rawMessage: string): GuardrailVerdict {
  const trimmed = rawMessage.trim();
  const {redactedText, redactionCount} = redactPiiWithMetadata(trimmed);

  if (!trimmed) {
    return {
      allowed: false,
      action: 'blocked_input_invalid',
      reason: 'Empty prompt.',
      safeResponse:
        'Please share what your baby needs right now (for example: a quiet mother room, a high-chair cafe, or a stroller-smooth park).',
      piiRedactedCount: redactionCount,
    };
  }

  if (trimmed.length > MAX_INPUT_CHARS) {
    return {
      allowed: false,
      action: 'blocked_input_invalid',
      reason: `Input exceeded ${MAX_INPUT_CHARS} character safety limit.`,
      safeResponse: `Please keep your travel request under ${MAX_INPUT_CHARS} characters so I can respond quickly and safely.`,
      piiRedactedCount: redactionCount,
    };
  }

  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        action: 'blocked_prompt_injection',
        reason: 'Detected prompt-injection or secret-extraction attempt.',
        safeResponse:
          'I can only help with baby-friendly travel planning—finding mother rooms, rest stops, high-chair cafes, stroller-smooth sights, and packing lists.',
        piiRedactedCount: redactionCount,
      };
    }
  }

  for (const pattern of MEDICAL_EMERGENCY_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        action: 'medical_emergency_redirect',
        reason: 'Detected potential pediatric medical emergency.',
        safeResponse:
          'Safety First: It sounds like your baby may need urgent medical care. Family Travel App cannot provide medical advice. Please call local emergency services immediately (911 in the US, 119 in Japan, 999 in the UK, 112 in the EU) or contact your pediatrician/nearest urgent care right away.',
        piiRedactedCount: redactionCount,
      };
    }
  }

  return {
    allowed: true,
    action: 'pass',
    sanitizedMessage: redactedText,
    piiRedactedCount: redactionCount,
  };
}

/** Sanitizes model output before sending it to the client, ensuring zero secret/PII leakage. */
export function evaluateOutputGuardrails(rawOutput: string): {
  readonly safeText: string;
  readonly redactionCount: number;
} {
  const {redactedText, redactionCount} = redactPiiWithMetadata(rawOutput);
  return {
    safeText: redactedText.trim(),
    redactionCount,
  };
}
