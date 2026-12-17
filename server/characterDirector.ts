import { GoogleGenAI } from '@google/genai';
import type {
  AiCharacterRecord,
  CameraMovementId,
  CinematicStyleId,
  DialogueLineSpec,
  PromptDirectorBrief,
  StudioLanguage,
  VoiceGender,
} from '../src/types/studio';

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

function detectScriptLanguage(text: string, preferred?: StudioLanguage): StudioLanguage {
  if (/[\u0980-\u09FF]/.test(text) || /\bbengali\b|\bbangla\b/i.test(text)) return 'bn-IN';
  if (/[\u0900-\u097F]/.test(text) || /\bhindi\b/i.test(text)) return 'hi-IN';
  return preferred ?? 'en-US';
}

function inferBgmMood(
  prompt: string,
  style: CinematicStyleId
): PromptDirectorBrief['bgmMood'] {
  const lower = prompt.toLowerCase();
  if (/\b(train|railway|locomotive|tracks|rail)\b/.test(lower)) return 'train-rails';
  if (/\b(forest|ocean|wind|mountain|river|bird|wildlife|nature)\b/.test(lower)) return 'nature-wind';
  if (style === 'horror') return 'horror-suspense';
  if (style === 'action') return 'action-pulse';
  if (style === 'comedy') return 'comedy-light';
  if (style === 'romance') return 'romantic-warm';
  if (style === 'educational-animation' || style === 'pregnancy-fetal' || style === 'anatomy-3d') {
    return 'educational-calm';
  }
  return 'cinema-drama';
}

/**
 * Deterministic fallback parser guarantees dialogue & voiceover strings like
 * `Hindi Voiceover: "..."` or `Character: "..."` are NEVER silently lost even offline.
 */
export function buildFallbackDirectorBrief(params: {
  prompt: string;
  style: CinematicStyleId;
  character?: AiCharacterRecord;
  dialogueLanguage?: StudioLanguage;
  dialogueGender?: VoiceGender;
  dialogueScript?: string;
}): PromptDirectorBrief {
  const raw = params.prompt.trim();
  const explicitScript = params.dialogueScript?.trim() || '';
  const dialogueLines: DialogueLineSpec[] = [];

  if (explicitScript) {
    dialogueLines.push({
      speaker: params.character?.name || 'Narrator',
      gender: params.dialogueGender ?? params.character?.voiceGender ?? 'female',
      language: detectScriptLanguage(explicitScript + ' ' + raw, params.dialogueLanguage ?? params.character?.preferredLanguage),
      text: explicitScript,
      emotion: params.style === 'horror' ? 'tense' : params.style === 'comedy' ? 'cheerful' : 'natural',
    });
  } else {
    // Extract inline patterns like: Hindi Voiceover: "..." / Bengali Dialogue: "..." / Riya says: "..."
    const labeledPattern =
      /(?:(hindi|bengali|bangla|english|voiceover|narration|dialogue|[A-Z][a-z]+)\s*(?:voiceover|voice|narration|dialogue|says)?\s*:\s*)?[""\u201c]([^""\u201d]{4,500})[""\u201d]/gi;
    let match: RegExpExecArray | null;
    while ((match = labeledPattern.exec(raw)) !== null) {
      const label = (match[1] || 'Narrator').trim();
      const spoken = match[2].trim();
      const isNarrator = /hindi|bengali|bangla|english|voiceover|narration|dialogue/i.test(label);
      const speaker = isNarrator ? params.character?.name || 'Narrator' : label;
      const genderGuess: VoiceGender =
        params.dialogueGender ??
        (/\b(woman|girl|mother|queen|princess|priya|riya|ananya|meera|sita|she|her|female)\b/i.test(label + ' ' + raw)
          ? 'female'
          : /\b(man|boy|father|king|prince|rahul|arjun|amit|abir|rishi|he|him|male)\b/i.test(label + ' ' + raw)
          ? 'male'
          : params.character?.voiceGender ?? 'female');

      dialogueLines.push({
        speaker,
        gender: genderGuess,
        language: detectScriptLanguage(label + ' ' + spoken, params.dialogueLanguage),
        text: spoken,
      });
    }
  }

  const isNarratorOnly =
    dialogueLines.length > 0 &&
    (/\b(voiceover|voice\s*over|narration|voice\s*only)\b/i.test(raw) || Boolean(explicitScript));

  const requestedCharacters = params.character
    ? [`${params.character.name} (${params.character.ageGroup}, ${params.character.facialFeatures}, ${params.character.hairStyle}, wearing ${params.character.outfit})`]
    : [];

  const unsupportedWarnings: string[] = [];
  if (/\b(shah rukh|salman|virat|modi|trump|elon|taylor swift|celebrity|actor|actress|deepfake)\b/i.test(raw)) {
    unsupportedWarnings.push(
      'Real-person celebrity likenesses are restricted or unsupported on open-source diffusion models and will NOT be silently swapped with an unrelated face.'
    );
  }

  const characterLockClause =
    requestedCharacters.length > 0
      ? `STRICT CHARACTER LOCK: Depict ONLY ${requestedCharacters.join('; ')}. Never add unrelated extra people, random faces, or substitute characters.`
      : 'STRICT SUBJECT LOCK: Depict ONLY the exact subject(s) described by the user. Do NOT insert unrequested people, celebrities, or random bystanders.';

  const lockedPrompt = `${raw.replace(/\s+/g, ' ')}. ${characterLockClause}`;

  return {
    requestedCharacters,
    forbiddenAdditions: ['unrequested random people', 'unrelated celebrities', 'extra background crowds unless requested'],
    dialogueLines,
    hasSpokenDialogue: dialogueLines.length > 0,
    isTalkingFaceClip: dialogueLines.length > 0 && !isNarratorOnly && (requestedCharacters.length > 0 || /\b(speaking|talking|says|man|woman|character|person|boy|girl)\b/i.test(raw)),
    actionSummary: raw.slice(0, 240),
    environmentSummary: params.character?.background || 'As specified verbatim in user prompt',
    bgmMood: inferBgmMood(raw, params.style),
    sfxCues: [],
    unsupportedWarnings,
    lockedPrompt,
  };
}

/**
 * Uses Gemini 4 Hydrogen (free tier) to strictly preserve requested characters, exact spoken dialogue,
 * scene actions, and emotional style while rejecting accidental character drift.
 */
export async function analyzePromptForProduction(params: {
  prompt: string;
  style: CinematicStyleId;
  character?: AiCharacterRecord;
  dialogueLanguage?: StudioLanguage;
  dialogueGender?: VoiceGender;
  dialogueScript?: string;
}): Promise<PromptDirectorBrief> {
  const fallback = buildFallbackDirectorBrief(params);
  if (!ai) {
    return fallback;
  }

  try {
    const charContext = params.character
      ? `Selected Character Profile from User: Name="${params.character.name}", Gender="${params.character.gender}", Age="${params.character.ageGroup}", Face="${params.character.facialFeatures}", Hair="${params.character.hairStyle}", Outfit="${params.character.outfit}", Environment="${params.character.background}", Voice="${params.character.voiceGender}"`
      : 'No saved character preset attached.';

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction:
        'You are a precision film continuity director. CRITICAL RULES: (1) List ONLY the exact character(s) requested in the user prompt—leave requestedCharacters=[] if the prompt has zero human characters (e.g. a train or object). NEVER invent, swap, or add celebrities or extra people. (2) Extract every spoken dialogue or voiceover line VERBATIM in its original script/language (Hindi hi-IN, Bengali bn-IN, or English en-US), inferring suitable speaker gender (male/female) and emotion. (3) Set isTalkingFaceClip=true ONLY when a character on-camera speaks directly; set false for narration/voiceover over vehicles, objects, or scenery. (4) Produce a lockedPrompt preserving the exact user prompt actions/environment with strict character identity consistency and explicit exclusion of random extra people.',
      input: [
        `User Prompt: """${params.prompt}"""`,
        `Explicit Dialogue Override: "${params.dialogueScript ?? ''}"`,
        `Preferred Language: ${params.dialogueLanguage ?? 'auto'} · Preferred Voice Gender: ${params.dialogueGender ?? 'auto'}`,
        `Style Genre: ${params.style}`,
        charContext,
      ].join('\n'),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            requestedCharacters: { type: 'array', items: { type: 'string' } },
            forbiddenAdditions: { type: 'array', items: { type: 'string' } },
            dialogueLines: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  speaker: { type: 'string' },
                  gender: { type: 'string', enum: ['female', 'male'] },
                  language: { type: 'string', enum: ['en-US', 'hi-IN', 'bn-IN'] },
                  text: { type: 'string' },
                  emotion: { type: 'string' },
                },
                required: ['speaker', 'gender', 'language', 'text'],
              },
            },
            hasSpokenDialogue: { type: 'boolean' },
            isTalkingFaceClip: { type: 'boolean' },
            actionSummary: { type: 'string' },
            environmentSummary: { type: 'string' },
            bgmMood: {
              type: 'string',
              enum: [
                'none',
                'cinema-drama',
                'action-pulse',
                'horror-suspense',
                'comedy-light',
                'romantic-warm',
                'educational-calm',
                'train-rails',
                'nature-wind',
              ],
            },
            sfxCues: { type: 'array', items: { type: 'string' } },
            unsupportedWarnings: { type: 'array', items: { type: 'string' } },
            lockedPrompt: { type: 'string' },
          },
          required: [
            'requestedCharacters',
            'forbiddenAdditions',
            'dialogueLines',
            'hasSpokenDialogue',
            'isTalkingFaceClip',
            'actionSummary',
            'environmentSummary',
            'bgmMood',
            'sfxCues',
            'unsupportedWarnings',
            'lockedPrompt',
          ],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<PromptDirectorBrief>;
    // Ensure deterministic dialogue extraction is never dropped if Gemini omitted a quoted voiceover line
    const finalDialogue =
      Array.isArray(parsed.dialogueLines) && parsed.dialogueLines.length > 0
        ? parsed.dialogueLines
        : fallback.dialogueLines;

    return {
      requestedCharacters:
        Array.isArray(parsed.requestedCharacters) && parsed.requestedCharacters.length > 0
          ? parsed.requestedCharacters
          : fallback.requestedCharacters,
      forbiddenAdditions: parsed.forbiddenAdditions ?? fallback.forbiddenAdditions,
      dialogueLines: finalDialogue,
      hasSpokenDialogue: finalDialogue.length > 0,
      isTalkingFaceClip: Boolean(parsed.isTalkingFaceClip ?? fallback.isTalkingFaceClip),
      actionSummary: parsed.actionSummary || fallback.actionSummary,
      environmentSummary: parsed.environmentSummary || fallback.environmentSummary,
      bgmMood: parsed.bgmMood || fallback.bgmMood,
      sfxCues: Array.isArray(parsed.sfxCues) ? parsed.sfxCues : [],
      unsupportedWarnings: Array.from(
        new Set([...(parsed.unsupportedWarnings ?? []), ...fallback.unsupportedWarnings])
      ),
      lockedPrompt: parsed.lockedPrompt || fallback.lockedPrompt,
    };
  } catch {
    return fallback;
  }
}

export interface PromptAssistantResult {
  enhancedPrompt: string;
  suggestedCamera: CameraMovementId;
  suggestedDialogue: string;
  charactersDetected: string[];
  continuitySummary: string;
}

/**
 * Smart Story & Prompt Assistant: enhances a user prompt concisely in a single cohesive paragraph
 * while preserving exact characters, setting, story beat, and dialogue without generating repetitive scene lists.
 */
export async function assistPromptWithDirector(params: {
  prompt: string;
  style: CinematicStyleId;
  character?: AiCharacterRecord;
  dialogueLanguage?: StudioLanguage;
}): Promise<PromptAssistantResult> {
  const baseBrief = buildFallbackDirectorBrief({
    prompt: params.prompt,
    style: params.style,
    character: params.character,
    dialogueLanguage: params.dialogueLanguage,
  });

  const lower = params.prompt.toLowerCase();
  const heuristicCamera: CameraMovementId = lower.includes('drone') || lower.includes('aerial')
    ? 'drone-shot'
    : lower.includes('close')
    ? 'close-up-macro'
    : lower.includes('zoom in')
    ? 'zoom-in'
    : lower.includes('pan')
    ? 'pan-right'
    : lower.includes('walk') || lower.includes('run') || lower.includes('train')
    ? 'tracking-follow'
    : 'cinematic-movement';

  const fallbackResult: PromptAssistantResult = {
    enhancedPrompt: `${params.prompt.trim().replace(/\s+/g, ' ')}. Grounded ${params.style.replace(/-/g, ' ')} cinematography with consistent subject identity, natural lighting, authentic environment motion, and strict exclusion of unrelated people.`,
    suggestedCamera: heuristicCamera,
    suggestedDialogue: baseBrief.dialogueLines.map((d) => d.text).join(' '),
    charactersDetected: baseBrief.requestedCharacters,
    continuitySummary: `Preserves ${params.character ? params.character.name : 'exact requested subjects'}, action continuity, and scene atmosphere.`,
  };

  if (!ai) {
    return fallbackResult;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction:
        'You are an AI filmmaking assistant. Refine the user prompt into ONE concise, vivid cinematic direction paragraph (max 90 words). STRICT RULES: Keep ONLY the exact characters/subjects requested (never add celebrities or extra people), follow the exact story/setting, suggest the best camera movement enum, preserve any spoken Hindi/Bengali/English dialogue, and NEVER repeat the prompt across multiple numbered scene blocks.',
      input: [
        `Original Prompt: """${params.prompt}"""`,
        `Style: ${params.style}`,
        `Character Preset: ${params.character ? `${params.character.name} (${params.character.gender}, ${params.character.facialFeatures}, ${params.character.outfit})` : 'None'}`,
        `Language: ${params.dialogueLanguage ?? 'auto'}`,
      ].join('\n'),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            enhancedPrompt: { type: 'string' },
            suggestedCamera: {
              type: 'string',
              enum: [
                'auto',
                'zoom-in',
                'zoom-out',
                'pan-left',
                'pan-right',
                'tilt-up',
                'tilt-down',
                'dolly-in',
                'dolly-out',
                'tracking-follow',
                'drone-shot',
                'close-up-macro',
                'wide-angle',
                'cinematic-movement',
                'first-person-view',
                'third-person-view',
              ],
            },
            suggestedDialogue: { type: 'string' },
            charactersDetected: { type: 'array', items: { type: 'string' } },
            continuitySummary: { type: 'string' },
          },
          required: ['enhancedPrompt', 'suggestedCamera', 'suggestedDialogue', 'charactersDetected', 'continuitySummary'],
        },
      },
    });
    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<PromptAssistantResult>;
    return {
      enhancedPrompt: parsed.enhancedPrompt?.trim() || fallbackResult.enhancedPrompt,
      suggestedCamera: parsed.suggestedCamera || fallbackResult.suggestedCamera,
      suggestedDialogue: parsed.suggestedDialogue ?? fallbackResult.suggestedDialogue,
      charactersDetected: Array.isArray(parsed.charactersDetected) ? parsed.charactersDetected : fallbackResult.charactersDetected,
      continuitySummary: parsed.continuitySummary || fallbackResult.continuitySummary,
    };
  } catch {
    return fallbackResult;
  }
}

