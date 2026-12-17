export type VideoResolution = '720p' | '1080p';
export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:5';
export type GenerationMode = 'text-to-video' | 'image-to-video';
export type GenerationStatus = 'queued' | 'processing' | 'completed' | 'failed';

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
  | 'educational-animation';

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
  mode: GenerationMode;
  prompt: string;
  enhancedPrompt: string;
  style: CinematicStyleId;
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
  sourceImageName?: string;
  status: GenerationStatus;
  progressPercent: number;
  totalScenes?: number;
  completedScenes?: number;
  estimatedGenerationSeconds?: number;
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

export type AppRoute =
  | 'home'
  | 'studio'
  | 'image-to-video'
  | 'creations'
  | 'models'
  | 'free-plan'
  | 'profile'
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'admin';
