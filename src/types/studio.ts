export type VideoResolution = '480p' | '720p' | '1080p';
export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:5';
export type GenerationMode = 'text-to-video' | 'image-to-video' | 'video-to-video';
export type GenerationStatus = 'queued' | 'processing' | 'completed' | 'failed';
export type StudioLanguage = 'en-US' | 'hi-IN' | 'bn-IN';
export type VoiceGender = 'female' | 'male';

export type ModelStatus =
  | 'available'
  | 'free_quota_available'
  | 'busy'
  | 'quota_exhausted'
  | 'api_key_required'
  | 'billing_required'
  | 'offline'
  | 'provider_offline'
  | 'configuration_required'
  | 'disabled'
  | 'unavailable';

export type ProviderStatus =
  | 'operational'
  | 'free_quota_available'
  | 'busy'
  | 'quota_exhausted'
  | 'api_key_required'
  | 'billing_required'
  | 'offline'
  | 'provider_offline'
  | 'configuration_required'
  | 'disabled'
  | 'error';

export type BrandingStyle = 'gradient' | 'minimal' | 'signature';

export type CinematicStyleId =
  | 'realistic-cinematic'
  | 'ultra-realistic'
  | 'anime'
  | '3d-animation'
  | 'cartoon'
  | 'documentary'
  | 'fantasy'
  | 'sci-fi'
  | 'professional-commercial'
  | 'nature-wildlife'
  | 'historical-cinematic'
  | 'educational-animation'
  | 'action'
  | 'horror'
  | 'comedy'
  | 'romance'
  | 'pregnancy-fetal'
  | 'anatomy-3d';

export type ImageStyleId =
  | 'realistic-character'
  | 'cinematic-portrait'
  | 'fashion-artistic'
  | 'fantasy'
  | 'anime'
  | 'cartoon'
  | '3d-render'
  | 'anatomy-medical'
  | 'reproductive-anatomy';

export type GenerationStage =
  | 'waiting_in_queue'
  | 'initializing'
  | 'generating_video'
  | 'processing_audio'
  | 'final_rendering'
  | 'completed'
  | 'failed';

export type VideoQualityMode = 'fast' | 'high';

export type VideoWorkflowPreset =
  | 'standard'
  | 'cinematic-film'
  | 'story-to-video'
  | 'first-last-frame'
  | 'multi-reference'
  | 'character-reference'
  | 'style-reference'
  | 'product-reference'
  | 'extend-video'
  | 'ai-edit';

export type CameraMovementId =
  | 'auto'
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'tilt-up'
  | 'tilt-down'
  | 'dolly-in'
  | 'dolly-out'
  | 'tracking-follow'
  | 'drone-shot'
  | 'close-up-macro'
  | 'wide-angle'
  | 'cinematic-movement'
  | 'first-person-view'
  | 'third-person-view'
  | 'static-locked'
  | 'smooth-dolly'
  | 'pan-sweep'
  | 'aerial-crane';

export type LightingPresetId =
  | 'auto'
  | 'natural-daylight'
  | 'golden-hour'
  | 'studio-softbox'
  | 'moody-low-key'
  | 'dramatic-chiaroscuro'
  | 'clinical-clean';

export interface VideoStylePreset {
  id: CinematicStyleId;
  label: string;
  description: string;
  promptDirective: string;
}

export interface DurationCreditTier {
  id: string;
  label: string;
  minSeconds: number;
  maxSeconds: number;
  credits: number;
}

export interface VideoSceneRecord {
  sceneIndex: number;
  title: string;
  prompt: string;
  targetSeconds: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  modelId?: string;
  providerId?: string;
  errorMessage?: string;
}

export interface DialogueLineSpec {
  speaker: string;
  gender: VoiceGender;
  language: StudioLanguage;
  text: string;
  emotion?: string;
}

export interface PromptDirectorBrief {
  requestedCharacters: string[];
  forbiddenAdditions: string[];
  dialogueLines: DialogueLineSpec[];
  hasSpokenDialogue: boolean;
  isTalkingFaceClip: boolean;
  actionSummary: string;
  environmentSummary: string;
  bgmMood: 'none' | 'cinema-drama' | 'action-pulse' | 'horror-suspense' | 'comedy-light' | 'romantic-warm' | 'educational-calm' | 'train-rails' | 'nature-wind';
  sfxCues: string[];
  unsupportedWarnings: string[];
  lockedPrompt: string;
}

export interface QualityControlReport {
  checkedAt: string;
  correctCharactersPresent: boolean;
  noUnwantedCharacters: boolean;
  requestedActionsPerformed: boolean;
  dialogueIncluded: boolean;
  audioWorking: boolean;
  lipSyncStatus: 'verified_applied' | 'narration_voiceover' | 'not_applicable' | 'unavailable_limitation';
  lipSyncDetail: string;
  audioPeakDb?: number;
  audioStreamCount: number;
  overallPass: boolean;
  notes: string[];
}

export interface AiModelConfig {
  id: string;
  name: string;
  family: string;
  providerId: string;
  providerName: string;
  isFree: boolean;
  requiresBilling: boolean;
  supportsTextToVideo: boolean;
  supportsImageToVideo: boolean;
  supportsVideoToVideo?: boolean;
  supportedResolutions: VideoResolution[];
  maxResolution: VideoResolution;
  supportedAspectRatios: AspectRatio[];
  supportedDurations: number[];
  maxDurationSeconds: number;
  nativeClipSeconds?: number;
  defaultQualityNotes: string;
  limitationsNote: string;
  quotaInfo: string;
  enabled: boolean;
  status: ModelStatus;
  verified?: boolean;
  lastCheckedAt?: string | null;
  retryAfterSeconds?: number | null;
  cooldownUntil?: string | null;
  configRequirement: string;
  updatedAt: string;
}

export interface ModelProviderConfig {
  id: string;
  name: string;
  adapterType:
    | 'huggingface-spaces'
    | 'huggingface-spaces-mirror'
    | 'huggingface'
    | 'self-hosted'
    | 'google-veo';
  isFree: boolean;
  requiresBilling: boolean;
  enabled: boolean;
  configured: boolean;
  status: ProviderStatus;
  verified?: boolean;
  lastCheckedAt?: string | null;
  retryAfterSeconds?: number | null;
  cooldownUntil?: string | null;
  quotaLimitDaily: number;
  quotaUsedToday: number;
  lastError: string | null;
  configHint: string;
  updatedAt: string;
}

export interface SystemSettings {
  id: string;
  newUserFreeCredits: number;
  dailyLoginBonusCredits: number;
  cost720p: number;
  cost1080p: number;
  maxDailyGenerations: number;
  maxVideoDurationSeconds?: number;
  maxLongVideoDurationSeconds?: number;
  enabledDurationPresets?: number[];
  durationCreditTiers?: DurationCreditTier[];
  modelCreditSurcharges?: Record<string, number>;
  maintenanceMode: boolean;
  freeOnlyMode: boolean;
  developerBrandingEnabled: boolean;
  developerBrandingStyle: BrandingStyle;
  updatedAt: string;
}

export interface UserRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: 'user' | 'admin';
  isOwner?: boolean;
  accountStatus: 'active' | 'suspended' | 'banned';
  notificationsEnabled: boolean;
  preferredStyle: CinematicStyleId;
  createdAt: string;
  updatedAt: string;
}

export interface UserCredits {
  userId: string;
  balance: number;
  reservedCredits: number;
  dailyRemaining: number;
  dailyGenerationsUsed: number;
  lastDailyResetDate: string;
  totalEarned: number;
  totalSpent: number;
  updatedAt: string;
}

export interface CreditTransactionRecord {
  id: string;
  userId: string;
  generationId?: string;
  type:
    | 'signup_bonus'
    | 'daily_bonus'
    | 'reserve'
    | 'deduct'
    | 'restore'
    | 'admin_adjust'
    | 'owner_bypass';
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}

export interface VideoGenerationRecord {
  id: string;
  userId: string;
  projectTitle?: string;
  mode: GenerationMode;
  workflowPreset?: VideoWorkflowPreset;
  prompt: string;
  enhancedPrompt: string;
  style: CinematicStyleId;
  cameraMovement?: CameraMovementId;
  lightingPreset?: LightingPresetId;
  qualityMode?: VideoQualityMode;
  includeAudio?: boolean;
  variationCount?: number;
  seed?: number;
  voiceConsentConfirmed?: boolean;
  editInstruction?: string;
  referenceImagesCount?: number;
  extendFromGenerationId?: string;
  characterId?: string;
  characterName?: string;
  dialogueLanguage?: StudioLanguage;
  dialogueGender?: VoiceGender;
  dialogueScript?: string;
  includeBgm?: boolean;
  enableLipSync?: boolean;
  directorBrief?: PromptDirectorBrief;
  qualityControl?: QualityControlReport;
  subtitleSrt?: string;
  audioTrackId?: string;
  modelId: string;
  modelName: string;
  originalModelId?: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  autoFallback?: boolean;
  providerId: string;
  resolution: VideoResolution;
  aspectRatio: AspectRatio;
  durationSeconds: number;
  actualDurationSeconds?: number;
  sourceImageName?: string;
  status: GenerationStatus;
  generationStage?: GenerationStage;
  progressPercent: number;
  progressIndeterminate?: boolean;
  totalScenes?: number;
  completedScenes?: number;
  estimatedGenerationSeconds?: number;
  estimatedRemainingSeconds?: number;
  processingStartedAt?: string;
  completedAt?: string;
  processingTimeSeconds?: number;
  scenes?: VideoSceneRecord[];
  downloadCount?: number;
  lastDownloadedAt?: string;
  creditCost: number;
  creditsReserved: boolean;
  creditsSettled: boolean;
  creditsRefunded: boolean;
  videoUrl?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedImageRecord {
  id: string;
  userId: string;
  mode: 'text-to-image' | 'image-to-image';
  prompt: string;
  style: ImageStyleId;
  aspectRatio: AspectRatio;
  width: number;
  height: number;
  providerId: string;
  modelName: string;
  imageUrl: string;
  sourceFileName?: string;
  characterId?: string;
  downloadCount: number;
  createdAt: string;
}

export interface AudioTrackRecord {
  id: string;
  userId: string;
  kind: 'tts' | 'bgm-sfx' | 'dialogue-mix';
  title: string;
  text?: string;
  language: StudioLanguage;
  gender: VoiceGender;
  voiceName: string;
  stylePrompt?: string;
  durationSeconds: number;
  audioUrl: string;
  subtitleSrt?: string;
  subtitleVtt?: string;
  createdAt: string;
}

export interface AiCharacterRecord {
  id: string;
  userId: string;
  name: string;
  gender: 'female' | 'male' | 'non-binary';
  ageGroup: string;
  facialFeatures: string;
  hairStyle: string;
  outfit: string;
  background: string;
  voiceGender: VoiceGender;
  preferredLanguage: StudioLanguage;
  style: ImageStyleId;
  portraitImageId?: string;
  portraitUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ModerationEventRecord {
  id: string;
  userId?: string;
  surface: 'video' | 'image' | 'audio' | 'character' | 'education';
  promptSnippet: string;
  category: string;
  reason: string;
  createdAt: string;
}

export interface GenerationQueueRecord {
  id: string;
  generationId: string;
  userId: string;
  modelId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  position: number;
  attempts: number;
  maxAttempts: number;
  createdAt: string;
  updatedAt: string;
}

export interface GenerationLogRecord {
  id: string;
  generationId?: string;
  userId?: string;
  modelId?: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: 'started' | 'completed' | 'failed' | 'credits' | 'daily_reset';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  userId?: string;
  createdAt: string;
}

export interface VideoEditorClipInput {
  sourceType: 'generation' | 'upload';
  generationId?: string;
  trimStartSec?: number;
  trimEndSec?: number;
  speed?: number;
}

export interface VideoEditorExportRequest {
  title: string;
  clips: VideoEditorClipInput[];
  transition?: 'none' | 'fade' | 'wipeleft' | 'dissolve' | 'slideleft';
  transitionDuration?: number;
  resolution?: VideoResolution;
  voiceAudioId?: string;
  voiceVolume?: number;
  bgmAudioId?: string;
  bgmVolume?: number;
  overlayText?: string;
  subtitleText?: string;
}

export type AppRoute =
  | 'home'
  | 'studio'
  | 'image-to-video'
  | 'video-to-video'
  | 'image-studio'
  | 'audio-studio'
  | 'character-studio'
  | 'education-studio'
  | 'video-editor'
  | 'creations'
  | 'models'
  | 'free-plan'
  | 'profile'
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'admin';

export interface StudioNavigationOptions {
  style?: CinematicStyleId;
  imageStyle?: ImageStyleId;
  prompt?: string;
  imageUrl?: string;
  imageName?: string;
  characterId?: string;
  editorGenId?: string;
  extendGenId?: string;
  workflowPreset?: VideoWorkflowPreset;
}

