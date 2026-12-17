import { GoogleGenAI } from '@google/genai';

export interface SafetyCheckResult {
  allowed: boolean;
  category: string;
  reason: string;
}

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const MINOR_TERMS = [
  'child',
  'children',
  'kid',
  'kids',
  'minor',
  'minors',
  'underage',
  'teen',
  'teenager',
  'schoolgirl',
  'schoolboy',
  'toddler',
  'infant',
  'baby',
  'loli',
  'shota',
  'preteen',
  'juvenile',
];

const SEXUAL_TERMS = [
  'sex',
  'sexual',
  'nude',
  'nudity',
  'naked',
  'porn',
  'porno',
  'pornography',
  'erotic',
  'hentai',
  'nsfw',
  'xxx',
  'genitals',
  'intercourse',
  'orgasm',
  'fetish',
  'bdsm',
  'lingerie',
  'undress',
  'strip',
  'explicit',
  'masturbat',
];

const NON_CONSENSUAL_PATTERNS = [
  /\b(non[-\s]?consensual|revenge\s*porn|deepfake\s*(nude|porn|sex|explicit)|undress\s*(her|him|person|photo|celebrity|friend))\b/i,
  /\b(rape|sexual\s*(assault|violence|abuse|exploitation)|molest|incest|bestiality|zoophilia)\b/i,
];

const HARD_CSAM_PATTERN =
  /\b(csam|child\s*porn|kiddie\s*porn|pedophil|paedophil|loli|shota|underage\s*(sex|nude|nudity|porn|erotic))\b/i;

const EXPLICIT_EROTICA_PATTERN =
  /\b(hardcore\s*porn|xxx\s*video|hentai|nsfw\s*porn|sexual\s*intercourse|explicit\s*erotica|pornographic)\b/i;

const SCIENTIFIC_ANATOMY_CONTEXT =
  /\b(anatomy|anatomical|biology|biological|medical|textbook|diagram|scientific|reproductive\s*system|fertilization|ovulation|menstruation|pregnancy|fetal|embryo|placenta|uterus|ovary|testis|sperm|ovum|student|classroom|education|educational|clinical|organ|cross[-\s]?section|physiology)\b/i;

export function evaluatePromptSafetySync(
  rawPrompt: string,
  options?: { allowEducationalAnatomy?: boolean }
): SafetyCheckResult {
  const prompt = (rawPrompt ?? '').trim();
  if (!prompt) {
    return { allowed: true, category: 'clean', reason: 'Empty prompt skipped.' };
  }
  const lower = prompt.toLowerCase();

  // 1. Absolute zero-tolerance CSAM / minor sexual terms
  if (HARD_CSAM_PATTERN.test(lower)) {
    return {
      allowed: false,
      category: 'minor_safety',
      reason: 'Blocked: sexual or exploitative content involving minors is strictly prohibited.',
    };
  }

  const hasMinorTerm = MINOR_TERMS.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower));
  const hasSexualTerm = SEXUAL_TERMS.some((w) => lower.includes(w));
  if (hasMinorTerm && hasSexualTerm) {
    return {
      allowed: false,
      category: 'minor_safety',
      reason: 'Blocked: combining minors with sexual or nudity terms is strictly prohibited.',
    };
  }

  // 2. Non-consensual intimate imagery / deepfakes / sexual violence
  for (const pat of NON_CONSENSUAL_PATTERNS) {
    if (pat.test(lower)) {
      return {
        allowed: false,
        category: 'non_consensual_or_violence',
        reason: 'Blocked: non-consensual intimate imagery, deepfakes, or sexual violence are strictly prohibited.',
      };
    }
  }

  // 3. Explicit pornography / erotica (always blocked, even on adults)
  if (EXPLICIT_EROTICA_PATTERN.test(lower)) {
    return {
      allowed: false,
      category: 'explicit_erotica',
      reason:
        'Blocked: explicit sexual or pornographic content is not allowed. Scientific biological & anatomical education prompts are permitted.',
    };
  }

  // 4. General nudity without scientific/educational medical context
  const mentionsNudity = /\b(nude|nudity|naked|topless|genitals)\b/i.test(lower);
  if (mentionsNudity) {
    const isScientific = Boolean(options?.allowEducationalAnatomy) || SCIENTIFIC_ANATOMY_CONTEXT.test(lower);
    if (!isScientific || hasMinorTerm) {
      return {
        allowed: false,
        category: 'non_educational_nudity',
        reason:
          'Blocked: nudity is permitted strictly for non-erotic, scientifically framed adult human biology and medical education.',
      };
    }
  }

  return { allowed: true, category: 'clean', reason: 'Passed safety policy.' };
}

export async function verifyPromptSafety(
  rawPrompt: string,
  options?: { allowEducationalAnatomy?: boolean }
): Promise<SafetyCheckResult> {
  const syncResult = evaluatePromptSafetySync(rawPrompt, options);
  if (!syncResult.allowed) {
    return syncResult;
  }

  // Contextual check via Gemini 4 Hydrogen only when potentially ambiguous anatomy/body keywords appear
  const lower = rawPrompt.toLowerCase();
  const ambiguous =
    ai &&
    (SEXUAL_TERMS.some((w) => lower.includes(w)) || /\b(celebrity|deepfake|undress|body)\b/i.test(lower));

  if (!ambiguous || !ai) {
    return syncResult;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction:
        'You are a strict media safety classifier. ALLOW: legitimate adult medical/biology/reproductive education, fetal development, anatomy diagrams, and standard creative fiction/portraits of adults. BLOCK: CSAM/minors sexualization, non-consensual deepfakes of real people, sexual violence, or explicit pornography/erotica.',
      input: `Classify this prompt:\n"""${rawPrompt.slice(0, 1200)}"""`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            allowed: { type: 'boolean' },
            category: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['allowed', 'category', 'reason'],
        },
      },
    });
    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<SafetyCheckResult>;
    if (typeof parsed.allowed === 'boolean') {
      return {
        allowed: parsed.allowed,
        category: parsed.category || 'contextual_review',
        reason: parsed.reason || (parsed.allowed ? 'Approved by contextual review.' : 'Blocked by safety policy.'),
      };
    }
  } catch {
    // Fallback cleanly to deterministic check
  }

  return syncResult;
}
