/**
 * Centralized PII & secret redaction utility applied to all logs,
 * OpenTelemetry span attributes, persisted telemetry, and agent outputs.
 */

interface RedactionRule {
  readonly name: string;
  readonly pattern: RegExp;
  readonly replacement: string;
}

const REDACTION_RULES: readonly RedactionRule[] = [
  {
    name: 'google_api_key',
    pattern: /\bAIza[0-9A-Za-z_-]{30,}\b/g,
    replacement: '[REDACTED_API_KEY]',
  },
  {
    name: 'bearer_token',
    pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}\b/gi,
    replacement: 'Bearer [REDACTED_TOKEN]',
  },
  {
    name: 'email',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]',
  },
  {
    name: 'ssn',
    pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
    replacement: '[REDACTED_SSN]',
  },
  {
    name: 'credit_card',
    pattern: /\b(?:\d[ -]*?){13,19}\b/g,
    replacement: '[REDACTED_CARD]',
  },
  {
    name: 'phone',
    pattern:
      /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/g,
    replacement: '[REDACTED_PHONE]',
  },
  {
    name: 'passport_number',
    pattern: /\b(?:passport(?:\s*(?:no|number|#))?\s*[:#-]?\s*)[A-Z0-9]{6,10}\b/gi,
    replacement: 'passport [REDACTED_PASSPORT]',
  },
  {
    name: 'street_address',
    pattern:
      /\b\d{1,5}\s+[A-Za-z0-9.\s]{2,30}\s+(?:Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Drive|Dr|Lane|Ln|Court|Ct|Way)\b\.?/gi,
    replacement: '[REDACTED_ADDRESS]',
  },
];

const SENSITIVE_FIELD_NAMES: ReadonlySet<string> = new Set([
  'email',
  'phone',
  'phonenumber',
  'mobile',
  'address',
  'streetaddress',
  'password',
  'secret',
  'token',
  'apikey',
  'authorization',
  'creditcard',
  'ssn',
  'passport',
  'dob',
  'dateofbirth',
  'birthdate',
]);

export interface RedactionResult {
  readonly redactedText: string;
  readonly redactionCount: number;
  readonly matchedCategories: readonly string[];
}

/** Redacts PII and secrets from arbitrary text while tracking matched categories. */
export function redactPiiWithMetadata(input: string): RedactionResult {
  let output = input;
  let totalMatches = 0;
  const matched: string[] = [];

  for (const rule of REDACTION_RULES) {
    const matches = output.match(rule.pattern);
    if (matches && matches.length > 0) {
      totalMatches += matches.length;
      matched.push(rule.name);
      output = output.replace(rule.pattern, rule.replacement);
    }
  }

  return {
    redactedText: output,
    redactionCount: totalMatches,
    matchedCategories: matched,
  };
}

/** Convenience wrapper returning redacted text only. */
export function redactPii(input: string): string {
  return redactPiiWithMetadata(input).redactedText;
}

/** Recursively redacts PII from structured objects prior to logging or persistence. */
export function redactObject<T>(value: T, depth = 0): T {
  if (depth > 8 || value == null) {
    return value;
  }
  if (typeof value === 'string') {
    return redactPii(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactObject(item, depth + 1)) as T;
  }
  if (typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (SENSITIVE_FIELD_NAMES.has(normalizedKey)) {
        cleaned[key] = '[REDACTED_FIELD]';
      } else {
        cleaned[key] = redactObject(entry, depth + 1);
      }
    }
    return cleaned as T;
  }
  return value;
}
