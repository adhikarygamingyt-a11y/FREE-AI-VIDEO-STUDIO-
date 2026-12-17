import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AiCharacterRecord,
  AiModelConfig,
  AppNotification,
  AspectRatio,
  AudioTrackRecord,
  CameraMovementId,
  CinematicStyleId,
  ContactMessageRecord,
  CreditTransactionRecord,
  DurationCreditTier,
  GeneratedImageRecord,
  GenerationLogRecord,
  GenerationMode,
  GenerationQueueRecord,
  GenerationStage,
  LightingPresetId,
  ModelProviderConfig,
  ModerationEventRecord,
  PromptDirectorBrief,
  QualityControlReport,
  StudioLanguage,
  SystemSettings,
  UserCredits,
  UserRecord,
  VideoGenerationRecord,
  VideoQualityMode,
  VideoResolution,
  VideoSceneRecord,
  VideoWorkflowPreset,
  VoiceGender,
} from '../src/types/studio';
import {
  buildCinematicPrompt,
  buildSceneStoryboard,
  computeRequestFingerprint,
  DEFAULT_DURATION_CREDIT_TIERS,
  DURATION_PRESETS_SECONDS,
  evaluateDailyCreditReset,
  formatDurationLabel,
  isModelSupportingMode,
  MAX_VIDEO_DURATION_SECONDS,
  OFFICIAL_OWNER_EMAIL,
  resolveEffectiveModelStatus,
  validateGenerationRequest,
} from '../src/utils/studioLogic';
import {
  estimateGenerationProcessingSeconds,
  recalculateRemainingSeconds,
  type EtaEstimateResult,
} from './etaEstimator';
import { providerRegistry } from './providers/registry';
import { getPrimaryAdminEmail, isVerifiedOwnerEmail, type AuthenticatedCaller } from './auth';

import { AUDIO_DIR } from './audioService';
import { IMAGES_DIR } from './imageService';

export interface AdminEntry {
  uid: string;
  email: string;
  displayName: string;
  addedAt: string;
}

interface StudioDatabaseState {
  users: Record<string, UserRecord>;
  user_credits: Record<string, UserCredits>;
  credit_transactions: CreditTransactionRecord[];
  video_generations: Record<string, VideoGenerationRecord>;
  generated_images: Record<string, GeneratedImageRecord>;
  audio_tracks: Record<string, AudioTrackRecord>;
  ai_characters: Record<string, AiCharacterRecord>;
  moderation_events: ModerationEventRecord[];
  generation_queue: Record<string, GenerationQueueRecord>;
  ai_models: Record<string, AiModelConfig>;
  model_providers: Record<string, ModelProviderConfig>;
  admin_users: Record<string, AdminEntry>;
  system_settings: SystemSettings;
  generation_logs: GenerationLogRecord[];
  notifications: Record<string, AppNotification[]>;
  contact_messages: ContactMessageRecord[];
  recent_fingerprints: Record<string, number>;
  rate_limits: Record<string, number[]>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'studio-db.json');
export const VIDEOS_DIR = path.resolve(process.cwd(), 'storage', 'videos');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'storage', 'uploads');

function ensureStorageDirs() {
  for (const dir of [DATA_DIR, VIDEOS_DIR, UPLOADS_DIR, IMAGES_DIR, AUDIO_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function createInitialState(): StudioDatabaseState {
  const now = new Date().toISOString();
  return {
    users: {},
    user_credits: {},
    credit_transactions: [],
    video_generations: {},
    generated_images: {},
    audio_tracks: {},
    ai_characters: {},
    moderation_events: [],
    generation_queue: {},
    ai_models: {
      'ltx-video': {
        id: 'ltx-video',
        name: 'LTX-Video 0.9.5',
        family: 'Lightricks',
        providerId: 'huggingface-spaces',
        providerName: 'Free ZeroGPU Spaces / Self-Hosted GPU',
        isFree: true,
        requiresBilling: false,
        supportsTextToVideo: true,
        supportsImageToVideo: true,
        supportsVideoToVideo: true,
        supportedResolutions: ['480p', '720p'],
        maxResolution: '720p',
        supportedAspectRatios: ['16:9', '9:16', '1:1'],
        supportedDurations: [...DURATION_PRESETS_SECONDS],
        maxDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
        nativeClipSeconds: 6,
        defaultQualityNotes: 'Fast open-source T2V & I2V diffusion transformer with fluid camera motion.',
        limitationsNote:
          'Supports 480p and native 720p max (6s native AI clip, extended up to 20m 50s via multi-scene FFmpeg chaining). Runs on free ZeroGPU Spaces, HF_TOKEN, or LTX_API_URL.',
        quotaInfo: '100% Free ZeroGPU Space / HF Inference or self-hosted Colab/Kaggle GPU',
        enabled: true,
        status: 'busy',
        verified: false,
        configRequirement: 'Free ZeroGPU Space, HF_TOKEN, or LTX_API_URL',
        updatedAt: now,
      },
      'wan-2.1': {
        id: 'wan-2.1',
        name: 'Wan 2.1 (14B Cinema)',
        family: 'Alibaba Wan AI',
        providerId: 'huggingface-spaces',
        providerName: 'Free ZeroGPU Spaces / Self-Hosted GPU',
        isFree: true,
        requiresBilling: false,
        supportsTextToVideo: true,
        supportsImageToVideo: true,
        supportsVideoToVideo: true,
        supportedResolutions: ['480p', '720p'],
        maxResolution: '720p',
        supportedAspectRatios: ['16:9', '9:16', '1:1'],
        supportedDurations: [...DURATION_PRESETS_SECONDS],
        maxDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
        nativeClipSeconds: 8,
        defaultQualityNotes: 'Strong human motion, realistic physics, detailed 480p/720p textures.',
        limitationsNote:
          'Native 480p/720p output (8s native AI clip, extended up to 20m 50s via multi-scene FFmpeg chaining). Runs on free ZeroGPU Spaces / HF_TOKEN or WAN_API_URL.',
        quotaInfo: '100% Free ZeroGPU Space / HF Inference or self-hosted GPU queue',
        enabled: true,
        status: 'busy',
        verified: false,
        configRequirement: 'Free ZeroGPU Space, HF_TOKEN, or WAN_API_URL',
        updatedAt: now,
      },
      'cogvideox-5b': {
        id: 'cogvideox-5b',
        name: 'CogVideoX-5B',
        family: 'Zhipu THUDM',
        providerId: 'huggingface-spaces',
        providerName: 'Free ZeroGPU Spaces / Self-Hosted GPU',
        isFree: true,
        requiresBilling: false,
        supportsTextToVideo: true,
        supportsImageToVideo: true,
        supportsVideoToVideo: true,
        supportedResolutions: ['480p', '720p'],
        maxResolution: '720p',
        supportedAspectRatios: ['16:9', '1:1'],
        supportedDurations: [...DURATION_PRESETS_SECONDS],
        maxDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
        nativeClipSeconds: 6,
        defaultQualityNotes: 'Coherent 6-second open-source scene generation and camera motion.',
        limitationsNote:
          'Supports 16:9 and 1:1 at 480p/720p (6s native AI clip, extended up to 20m 50s via FFmpeg chaining). Uses free ZeroGPU Space, HF_TOKEN, or COGVIDEO_API_URL.',
        quotaInfo: '100% Free ZeroGPU Space / HF Inference or self-hosted GPU queue',
        enabled: true,
        status: 'busy',
        verified: false,
        configRequirement: 'Free ZeroGPU Space, HF_TOKEN, or COGVIDEO_API_URL',
        updatedAt: now,
      },
      'hunyuan-video': {
        id: 'hunyuan-video',
        name: 'HunyuanVideo',
        family: 'Tencent Hunyuan',
        providerId: 'huggingface-spaces',
        providerName: 'Free ZeroGPU Spaces / HF Inference / Self-Hosted GPU',
        isFree: true,
        requiresBilling: false,
        supportsTextToVideo: true,
        supportsImageToVideo: false,
        supportsVideoToVideo: true,
        supportedResolutions: ['480p', '720p'],
        maxResolution: '720p',
        supportedAspectRatios: ['16:9', '9:16', '1:1'],
        supportedDurations: [...DURATION_PRESETS_SECONDS],
        maxDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
        nativeClipSeconds: 8,
        defaultQualityNotes: 'High cinematic realism, consistent lighting, natural character framing.',
        limitationsNote:
          'Text-to-Video & V2V at 480p/720p (8s native clip, extended up to 20m 50s via FFmpeg chaining). Runs on free ZeroGPU Space, HF_TOKEN, or HUNYUAN_API_URL.',
        quotaInfo: '100% Free ZeroGPU Space / HF Inference or HUNYUAN_API_URL',
        enabled: true,
        status: 'busy',
        verified: false,
        configRequirement: 'Free ZeroGPU Space, HF_TOKEN, or HUNYUAN_API_URL',
        updatedAt: now,
      },
      'google-veo': {
        id: 'google-veo',
        name: 'Google Veo (Omni Flash)',
        family: 'Google DeepMind (Paid Service Disabled)',
        providerId: 'google-veo',
        providerName: 'Google Veo API (Disabled)',
        isFree: false,
        requiresBilling: true,
        supportsTextToVideo: true,
        supportsImageToVideo: true,
        supportedResolutions: ['720p', '1080p'],
        maxResolution: '1080p',
        supportedAspectRatios: ['16:9', '9:16'],
        supportedDurations: [4, 6, 8, 10],
        maxDurationSeconds: 10,
        defaultQualityNotes: 'Disabled because Google Cloud billing or a paid API key is required.',
        limitationsNote:
          'Permanently disabled under the 100% Free-Only Policy. Zero billing or paid API keys are ever requested.',
        quotaInfo: 'Disabled — requires paid billing',
        enabled: false,
        status: 'billing_required',
        configRequirement: 'Disabled (Requires Paid Billing)',
        updatedAt: now,
      },
    },
    model_providers: {
      'huggingface-spaces': {
        id: 'huggingface-spaces',
        name: 'Hugging Face Primary Free ZeroGPU Spaces',
        adapterType: 'huggingface-spaces',
        isFree: true,
        requiresBilling: false,
        enabled: true,
        configured: true,
        status: 'busy',
        verified: false,
        quotaLimitDaily: 100,
        quotaUsedToday: 0,
        lastError: null,
        configHint:
          'Primary open-source ZeroGPU Spaces (no credit card). Adding a valid free HF_TOKEN increases personal GPU quota.',
        updatedAt: now,
      },
      'huggingface-spaces-mirror': {
        id: 'huggingface-spaces-mirror',
        name: 'Community Mirror Free ZeroGPU Spaces',
        adapterType: 'huggingface-spaces-mirror',
        isFree: true,
        requiresBilling: false,
        enabled: true,
        configured: true,
        status: 'busy',
        verified: false,
        quotaLimitDaily: 100,
        quotaUsedToday: 0,
        lastError: null,
        configHint:
          'Independent secondary community ZeroGPU Spaces used automatically if Primary ZeroGPU quota is busy or exhausted.',
        updatedAt: now,
      },
      huggingface: {
        id: 'huggingface',
        name: 'Hugging Face Free Inference',
        adapterType: 'huggingface',
        isFree: true,
        requiresBilling: false,
        enabled: true,
        configured: false,
        status: 'api_key_required',
        verified: false,
        quotaLimitDaily: 50,
        quotaUsedToday: 0,
        lastError: null,
        configHint: 'Add a free HF_TOKEN (no billing/card) in Settings > Secrets; validated against Hugging Face API.',
        updatedAt: now,
      },
      'self-hosted': {
        id: 'self-hosted',
        name: 'Self-Hosted Free GPU (Colab / Kaggle / Local)',
        adapterType: 'self-hosted',
        isFree: true,
        requiresBilling: false,
        enabled: true,
        configured: false,
        status: 'configuration_required',
        quotaLimitDaily: 500,
        quotaUsedToday: 0,
        lastError: null,
        configHint: 'Set WAN_API_URL, LTX_API_URL, HUNYUAN_API_URL, or COGVIDEO_API_URL to your free GPU tunnel.',
        updatedAt: now,
      },
      'google-veo': {
        id: 'google-veo',
        name: 'Google Veo API (Billing Required — Disabled)',
        adapterType: 'google-veo',
        isFree: false,
        requiresBilling: true,
        enabled: false,
        configured: false,
        status: 'billing_required',
        quotaLimitDaily: 0,
        quotaUsedToday: 0,
        lastError: null,
        configHint: 'Permanently disabled under the 100% Free-Only Policy (no billing or paid keys).',
        updatedAt: now,
      },
    },
    admin_users: {},
    system_settings: {
      id: 'global',
      newUserFreeCredits: 10,
      dailyLoginBonusCredits: 5,
      cost720p: 2,
      cost1080p: 5,
      maxDailyGenerations: 10,
      maxVideoDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
      maxLongVideoDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
      enabledDurationPresets: [...DURATION_PRESETS_SECONDS],
      durationCreditTiers: DEFAULT_DURATION_CREDIT_TIERS.map((t) => ({ ...t })),
      modelCreditSurcharges: {},
      maintenanceMode: false,
      freeOnlyMode: true,
      developerBrandingEnabled: true,
      developerBrandingStyle: 'gradient',
      updatedAt: now,
    },
    generation_logs: [],
    notifications: {},
    contact_messages: [],
    recent_fingerprints: {},
    rate_limits: {},
  };
}

export class StudioStore {
  private state: StudioDatabaseState;
  private readonly dbFile: string;
  private readonly persistToDisk: boolean;

  constructor(options?: { dbFile?: string; persistToDisk?: boolean }) {
    this.dbFile = options?.dbFile ?? DB_FILE;
    this.persistToDisk = options?.persistToDisk ?? true;
    if (this.persistToDisk) {
      ensureStorageDirs();
      this.state = this.loadFromDisk();
    } else {
      this.state = createInitialState();
    }
    this.refreshProviderHealth();
  }

  private loadFromDisk(): StudioDatabaseState {
    if (!fs.existsSync(this.dbFile)) {
      const fresh = createInitialState();
      this.writeStateAtomic(fresh);
      return fresh;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.dbFile, 'utf8')) as Partial<StudioDatabaseState>;
      const defaults = createInitialState();

      // Preserve existing user records, credits, generations, queue, logs, and contact inquiries,
      // while applying free-only model/provider policy updates safely.
      const mergedModels: Record<string, AiModelConfig> = { ...defaults.ai_models };
      for (const [id, existingModel] of Object.entries(parsed.ai_models ?? {})) {
        if (defaults.ai_models[id]) {
          mergedModels[id] = {
            ...defaults.ai_models[id],
            enabled: id === 'google-veo' ? false : existingModel.enabled,
            supportedDurations: defaults.ai_models[id].supportedDurations,
            maxDurationSeconds: defaults.ai_models[id].maxDurationSeconds,
            nativeClipSeconds: defaults.ai_models[id].nativeClipSeconds,
            quotaInfo: defaults.ai_models[id].quotaInfo,
            limitationsNote: defaults.ai_models[id].limitationsNote,
            configRequirement: defaults.ai_models[id].configRequirement,
            isFree: defaults.ai_models[id].isFree,
            requiresBilling: defaults.ai_models[id].requiresBilling,
          };
        }
      }

      const mergedProviders: Record<string, ModelProviderConfig> = { ...defaults.model_providers };
      for (const [id, existingProvider] of Object.entries(parsed.model_providers ?? {})) {
        if (defaults.model_providers[id]) {
          mergedProviders[id] = {
            ...defaults.model_providers[id],
            enabled: id === 'google-veo' ? false : existingProvider.enabled,
            quotaLimitDaily: existingProvider.quotaLimitDaily ?? defaults.model_providers[id].quotaLimitDaily,
            quotaUsedToday: existingProvider.quotaUsedToday ?? 0,
            lastError: id === 'google-veo' ? null : existingProvider.lastError ?? null,
          };
        }
      }

      const migratedCredits: Record<string, UserCredits> = {};
      for (const [uid, cr] of Object.entries(parsed.user_credits ?? {})) {
        migratedCredits[uid] = {
          ...cr,
          reservedCredits: typeof cr.reservedCredits === 'number' ? cr.reservedCredits : 0,
        };
      }

      return {
        ...defaults,
        ...parsed,
        user_credits: migratedCredits,
        generated_images: parsed.generated_images ?? {},
        audio_tracks: parsed.audio_tracks ?? {},
        ai_characters: parsed.ai_characters ?? {},
        moderation_events: Array.isArray(parsed.moderation_events) ? parsed.moderation_events : [],
        credit_transactions: Array.isArray(parsed.credit_transactions) ? parsed.credit_transactions : [],
        ai_models: mergedModels,
        model_providers: mergedProviders,
        system_settings: {
          ...defaults.system_settings,
          ...(parsed.system_settings ?? {}),
          durationCreditTiers:
            Array.isArray(parsed.system_settings?.durationCreditTiers) &&
            parsed.system_settings.durationCreditTiers.length > 0
              ? parsed.system_settings.durationCreditTiers
              : defaults.system_settings.durationCreditTiers,
          enabledDurationPresets:
            Array.isArray(parsed.system_settings?.enabledDurationPresets) &&
            parsed.system_settings.enabledDurationPresets.length > 0
              ? parsed.system_settings.enabledDurationPresets
              : defaults.system_settings.enabledDurationPresets,
          maxVideoDurationSeconds:
            parsed.system_settings?.maxVideoDurationSeconds ?? MAX_VIDEO_DURATION_SECONDS,
          maxLongVideoDurationSeconds:
            parsed.system_settings?.maxLongVideoDurationSeconds ?? MAX_VIDEO_DURATION_SECONDS,
          modelCreditSurcharges: parsed.system_settings?.modelCreditSurcharges ?? {},
          freeOnlyMode: true,
        },
        generation_logs: Array.isArray(parsed.generation_logs) ? parsed.generation_logs : [],
        contact_messages: Array.isArray(parsed.contact_messages) ? parsed.contact_messages : [],
        notifications: parsed.notifications ?? {},
        recent_fingerprints: parsed.recent_fingerprints ?? {},
        rate_limits: parsed.rate_limits ?? {},
      };
    } catch {
      return createInitialState();
    }
  }

  private writeStateAtomic(stateToWrite: StudioDatabaseState) {
    if (!this.persistToDisk) return;
    ensureStorageDirs();
    const tmpPath = `${this.dbFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(stateToWrite, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.dbFile);
  }

  private save() {
    this.writeStateAtomic(this.state);
  }

  refreshProviderHealth() {
    const now = new Date().toISOString();
    for (const provider of Object.values(this.state.model_providers)) {
      if (provider.requiresBilling || provider.id === 'google-veo') {
        provider.enabled = false;
        provider.configured = false;
        provider.verified = true;
        provider.status = 'billing_required';
        provider.retryAfterSeconds = null;
        provider.cooldownUntil = null;
        provider.updatedAt = now;
        continue;
      }

      const probe = providerRegistry.probeProvider(provider.id);
      provider.configured = probe.configured;
      provider.verified = probe.verified;
      provider.lastCheckedAt = probe.lastCheckedAt ?? now;
      provider.retryAfterSeconds = probe.retryAfterSeconds ?? null;
      provider.cooldownUntil = probe.cooldownUntil ?? null;

      if (!provider.enabled) {
        provider.status = 'disabled';
      } else if (provider.quotaUsedToday >= provider.quotaLimitDaily) {
        provider.status = 'quota_exhausted';
      } else {
        provider.status = probe.status;
      }
      provider.updatedAt = now;
    }

    // Recompute effective status for each AI model using best verified FREE provider
    for (const model of Object.values(this.state.ai_models)) {
      if (model.requiresBilling || model.id === 'google-veo') {
        model.enabled = false;
        model.verified = true;
        model.status = 'billing_required';
        model.retryAfterSeconds = null;
        model.cooldownUntil = null;
        model.updatedAt = now;
        continue;
      }

      const modeForCheck: GenerationMode = model.supportsTextToVideo ? 'text-to-video' : 'image-to-video';
      const freeChain = providerRegistry.getFreeProviderChainForModel(model.id, modeForCheck);

      let chosenProvider: ModelProviderConfig | undefined;
      const evaluated: ModelProviderConfig[] = [];

      for (const adapter of freeChain) {
        const provCfg = this.state.model_providers[adapter.providerId];
        if (!provCfg || !provCfg.enabled || provCfg.requiresBilling) continue;
        const probe = adapter.checkHealth(model.id, modeForCheck);
        const merged: ModelProviderConfig = {
          ...provCfg,
          configured: probe.configured,
          verified: probe.verified,
          lastCheckedAt: probe.lastCheckedAt ?? provCfg.lastCheckedAt ?? now,
          retryAfterSeconds: probe.retryAfterSeconds ?? null,
          cooldownUntil: probe.cooldownUntil ?? null,
          status:
            provCfg.quotaUsedToday >= provCfg.quotaLimitDaily
              ? 'quota_exhausted'
              : probe.status,
        };
        evaluated.push(merged);
        if (merged.configured && merged.verified && probe.operational && merged.quotaUsedToday < merged.quotaLimitDaily) {
          chosenProvider = merged;
          break;
        }
      }

      if (!chosenProvider && evaluated.length > 0) {
        // Pick most optimistic honest non-ready state: busy (checking/retryable) > quota_exhausted > offline > config/key required
        chosenProvider =
          evaluated.find((p) => p.status === 'busy') ??
          evaluated.find((p) => p.status === 'quota_exhausted') ??
          evaluated.find((p) => p.status === 'offline' || p.status === 'provider_offline') ??
          evaluated[0];
      }

      chosenProvider = chosenProvider ?? this.state.model_providers[model.providerId];
      model.status = resolveEffectiveModelStatus(model, chosenProvider);
      model.verified = chosenProvider?.verified ?? false;
      model.lastCheckedAt = chosenProvider?.lastCheckedAt ?? now;
      model.retryAfterSeconds = chosenProvider?.retryAfterSeconds ?? null;
      model.cooldownUntil = chosenProvider?.cooldownUntil ?? null;
      model.updatedAt = now;
    }
    this.save();
  }

  getCatalog() {
    this.refreshProviderHealth();
    return {
      models: Object.values(this.state.ai_models),
      providers: Object.values(this.state.model_providers),
      settings: this.state.system_settings,
    };
  }

  isOwner(email: string, emailVerified: boolean): boolean {
    return isVerifiedOwnerEmail(email, emailVerified);
  }

  isAdmin(uid: string, email: string, emailVerified: boolean): boolean {
    if (!emailVerified) return false;
    if (this.isOwner(email, emailVerified)) return true;
    const primary = getPrimaryAdminEmail();
    if (email.toLowerCase() === primary) return true;
    return Boolean(this.state.admin_users[uid]);
  }

  isUserActive(uid: string): { allowed: boolean; reason?: string } {
    const user = this.state.users[uid];
    if (!user) return { allowed: true };
    if (user.isOwner || user.email?.toLowerCase() === OFFICIAL_OWNER_EMAIL) {
      return { allowed: true };
    }
    if (user.accountStatus === 'banned') {
      return { allowed: false, reason: 'This account has been banned by an administrator.' };
    }
    if (user.accountStatus === 'suspended') {
      return { allowed: false, reason: 'This account is currently suspended.' };
    }
    return { allowed: true };
  }

  private recordCreditTransaction(entry: Omit<CreditTransactionRecord, 'id' | 'createdAt'>) {
    this.state.credit_transactions.unshift({
      id: `tx_${crypto.randomUUID().slice(0, 12)}`,
      ...entry,
      createdAt: new Date().toISOString(),
    });
    if (this.state.credit_transactions.length > 1000) {
      this.state.credit_transactions = this.state.credit_transactions.slice(0, 1000);
    }
  }

  upsertUserSession(params: {
    uid: string;
    email: string;
    emailVerified: boolean;
    displayName: string;
    photoURL?: string;
  }): { user: UserRecord; credits: UserCredits; bonusAwarded: number; isNewUser: boolean; isOwner: boolean } {
    const now = new Date().toISOString();
    const today = getTodayIsoDate();
    const isOwnerUser = this.isOwner(params.email, params.emailVerified);
    const isAdminUser = this.isAdmin(params.uid, params.email, params.emailVerified);
    let user = this.state.users[params.uid];
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      user = {
        uid: params.uid,
        email: params.email,
        displayName: params.displayName,
        photoURL: params.photoURL,
        role: isAdminUser ? 'admin' : 'user',
        isOwner: isOwnerUser,
        accountStatus: 'active',
        notificationsEnabled: true,
        preferredStyle: 'realistic-cinematic',
        createdAt: now,
        updatedAt: now,
      };
      this.state.users[params.uid] = user;
    } else {
      user.email = params.email;
      user.displayName = params.displayName || user.displayName;
      if (params.photoURL) user.photoURL = params.photoURL;
      user.isOwner = isOwnerUser;
      if (isOwnerUser) {
        user.role = 'admin';
        user.accountStatus = 'active';
      } else if (isAdminUser) {
        user.role = 'admin';
      }
      user.updatedAt = now;
    }

    let credits = this.state.user_credits[params.uid];
    let bonusAwarded = 0;

    if (!credits) {
      const initial = Math.max(0, this.state.system_settings.newUserFreeCredits);
      credits = {
        userId: params.uid,
        balance: initial,
        reservedCredits: 0,
        dailyRemaining: Math.max(0, this.state.system_settings.maxDailyGenerations),
        dailyGenerationsUsed: 0,
        lastDailyResetDate: today,
        totalEarned: initial,
        totalSpent: 0,
        updatedAt: now,
      };
      this.state.user_credits[params.uid] = credits;
      bonusAwarded = isAdminUser ? 0 : initial;
      if (!isAdminUser && initial > 0) {
        this.recordCreditTransaction({
          userId: params.uid,
          type: 'signup_bonus',
          amount: initial,
          balanceAfter: initial,
          description: `Welcome free starter credits (${initial} credits).`,
        });
        this.addNotification(params.uid, {
          type: 'credits',
          title: 'Welcome Free Credits Awarded',
          message: `You received ${initial} free studio credits to start generating AI videos.`,
        });
      }
    } else {
      const reset = evaluateDailyCreditReset(credits, this.state.system_settings, today);
      if (reset.wasReset) {
        credits = reset.updated;
        this.state.user_credits[params.uid] = credits;
        bonusAwarded = isAdminUser ? 0 : reset.bonusAwarded;
        if (!isAdminUser && reset.bonusAwarded > 0) {
          this.recordCreditTransaction({
            userId: params.uid,
            type: 'daily_bonus',
            amount: reset.bonusAwarded,
            balanceAfter: credits.balance,
            description: `Daily free login bonus (+${reset.bonusAwarded} credits).`,
          });
          this.addNotification(params.uid, {
            type: 'daily_reset',
            title: 'Daily Credits Reset',
            message: `Daily free allowance refreshed (+${reset.bonusAwarded} daily login credits).`,
          });
        }
      }
    }

    this.save();
    return { user, credits, bonusAwarded, isNewUser, isOwner: isOwnerUser };
  }

  ensureUserSession(caller: AuthenticatedCaller): {
    user: UserRecord;
    credits: UserCredits;
    isAdmin: boolean;
    isOwner: boolean;
  } {
    const existingUser = this.state.users[caller.uid];
    const existingCredits = this.state.user_credits[caller.uid];
    const isOwnerUser = this.isOwner(caller.email, caller.emailVerified);
    const isAdminUser = this.isAdmin(caller.uid, caller.email, caller.emailVerified);
    if (!existingUser || !existingCredits) {
      const res = this.upsertUserSession(caller);
      return { user: res.user, credits: res.credits, isAdmin: isAdminUser, isOwner: isOwnerUser };
    }
    let dirty = false;
    if (existingUser.isOwner !== isOwnerUser) {
      existingUser.isOwner = isOwnerUser;
      dirty = true;
    }
    if (isAdminUser && existingUser.role !== 'admin') {
      existingUser.role = 'admin';
      dirty = true;
    }
    if (isOwnerUser && existingUser.accountStatus !== 'active') {
      existingUser.accountStatus = 'active';
      dirty = true;
    }
    if (dirty) {
      existingUser.updatedAt = new Date().toISOString();
      this.save();
    }
    return { user: existingUser, credits: existingCredits, isAdmin: isAdminUser, isOwner: isOwnerUser };
  }

  updateUserProfile(
    uid: string,
    patch: { displayName?: string; notificationsEnabled?: boolean; preferredStyle?: CinematicStyleId }
  ): UserRecord {
    const user = this.state.users[uid];
    if (!user) throw new Error('User profile not found.');
    if (typeof patch.displayName === 'string' && patch.displayName.trim().length > 0) {
      user.displayName = patch.displayName.trim().slice(0, 80);
    }
    if (typeof patch.notificationsEnabled === 'boolean') {
      user.notificationsEnabled = patch.notificationsEnabled;
    }
    if (patch.preferredStyle) {
      user.preferredStyle = patch.preferredStyle;
    }
    user.updatedAt = new Date().toISOString();
    this.save();
    return user;
  }

  getUserDashboard(uid: string) {
    const credits = this.state.user_credits[uid];
    const generations = Object.values(this.state.video_generations)
      .filter((g) => g.userId === uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const images = Object.values(this.state.generated_images)
      .filter((img) => img.userId === uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const audioTracks = Object.values(this.state.audio_tracks)
      .filter((a) => a.userId === uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const characters = Object.values(this.state.ai_characters)
      .filter((c) => c.userId === uid)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const queue = Object.values(this.state.generation_queue)
      .filter((q) => q.userId === uid && (q.status === 'queued' || q.status === 'processing'))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const logs = this.state.generation_logs
      .filter((l) => l.userId === uid)
      .slice(-40)
      .reverse();
    const transactions = this.state.credit_transactions
      .filter((t) => t.userId === uid)
      .slice(0, 40);
    const notifications = (this.state.notifications[uid] ?? []).slice(0, 30);

    return {
      user: this.state.users[uid] ?? null,
      credits: credits ?? null,
      generations,
      images,
      audioTracks,
      characters,
      queue,
      logs,
      transactions,
      notifications,
    };
  }

  private checkRateLimit(uid: string, isOwnerOrAdmin = false): boolean {
    const nowMs = Date.now();
    const windowMs = 60_000;
    const maxPerMinute = isOwnerOrAdmin ? 60 : 5;
    const recent = (this.state.rate_limits[uid] ?? []).filter((ts) => nowMs - ts < windowMs);
    if (recent.length >= maxPerMinute) {
      this.state.rate_limits[uid] = recent;
      return false;
    }
    recent.push(nowMs);
    this.state.rate_limits[uid] = recent;
    return true;
  }

  getGenerationEtaEstimate(params: {
    modelId: string;
    mode: GenerationMode;
    resolution: VideoResolution;
    durationSeconds: number;
    qualityMode?: VideoQualityMode;
    hasAudio?: boolean;
    hasLipSync?: boolean;
  }): EtaEstimateResult {
    const model = this.state.ai_models[params.modelId] ?? {
      id: params.modelId || 'ltx-video',
      nativeClipSeconds: 6,
    };
    const queueAheadCount = Object.values(this.state.generation_queue).filter(
      (q) => q.status === 'queued' || q.status === 'processing'
    ).length;

    return estimateGenerationProcessingSeconds({
      model,
      mode: params.mode,
      resolution: params.resolution,
      durationSeconds: params.durationSeconds,
      qualityMode: params.qualityMode,
      hasAudio: params.hasAudio,
      hasLipSync: params.hasLipSync,
      queueAheadCount,
      historicalGenerations: Object.values(this.state.video_generations),
    });
  }

  enqueueGeneration(params: {
    userId: string;
    caller?: AuthenticatedCaller;
    projectTitle?: string;
    mode: GenerationMode;
    workflowPreset?: VideoWorkflowPreset;
    prompt: string;
    style: CinematicStyleId;
    modelId: string;
    resolution: VideoResolution;
    aspectRatio: AspectRatio;
    durationSeconds: number;
    autoFallback?: boolean;
    sourceImageName?: string;
    imageSignature?: string;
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
    dialogueLanguage?: StudioLanguage;
    dialogueGender?: VoiceGender;
    dialogueScript?: string;
    includeBgm?: boolean;
    enableLipSync?: boolean;
  }): { generation: VideoGenerationRecord; queueItem: GenerationQueueRecord; credits: UserCredits } {
    this.refreshProviderHealth();

    if (params.caller) {
      this.ensureUserSession(params.caller);
    } else if (this.state.users[params.userId] && !this.state.user_credits[params.userId]) {
      const u = this.state.users[params.userId];
      this.upsertUserSession({
        uid: u.uid,
        email: u.email,
        emailVerified: true,
        displayName: u.displayName,
        photoURL: u.photoURL,
      });
    }

    const user = this.state.users[params.userId];
    const isOwnerOrAdmin =
      Boolean(user?.isOwner) ||
      user?.role === 'admin' ||
      user?.email?.toLowerCase() === OFFICIAL_OWNER_EMAIL ||
      user?.email?.toLowerCase() === getPrimaryAdminEmail() ||
      params.caller?.email?.toLowerCase() === OFFICIAL_OWNER_EMAIL ||
      params.caller?.email?.toLowerCase() === getPrimaryAdminEmail();

    if (!this.state.user_credits[params.userId] && isOwnerOrAdmin) {
      const todayIso = getTodayIsoDate();
      const nowIso = new Date().toISOString();
      this.state.user_credits[params.userId] = {
        userId: params.userId,
        balance: 0,
        reservedCredits: 0,
        dailyRemaining: this.state.system_settings.maxDailyGenerations,
        dailyGenerationsUsed: 0,
        lastDailyResetDate: todayIso,
        totalEarned: 0,
        totalSpent: 0,
        updatedAt: nowIso,
      };
    }

    const credits = this.state.user_credits[params.userId];
    if (!credits) {
      throw new Error('User credit account is not initialized. Please sign out and sign in again.');
    }

    const today = getTodayIsoDate();
    const reset = evaluateDailyCreditReset(credits, this.state.system_settings, today);
    if (reset.wasReset) {
      this.state.user_credits[params.userId] = reset.updated;
    }
    const currentCredits = this.state.user_credits[params.userId];

    const model = this.state.ai_models[params.modelId];
    const modeForAdapter: GenerationMode = params.mode === 'video-to-video' ? 'text-to-video' : params.mode;
    const bestAdapter = model ? providerRegistry.resolveBestFreeAdapter(model.id, modeForAdapter) : undefined;
    const rawProvider = model
      ? (bestAdapter ? this.state.model_providers[bestAdapter.providerId] : this.state.model_providers[model.providerId])
      : undefined;

    const providerForValidation: ModelProviderConfig | undefined =
      rawProvider && bestAdapter
        ? (() => {
            const probe = bestAdapter.checkHealth(model.id, modeForAdapter);
            return {
              ...rawProvider,
              configured: probe.configured,
              verified: probe.verified,
              retryAfterSeconds: probe.retryAfterSeconds ?? rawProvider.retryAfterSeconds,
              cooldownUntil: probe.cooldownUntil ?? rawProvider.cooldownUntil,
              status: !rawProvider.enabled ? 'disabled' : probe.status,
            };
          })()
        : rawProvider;

    const allowAutoFallback = params.autoFallback !== false;

    const validation = validateGenerationRequest({
      mode: params.mode,
      prompt: params.prompt,
      model,
      provider: providerForValidation,
      allModels: Object.values(this.state.ai_models),
      resolution: params.resolution,
      aspectRatio: params.aspectRatio,
      durationSeconds: params.durationSeconds,
      credits: currentCredits,
      settings: this.state.system_settings,
      isOwnerOrAdmin,
      allowAutoFallback,
    });

    if (!validation.ok) {
      throw new Error(validation.reason);
    }

    if (!this.checkRateLimit(params.userId, isOwnerOrAdmin)) {
      throw new Error('Rate limit exceeded. Please wait up to 60 seconds before submitting another video request.');
    }

    const fp = computeRequestFingerprint({
      userId: params.userId,
      mode: params.mode,
      prompt: params.prompt,
      style: params.style,
      modelId: params.modelId,
      resolution: params.resolution,
      aspectRatio: params.aspectRatio,
      durationSeconds: params.durationSeconds,
      imageSignature: [
        params.imageSignature ?? '',
        typeof params.seed === 'number' ? String(params.seed) : '',
        params.workflowPreset ?? '',
        params.editInstruction ?? '',
      ]
        .filter(Boolean)
        .join('|'),
    });
    const lastSeen = this.state.recent_fingerprints[fp];
    if (lastSeen && Date.now() - lastSeen < 60_000) {
      throw new Error('Duplicate request detected. Your identical generation was submitted moments ago.');
    }
    this.state.recent_fingerprints[fp] = Date.now();

    const cost = isOwnerOrAdmin ? 0 : validation.cost;
    const now = new Date().toISOString();
    const generationId = `gen_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const queueId = `q_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

    if (!isOwnerOrAdmin && cost > 0) {
      currentCredits.balance -= cost;
      currentCredits.reservedCredits = (currentCredits.reservedCredits ?? 0) + cost;
      currentCredits.dailyRemaining = Math.max(0, currentCredits.dailyRemaining - 1);
      currentCredits.dailyGenerationsUsed += 1;
      currentCredits.updatedAt = now;
      this.recordCreditTransaction({
        userId: params.userId,
        generationId,
        type: 'reserve',
        amount: -cost,
        balanceAfter: currentCredits.balance,
        description: `Reserved ${cost} credits for ${model.name} (${params.resolution}). Settled only on success.`,
      });
    } else if (isOwnerOrAdmin) {
      this.recordCreditTransaction({
        userId: params.userId,
        generationId,
        type: 'owner_bypass',
        amount: 0,
        balanceAfter: currentCredits.balance,
        description: `Owner unlimited access — 0 credits required for ${model.name}.`,
      });
    }

    const charProfile = params.characterId ? this.state.ai_characters[params.characterId] : undefined;
    const characterDescriptor = charProfile
      ? `${charProfile.name} (${charProfile.gender}, ${charProfile.ageGroup}, ${charProfile.facialFeatures}, ${charProfile.hairStyle}, wearing ${charProfile.outfit})`
      : undefined;

    const scenePlan = buildSceneStoryboard(
      params.prompt,
      params.style,
      params.durationSeconds,
      model.nativeClipSeconds ?? 6,
      {
        cameraMovement: params.cameraMovement,
        lightingPreset: params.lightingPreset,
        characterDescriptor,
      }
    );

    const includeAudioFlag = params.includeAudio !== false;
    const hasSpoken = Boolean(params.dialogueScript?.trim()) || /"[^"]{3,}"/.test(params.prompt);
    const eta = this.getGenerationEtaEstimate({
      modelId: model.id,
      mode: params.mode,
      resolution: params.resolution,
      durationSeconds: params.durationSeconds,
      qualityMode: params.qualityMode,
      hasAudio: includeAudioFlag && (params.includeBgm !== false || hasSpoken),
      hasLipSync: includeAudioFlag && params.enableLipSync !== false && hasSpoken,
    });

    const generation: VideoGenerationRecord = {
      id: generationId,
      userId: params.userId,
      projectTitle: params.projectTitle?.trim().slice(0, 80) || undefined,
      mode: params.mode,
      workflowPreset: params.workflowPreset ?? 'standard',
      prompt: params.prompt.trim(),
      enhancedPrompt: buildCinematicPrompt(params.prompt, params.style, {
        cameraMovement: params.cameraMovement,
        lightingPreset: params.lightingPreset,
        characterDescriptor,
      }),
      style: params.style,
      cameraMovement: params.cameraMovement ?? 'auto',
      lightingPreset: params.lightingPreset ?? 'auto',
      qualityMode: params.qualityMode ?? 'high',
      includeAudio: includeAudioFlag,
      variationCount: params.variationCount === 2 ? 2 : 1,
      seed: typeof params.seed === 'number' && Number.isFinite(params.seed) ? Math.floor(params.seed) : undefined,
      voiceConsentConfirmed: Boolean(params.voiceConsentConfirmed),
      editInstruction: params.editInstruction?.trim().slice(0, 300) || undefined,
      referenceImagesCount: params.referenceImagesCount,
      extendFromGenerationId: params.extendFromGenerationId,
      characterId: charProfile?.id,
      characterName: charProfile?.name,
      dialogueLanguage: params.dialogueLanguage ?? charProfile?.preferredLanguage,
      dialogueGender: params.dialogueGender ?? charProfile?.voiceGender,
      dialogueScript: params.dialogueScript?.trim() || undefined,
      includeBgm: includeAudioFlag && params.includeBgm !== false,
      enableLipSync: includeAudioFlag && params.enableLipSync !== false,
      modelId: model.id,
      modelName: model.name,
      originalModelId: model.id,
      fallbackUsed: false,
      autoFallback: allowAutoFallback,
      providerId: providerForValidation!.id,
      resolution: params.resolution,
      aspectRatio: params.aspectRatio,
      durationSeconds: params.durationSeconds,
      sourceImageName: params.sourceImageName,
      status: 'queued',
      generationStage: 'waiting_in_queue',
      progressPercent: 0,
      progressIndeterminate: false,
      totalScenes: scenePlan.length,
      completedScenes: 0,
      estimatedGenerationSeconds: eta.estimatedGenerationSeconds,
      estimatedRemainingSeconds: eta.estimatedGenerationSeconds,
      scenes: scenePlan,
      downloadCount: 0,
      creditCost: cost,
      creditsReserved: !isOwnerOrAdmin && cost > 0,
      creditsSettled: false,
      creditsRefunded: false,
      createdAt: now,
      updatedAt: now,
    };

    const activeQueueCount = Object.values(this.state.generation_queue).filter(
      (q) => q.status === 'queued' || q.status === 'processing'
    ).length;

    const queueItem: GenerationQueueRecord = {
      id: queueId,
      generationId,
      userId: params.userId,
      modelId: model.id,
      status: 'queued',
      position: activeQueueCount + 1,
      attempts: 0,
      maxAttempts: 3,
      createdAt: now,
      updatedAt: now,
    };

    this.state.video_generations[generationId] = generation;
    this.state.generation_queue[queueId] = queueItem;
    this.appendLog({
      generationId,
      userId: params.userId,
      modelId: model.id,
      level: 'info',
      message: isOwnerOrAdmin
        ? `Queued ${params.mode} (${params.resolution}, ${params.aspectRatio}, ${params.durationSeconds}s) — Owner Unlimited Access (0 credits).`
        : `Queued ${params.mode} (${params.resolution}, ${params.aspectRatio}, ${params.durationSeconds}s). Reserved ${cost} credits.`,
    });
    this.addNotification(params.userId, {
      type: 'started',
      title: 'Video Generation Queued',
      message: `Your ${model.name} job (${params.resolution}) has entered the free generation queue.`,
    });

    this.save();
    return { generation, queueItem, credits: currentCredits };
  }

  getFreeFallbackModelsForGeneration(gen: VideoGenerationRecord): AiModelConfig[] {
    return Object.values(this.state.ai_models).filter(
      (m) =>
        m.id !== gen.modelId &&
        m.enabled &&
        m.isFree &&
        !m.requiresBilling &&
        isModelSupportingMode(m, gen.mode) &&
        m.supportedResolutions.includes(gen.resolution) &&
        m.supportedAspectRatios.includes(gen.aspectRatio)
    );
  }

  isProviderEnabled(providerId: string): boolean {
    const p = this.state.model_providers[providerId];
    if (!p || p.requiresBilling) return false;
    return p.enabled && p.quotaUsedToday < p.quotaLimitDaily;
  }

  recordProviderFailure(
    providerId: string,
    errorMessage: string,
    statusHint?: 'quota_exhausted' | 'busy' | 'api_key_required' | 'provider_offline' | 'offline',
    retryAfterSeconds?: number
  ) {
    const provider = this.state.model_providers[providerId];
    if (!provider || provider.requiresBilling) return;
    provider.lastError = errorMessage.slice(0, 480);
    if (statusHint) {
      provider.status = statusHint;
    }
    if (typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
      const safeSec = Math.ceil(retryAfterSeconds);
      provider.retryAfterSeconds = safeSec;
      provider.cooldownUntil = new Date(Date.now() + safeSec * 1000).toISOString();
    }
    provider.updatedAt = new Date().toISOString();
    this.save();
  }

  getModel(modelId: string): AiModelConfig | undefined {
    return this.state.ai_models[modelId];
  }

  private computeElapsedSeconds(startedIso?: string): number {
    if (!startedIso) return 0;
    const ms = Date.now() - Date.parse(startedIso);
    return Number.isFinite(ms) && ms > 0 ? Math.round(ms / 1000) : 0;
  }

  updateGenerationScenes(
    generationId: string,
    scenes: VideoSceneRecord[],
    completedScenes: number,
    progressPercent: number,
    opts?: { generationStage?: GenerationStage; progressIndeterminate?: boolean }
  ) {
    const gen = this.state.video_generations[generationId];
    if (!gen) return;
    gen.scenes = scenes;
    gen.totalScenes = scenes.length;
    gen.completedScenes = completedScenes;
    gen.progressPercent = Math.max(0, Math.min(99, Math.round(progressPercent)));
    if (opts?.generationStage) gen.generationStage = opts.generationStage;
    if (typeof opts?.progressIndeterminate === 'boolean') {
      gen.progressIndeterminate = opts.progressIndeterminate;
    }
    gen.estimatedRemainingSeconds = recalculateRemainingSeconds({
      initialEstimateSeconds: gen.estimatedGenerationSeconds ?? 30,
      elapsedSeconds: this.computeElapsedSeconds(gen.processingStartedAt),
      progressPercent: gen.progressPercent,
      stage: gen.generationStage,
    });
    gen.updatedAt = new Date().toISOString();
    this.save();
  }

  recordVideoDownload(generationId: string) {
    const gen = this.state.video_generations[generationId];
    if (!gen) return;
    gen.downloadCount = (gen.downloadCount ?? 0) + 1;
    gen.lastDownloadedAt = new Date().toISOString();
    this.save();
  }

  updateQueueProgress(
    queueId: string,
    progressPercent: number,
    opts?: { generationStage?: GenerationStage; progressIndeterminate?: boolean }
  ) {
    const q = this.state.generation_queue[queueId];
    if (!q) return;
    const gen = this.state.video_generations[q.generationId];
    if (gen) {
      gen.progressPercent = Math.max(0, Math.min(99, Math.round(progressPercent)));
      if (opts?.generationStage) gen.generationStage = opts.generationStage;
      if (typeof opts?.progressIndeterminate === 'boolean') {
        gen.progressIndeterminate = opts.progressIndeterminate;
      }
      gen.estimatedRemainingSeconds = recalculateRemainingSeconds({
        initialEstimateSeconds: gen.estimatedGenerationSeconds ?? 30,
        elapsedSeconds: this.computeElapsedSeconds(gen.processingStartedAt),
        progressPercent: gen.progressPercent,
        stage: gen.generationStage,
      });
      gen.updatedAt = new Date().toISOString();
      this.save();
    }
  }

  markQueueProcessing(queueId: string, progressPercent = 0) {
    const q = this.state.generation_queue[queueId];
    if (!q) return;
    const now = new Date().toISOString();
    q.status = 'processing';
    q.attempts += 1;
    q.updatedAt = now;
    const gen = this.state.video_generations[q.generationId];
    if (gen) {
      gen.status = 'processing';
      gen.generationStage = 'initializing';
      gen.progressIndeterminate = true;
      if (!gen.processingStartedAt) {
        gen.processingStartedAt = now;
      }
      gen.progressPercent = Math.max(0, Math.min(99, Math.round(progressPercent)));
      gen.estimatedRemainingSeconds = recalculateRemainingSeconds({
        initialEstimateSeconds: gen.estimatedGenerationSeconds ?? 30,
        elapsedSeconds: this.computeElapsedSeconds(gen.processingStartedAt),
        progressPercent: gen.progressPercent,
        stage: gen.generationStage,
      });
      gen.updatedAt = now;
    }
    this.save();
  }

  completeGeneration(
    queueId: string,
    videoUrl: string,
    actualMeta?: {
      actualModelId?: string;
      actualModelName?: string;
      actualProviderId?: string;
      fallbackReason?: string;
      actualDurationSeconds?: number;
      processingTimeSeconds?: number;
    }
  ) {
    const q = this.state.generation_queue[queueId];
    if (!q) return;
    const now = new Date().toISOString();
    q.status = 'completed';
    q.updatedAt = now;
    const gen = this.state.video_generations[q.generationId];
    if (gen) {
      if (actualMeta?.actualModelId && actualMeta.actualModelId !== gen.originalModelId) {
        gen.modelId = actualMeta.actualModelId;
        gen.modelName = actualMeta.actualModelName ?? gen.modelName;
        gen.fallbackUsed = true;
        gen.fallbackReason = actualMeta.fallbackReason;
        q.modelId = actualMeta.actualModelId;
      }
      if (actualMeta?.actualProviderId) {
        gen.providerId = actualMeta.actualProviderId;
      }

      gen.status = 'completed';
      gen.generationStage = 'completed';
      gen.progressPercent = 100;
      gen.progressIndeterminate = false;
      gen.completedAt = now;
      gen.estimatedRemainingSeconds = 0;
      const startRef = gen.processingStartedAt ?? gen.createdAt;
      const computedElapsed = Math.max(1, this.computeElapsedSeconds(startRef));
      gen.processingTimeSeconds = actualMeta?.processingTimeSeconds ?? computedElapsed;
      if (typeof actualMeta?.actualDurationSeconds === 'number' && actualMeta.actualDurationSeconds > 0) {
        gen.actualDurationSeconds = Number(actualMeta.actualDurationSeconds.toFixed(1));
      }
      gen.videoUrl = videoUrl;
      gen.updatedAt = now;

      // Finalize reserved credit deduction strictly once on actual video completion
      if (gen.creditsReserved && !gen.creditsSettled && !gen.creditsRefunded && gen.creditCost > 0) {
        const credits = this.state.user_credits[gen.userId];
        if (credits) {
          credits.reservedCredits = Math.max(0, (credits.reservedCredits ?? 0) - gen.creditCost);
          credits.totalSpent += gen.creditCost;
          credits.updatedAt = now;
          this.recordCreditTransaction({
            userId: gen.userId,
            generationId: gen.id,
            type: 'deduct',
            amount: -gen.creditCost,
            balanceAfter: credits.balance,
            description: `Settled ${gen.creditCost} reserved credits after successful ${gen.modelName} MP4 output.`,
          });
        }
        gen.creditsSettled = true;
      }

      const provider = this.state.model_providers[gen.providerId];
      if (provider) {
        provider.quotaUsedToday += 1;
        provider.lastError = null;
        provider.updatedAt = now;
      }
      this.appendLog({
        generationId: gen.id,
        userId: gen.userId,
        modelId: gen.modelId,
        level: 'info',
        message: gen.fallbackUsed
          ? `Generation completed via free fallback ${gen.modelName} (${gen.resolution}, ${formatDurationLabel(gen.actualDurationSeconds ?? gen.durationSeconds)}).`
          : `Generation completed (${gen.resolution}, ${formatDurationLabel(gen.actualDurationSeconds ?? gen.durationSeconds)}).`,
      });
      this.addNotification(gen.userId, {
        type: 'completed',
        title: 'Video Generation Completed',
        message: gen.fallbackUsed
          ? `Your video finished on free fallback ${gen.modelName} and is ready to preview & download.`
          : `Your ${gen.modelName} video is ready to preview and download.`,
      });
    }
    this.save();
  }

  failGenerationAndRestoreCredits(queueId: string, errorMessage: string) {
    const q = this.state.generation_queue[queueId];
    if (!q) return;
    const now = new Date().toISOString();
    q.status = 'failed';
    q.updatedAt = now;

    const gen = this.state.video_generations[q.generationId];
    if (gen) {
      gen.status = 'failed';
      gen.generationStage = 'failed';
      gen.progressPercent = 0;
      gen.progressIndeterminate = false;
      gen.completedAt = now;
      gen.estimatedRemainingSeconds = 0;
      if (gen.processingStartedAt) {
        gen.processingTimeSeconds = Math.max(1, this.computeElapsedSeconds(gen.processingStartedAt));
      }
      gen.errorMessage = errorMessage.slice(0, 1000);
      gen.updatedAt = now;

      if (gen.creditsReserved && !gen.creditsRefunded && !gen.creditsSettled && gen.creditCost > 0) {
        const credits = this.state.user_credits[gen.userId];
        if (credits) {
          credits.balance += gen.creditCost;
          credits.reservedCredits = Math.max(0, (credits.reservedCredits ?? 0) - gen.creditCost);
          credits.dailyRemaining = Math.min(
            this.state.system_settings.maxDailyGenerations,
            credits.dailyRemaining + 1
          );
          credits.dailyGenerationsUsed = Math.max(0, credits.dailyGenerationsUsed - 1);
          credits.updatedAt = now;
          this.recordCreditTransaction({
            userId: gen.userId,
            generationId: gen.id,
            type: 'restore',
            amount: gen.creditCost,
            balanceAfter: credits.balance,
            description: `Restored ${gen.creditCost} reserved credits after failed generation.`,
          });
        }
        gen.creditsRefunded = true;
      }

      this.appendLog({
        generationId: gen.id,
        userId: gen.userId,
        modelId: gen.modelId,
        level: 'error',
        message:
          gen.creditCost > 0
            ? `Generation failed: ${errorMessage}. Reserved credits (${gen.creditCost}) restored.`
            : `Generation failed: ${errorMessage}.`,
      });
      this.addNotification(gen.userId, {
        type: 'failed',
        title: gen.creditCost > 0 ? 'Generation Failed — Credits Restored' : 'Generation Failed',
        message:
          gen.creditCost > 0
            ? `${errorMessage} (${gen.creditCost} credits returned to your balance.)`
            : errorMessage,
      });
    }
    this.save();
  }

  getGeneration(generationId: string): VideoGenerationRecord | undefined {
    return this.state.video_generations[generationId];
  }

  renameGeneration(
    generationId: string,
    callerUid: string,
    isAdmin: boolean,
    projectTitle: string
  ): VideoGenerationRecord {
    const gen = this.state.video_generations[generationId];
    if (!gen) {
      throw new Error('Video generation not found.');
    }
    if (!isAdmin && gen.userId !== callerUid) {
      throw new Error('Forbidden: You can only rename your own projects.');
    }
    const clean = projectTitle.trim().slice(0, 80);
    if (!clean) {
      throw new Error('Project title cannot be empty.');
    }
    gen.projectTitle = clean;
    gen.updatedAt = new Date().toISOString();
    this.save();
    return gen;
  }

  deleteGeneration(generationId: string, callerUid: string, isAdmin: boolean): boolean {
    const gen = this.state.video_generations[generationId];
    if (!gen) return false;
    if (!isAdmin && gen.userId !== callerUid) {
      throw new Error('Forbidden: You can only delete your own videos.');
    }
    delete this.state.video_generations[generationId];
    for (const [qId, q] of Object.entries(this.state.generation_queue)) {
      if (q.generationId === generationId) {
        delete this.state.generation_queue[qId];
      }
    }
    if (this.persistToDisk) {
      const candidate = path.resolve(VIDEOS_DIR, `${generationId}.mp4`);
      if (candidate.startsWith(VIDEOS_DIR + path.sep) && fs.existsSync(candidate)) {
        fs.unlinkSync(candidate);
      }
    }
    this.save();
    return true;
  }

  markNotificationsRead(uid: string) {
    const list = this.state.notifications[uid];
    if (!list) return;
    for (const item of list) {
      item.read = true;
    }
    this.save();
  }

  addNotification(uid: string, input: Omit<AppNotification, 'id' | 'userId' | 'read' | 'createdAt'>) {
    const list = this.state.notifications[uid] ?? [];
    list.unshift({
      id: `notif_${crypto.randomUUID().slice(0, 12)}`,
      userId: uid,
      type: input.type,
      title: input.title,
      message: input.message,
      read: false,
      createdAt: new Date().toISOString(),
    });
    this.state.notifications[uid] = list.slice(0, 50);
  }

  appendLog(entry: Omit<GenerationLogRecord, 'id' | 'createdAt'>) {
    this.state.generation_logs.push({
      id: `log_${crypto.randomUUID().slice(0, 12)}`,
      ...entry,
      createdAt: new Date().toISOString(),
    });
    if (this.state.generation_logs.length > 500) {
      this.state.generation_logs = this.state.generation_logs.slice(-500);
    }
  }

  submitContactMessage(input: {
    name: string;
    email: string;
    subject: string;
    message: string;
    userId?: string;
  }): ContactMessageRecord {
    const record: ContactMessageRecord = {
      id: `msg_${crypto.randomUUID().slice(0, 12)}`,
      name: input.name.trim().slice(0, 80),
      email: input.email.trim().slice(0, 254),
      subject: input.subject.trim().slice(0, 140),
      message: input.message.trim().slice(0, 2000),
      userId: input.userId,
      createdAt: new Date().toISOString(),
    };
    this.state.contact_messages.unshift(record);
    this.state.contact_messages = this.state.contact_messages.slice(0, 200);
    this.save();
    return record;
  }

  attachGenerationProductionMeta(
    generationId: string,
    patch: {
      directorBrief?: PromptDirectorBrief;
      qualityControl?: QualityControlReport;
      subtitleSrt?: string;
      audioTrackId?: string;
      enhancedPrompt?: string;
      scenes?: VideoSceneRecord[];
    }
  ) {
    const gen = this.state.video_generations[generationId];
    if (!gen) return;
    if (patch.directorBrief) gen.directorBrief = patch.directorBrief;
    if (patch.qualityControl) gen.qualityControl = patch.qualityControl;
    if (patch.subtitleSrt !== undefined) gen.subtitleSrt = patch.subtitleSrt;
    if (patch.audioTrackId !== undefined) gen.audioTrackId = patch.audioTrackId;
    if (patch.enhancedPrompt) gen.enhancedPrompt = patch.enhancedPrompt;
    if (patch.scenes) gen.scenes = patch.scenes;
    gen.updatedAt = new Date().toISOString();
    this.save();
  }

  saveGeneratedImage(record: GeneratedImageRecord) {
    this.state.generated_images[record.id] = record;
    this.save();
    return record;
  }

  getImage(id: string): GeneratedImageRecord | undefined {
    return this.state.generated_images[id];
  }

  recordImageDownload(id: string) {
    const img = this.state.generated_images[id];
    if (!img) return;
    img.downloadCount = (img.downloadCount ?? 0) + 1;
    this.save();
  }

  deleteImage(id: string, callerUid: string, isAdmin: boolean): boolean {
    const img = this.state.generated_images[id];
    if (!img) return false;
    if (!isAdmin && img.userId !== callerUid) {
      throw new Error('Forbidden: You can only delete your own images.');
    }
    delete this.state.generated_images[id];
    if (this.persistToDisk && fs.existsSync(IMAGES_DIR)) {
      for (const ext of ['png', 'jpg', 'webp']) {
        const p = path.resolve(IMAGES_DIR, `${id}.${ext}`);
        if (p.startsWith(IMAGES_DIR + path.sep) && fs.existsSync(p)) {
          fs.unlinkSync(p);
        }
      }
    }
    this.save();
    return true;
  }

  saveAudioTrack(record: AudioTrackRecord) {
    this.state.audio_tracks[record.id] = record;
    this.save();
    return record;
  }

  getAudioTrack(id: string): AudioTrackRecord | undefined {
    return this.state.audio_tracks[id];
  }

  deleteAudioTrack(id: string, callerUid: string, isAdmin: boolean): boolean {
    const track = this.state.audio_tracks[id];
    if (!track) return false;
    if (!isAdmin && track.userId !== callerUid) {
      throw new Error('Forbidden: You can only delete your own audio tracks.');
    }
    delete this.state.audio_tracks[id];
    if (this.persistToDisk) {
      const p = path.resolve(AUDIO_DIR, `${id}.wav`);
      if (p.startsWith(AUDIO_DIR + path.sep) && fs.existsSync(p)) {
        fs.unlinkSync(p);
      }
    }
    this.save();
    return true;
  }

  saveCharacter(record: AiCharacterRecord) {
    this.state.ai_characters[record.id] = record;
    this.save();
    return record;
  }

  getCharacter(id: string): AiCharacterRecord | undefined {
    return this.state.ai_characters[id];
  }

  updateCharacter(id: string, callerUid: string, isAdmin: boolean, patch: Partial<AiCharacterRecord>): AiCharacterRecord {
    const char = this.state.ai_characters[id];
    if (!char) throw new Error('Character not found.');
    if (!isAdmin && char.userId !== callerUid) {
      throw new Error('Forbidden: You can only update your own characters.');
    }
    Object.assign(char, patch, { id: char.id, userId: char.userId, updatedAt: new Date().toISOString() });
    this.save();
    return char;
  }

  deleteCharacter(id: string, callerUid: string, isAdmin: boolean): boolean {
    const char = this.state.ai_characters[id];
    if (!char) return false;
    if (!isAdmin && char.userId !== callerUid) {
      throw new Error('Forbidden: You can only delete your own characters.');
    }
    delete this.state.ai_characters[id];
    this.save();
    return true;
  }

  recordModerationEvent(entry: Omit<ModerationEventRecord, 'id' | 'createdAt'>) {
    this.state.moderation_events.unshift({
      id: `mod_${crypto.randomUUID().slice(0, 12)}`,
      ...entry,
      createdAt: new Date().toISOString(),
    });
    this.state.moderation_events = this.state.moderation_events.slice(0, 200);
    this.save();
  }

  saveEditedVideoGeneration(params: {
    id: string;
    userId: string;
    title: string;
    resolution: VideoResolution;
    durationSeconds: number;
    mp4Buffer: Buffer;
  }): VideoGenerationRecord {
    if (this.persistToDisk) {
      ensureStorageDirs();
      const target = path.resolve(VIDEOS_DIR, `${params.id}.mp4`);
      if (!target.startsWith(VIDEOS_DIR + path.sep)) {
        throw new Error('Invalid video export storage path.');
      }
      fs.writeFileSync(target, params.mp4Buffer);
    }
    const now = new Date().toISOString();
    const record: VideoGenerationRecord = {
      id: params.id,
      userId: params.userId,
      mode: 'video-to-video',
      prompt: `Edited Timeline Project: ${params.title}`,
      enhancedPrompt: params.title,
      style: 'realistic-cinematic',
      modelId: 'ffmpeg-editor',
      modelName: 'Studio Timeline Video Editor',
      providerId: 'local-ffmpeg',
      resolution: params.resolution,
      aspectRatio: '16:9',
      durationSeconds: Math.max(1, Math.round(params.durationSeconds)),
      status: 'completed',
      progressPercent: 100,
      downloadCount: 0,
      creditCost: 0,
      creditsReserved: false,
      creditsSettled: true,
      creditsRefunded: false,
      videoUrl: `/api/videos/${params.id}/stream`,
      createdAt: now,
      updatedAt: now,
    };
    this.state.video_generations[params.id] = record;
    this.save();
    return record;
  }

  getStorageStats() {
    const calcDir = (dir: string) => {
      if (!this.persistToDisk || !fs.existsSync(dir)) return { files: 0, bytes: 0 };
      const entries = fs.readdirSync(dir);
      let bytes = 0;
      for (const f of entries) {
        try {
          const st = fs.statSync(path.join(dir, f));
          if (st.isFile()) bytes += st.size;
        } catch {
          // ignore
        }
      }
      return { files: entries.length, bytes };
    };
    const videos = calcDir(VIDEOS_DIR);
    const images = calcDir(IMAGES_DIR);
    const audio = calcDir(AUDIO_DIR);
    return {
      videos,
      images,
      audio,
      totalBytes: videos.bytes + images.bytes + audio.bytes,
      totalMb: Number(((videos.bytes + images.bytes + audio.bytes) / (1024 * 1024)).toFixed(2)),
    };
  }

  pruneOrphanedMedia(): { removedFiles: number } {
    if (!this.persistToDisk) return { removedFiles: 0 };
    let removedFiles = 0;
    const validVideos = new Set(Object.keys(this.state.video_generations).map((id) => `${id}.mp4`));
    if (fs.existsSync(VIDEOS_DIR)) {
      for (const f of fs.readdirSync(VIDEOS_DIR)) {
        if (!validVideos.has(f)) {
          fs.unlinkSync(path.join(VIDEOS_DIR, f));
          removedFiles += 1;
        }
      }
    }
    const validAudio = new Set(Object.keys(this.state.audio_tracks).map((id) => `${id}.wav`));
    if (fs.existsSync(AUDIO_DIR)) {
      for (const f of fs.readdirSync(AUDIO_DIR)) {
        if (!validAudio.has(f)) {
          fs.unlinkSync(path.join(AUDIO_DIR, f));
          removedFiles += 1;
        }
      }
    }
    const validImgs = new Set(Object.keys(this.state.generated_images));
    if (fs.existsSync(IMAGES_DIR)) {
      for (const f of fs.readdirSync(IMAGES_DIR)) {
        const stem = f.replace(/\.[^.]+$/, '');
        if (!validImgs.has(stem)) {
          fs.unlinkSync(path.join(IMAGES_DIR, f));
          removedFiles += 1;
        }
      }
    }
    return { removedFiles };
  }

  // Admin operations
  getAdminOverview() {
    this.refreshProviderHealth();
    const today = getTodayIsoDate();
    const allUsers = Object.values(this.state.users);
    const allGenerations = Object.values(this.state.video_generations);
    const dailyGenerations = allGenerations.filter((g) => g.createdAt.startsWith(today));
    const failedGenerations = allGenerations.filter((g) => g.status === 'failed');
    const activeUsersCount = allUsers.filter((u) => u.accountStatus === 'active').length;

    return {
      stats: {
        registeredUsers: allUsers.length,
        activeUsers: activeUsersCount,
        totalGeneratedVideos: allGenerations.length,
        totalGeneratedImages: Object.keys(this.state.generated_images).length,
        totalAudioTracks: Object.keys(this.state.audio_tracks).length,
        totalCharacters: Object.keys(this.state.ai_characters).length,
        dailyGenerations: dailyGenerations.length,
        failedGenerations: failedGenerations.length,
        queuedJobs: Object.values(this.state.generation_queue).filter(
          (q) => q.status === 'queued' || q.status === 'processing'
        ).length,
      },
      users: allUsers.map((u) => ({
        ...u,
        credits: this.state.user_credits[u.uid] ?? null,
      })),
      models: Object.values(this.state.ai_models),
      providers: Object.values(this.state.model_providers),
      settings: this.state.system_settings,
      queue: Object.values(this.state.generation_queue).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
      logs: this.state.generation_logs.slice(-100).reverse(),
      admins: Object.values(this.state.admin_users),
      contactMessages: this.state.contact_messages.slice(0, 50),
      moderationEvents: this.state.moderation_events.slice(0, 60),
      storageStats: this.getStorageStats(),
      systemHealth: {
        uptimeSeconds: Math.floor(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        storageReady: this.persistToDisk ? fs.existsSync(VIDEOS_DIR) : true,
        timestamp: new Date().toISOString(),
      },
    };
  }

  updateSystemSettings(patch: Partial<SystemSettings>): SystemSettings {
    const s = this.state.system_settings;
    if (typeof patch.newUserFreeCredits === 'number' && patch.newUserFreeCredits >= 0) {
      s.newUserFreeCredits = Math.min(10000, Math.floor(patch.newUserFreeCredits));
    }
    if (typeof patch.dailyLoginBonusCredits === 'number' && patch.dailyLoginBonusCredits >= 0) {
      s.dailyLoginBonusCredits = Math.min(10000, Math.floor(patch.dailyLoginBonusCredits));
    }
    if (typeof patch.cost720p === 'number' && patch.cost720p >= 0) {
      s.cost720p = Math.min(1000, Math.floor(patch.cost720p));
    }
    if (typeof patch.cost1080p === 'number' && patch.cost1080p >= 0) {
      s.cost1080p = Math.min(1000, Math.floor(patch.cost1080p));
    }
    if (typeof patch.maxDailyGenerations === 'number' && patch.maxDailyGenerations >= 0) {
      s.maxDailyGenerations = Math.min(10000, Math.floor(patch.maxDailyGenerations));
    }
    if (
      typeof patch.maxVideoDurationSeconds === 'number' &&
      patch.maxVideoDurationSeconds >= 1 &&
      patch.maxVideoDurationSeconds <= MAX_VIDEO_DURATION_SECONDS
    ) {
      s.maxVideoDurationSeconds = Math.floor(patch.maxVideoDurationSeconds);
    }
    if (
      typeof patch.maxLongVideoDurationSeconds === 'number' &&
      patch.maxLongVideoDurationSeconds >= 1 &&
      patch.maxLongVideoDurationSeconds <= MAX_VIDEO_DURATION_SECONDS
    ) {
      s.maxLongVideoDurationSeconds = Math.floor(patch.maxLongVideoDurationSeconds);
    }
    if (Array.isArray(patch.enabledDurationPresets)) {
      const cleaned = patch.enabledDurationPresets
        .filter((n): n is number => typeof n === 'number' && n >= 1 && n <= MAX_VIDEO_DURATION_SECONDS)
        .map((n) => Math.floor(n));
      if (cleaned.length > 0) {
        s.enabledDurationPresets = Array.from(new Set(cleaned)).sort((a, b) => a - b);
      }
    }
    if (Array.isArray(patch.durationCreditTiers)) {
      const sanitized: DurationCreditTier[] = patch.durationCreditTiers
        .filter(
          (t) =>
            t &&
            typeof t.id === 'string' &&
            typeof t.label === 'string' &&
            typeof t.minSeconds === 'number' &&
            typeof t.maxSeconds === 'number' &&
            typeof t.credits === 'number' &&
            t.credits >= 0
        )
        .map((t) => ({
          id: t.id.slice(0, 40),
          label: t.label.slice(0, 40),
          minSeconds: Math.max(1, Math.floor(t.minSeconds)),
          maxSeconds: Math.min(MAX_VIDEO_DURATION_SECONDS, Math.floor(t.maxSeconds)),
          credits: Math.min(50000, Math.floor(t.credits)),
        }));
      if (sanitized.length > 0) {
        s.durationCreditTiers = sanitized;
      }
    }
    if (patch.modelCreditSurcharges && typeof patch.modelCreditSurcharges === 'object') {
      const nextMap: Record<string, number> = {};
      for (const [mId, val] of Object.entries(patch.modelCreditSurcharges)) {
        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          nextMap[mId] = Math.min(1000, Math.floor(val));
        }
      }
      s.modelCreditSurcharges = nextMap;
    }
    if (typeof patch.maintenanceMode === 'boolean') {
      s.maintenanceMode = patch.maintenanceMode;
    }
    // Free-Only Mode stays strictly enforced so no paid service can be silently enabled
    s.freeOnlyMode = true;
    if (typeof patch.developerBrandingEnabled === 'boolean') {
      s.developerBrandingEnabled = patch.developerBrandingEnabled;
    }
    if (
      patch.developerBrandingStyle === 'gradient' ||
      patch.developerBrandingStyle === 'minimal' ||
      patch.developerBrandingStyle === 'signature'
    ) {
      s.developerBrandingStyle = patch.developerBrandingStyle;
    }
    s.updatedAt = new Date().toISOString();
    this.save();
    return s;
  }

  updateModelConfig(
    modelId: string,
    patch: Partial<Pick<AiModelConfig, 'enabled' | 'quotaInfo' | 'supportsTextToVideo' | 'supportsImageToVideo'>>
  ): AiModelConfig {
    const model = this.state.ai_models[modelId];
    if (!model) throw new Error('Model not found.');
    if ((model.requiresBilling || model.id === 'google-veo') && patch.enabled === true) {
      throw new Error('Paid/billing models cannot be enabled under the 100% Free-Only Policy.');
    }
    if (typeof patch.enabled === 'boolean') model.enabled = patch.enabled;
    if (typeof patch.quotaInfo === 'string') model.quotaInfo = patch.quotaInfo.slice(0, 240);
    if (typeof patch.supportsTextToVideo === 'boolean') model.supportsTextToVideo = patch.supportsTextToVideo;
    if (typeof patch.supportsImageToVideo === 'boolean') model.supportsImageToVideo = patch.supportsImageToVideo;
    this.refreshProviderHealth();
    return this.state.ai_models[modelId];
  }

  updateProviderConfig(
    providerId: string,
    patch: Partial<Pick<ModelProviderConfig, 'enabled' | 'quotaLimitDaily' | 'quotaUsedToday' | 'lastError'>>
  ): ModelProviderConfig {
    const provider = this.state.model_providers[providerId];
    if (!provider) throw new Error('Provider not found.');
    if ((provider.requiresBilling || provider.id === 'google-veo') && patch.enabled === true) {
      throw new Error('Paid/billing providers cannot be enabled under the 100% Free-Only Policy.');
    }
    if (typeof patch.enabled === 'boolean') provider.enabled = patch.enabled;
    if (typeof patch.quotaLimitDaily === 'number' && patch.quotaLimitDaily >= 0) {
      provider.quotaLimitDaily = Math.min(1000000, Math.floor(patch.quotaLimitDaily));
    }
    if (typeof patch.quotaUsedToday === 'number' && patch.quotaUsedToday >= 0) {
      provider.quotaUsedToday = Math.min(1000000, Math.floor(patch.quotaUsedToday));
    }
    if (patch.lastError === null) {
      provider.lastError = null;
      providerRegistry.clearCooldown(providerId);
    }
    this.refreshProviderHealth();
    return this.state.model_providers[providerId];
  }

  adjustUserCredits(uid: string, delta: number, reason: string): UserCredits {
    const credits = this.state.user_credits[uid];
    if (!credits) throw new Error('User credit record not found.');
    const nextBalance = Math.max(0, Math.min(1000000, credits.balance + Math.trunc(delta)));
    const actualDelta = nextBalance - credits.balance;
    credits.balance = nextBalance;
    if (actualDelta > 0) {
      credits.totalEarned += actualDelta;
    }
    credits.updatedAt = new Date().toISOString();

    this.recordCreditTransaction({
      userId: uid,
      type: 'admin_adjust',
      amount: actualDelta,
      balanceAfter: nextBalance,
      description: reason || 'Administrator credit adjustment.',
    });

    this.addNotification(uid, {
      type: 'credits',
      title: actualDelta >= 0 ? 'Credits Added by Admin' : 'Credits Adjusted by Admin',
      message: `${actualDelta >= 0 ? `+${actualDelta}` : actualDelta} credits (${reason || 'Administrator adjustment'}).`,
    });
    this.appendLog({
      userId: uid,
      level: 'info',
      message: `Admin adjusted credits by ${actualDelta} (${reason || 'manual adjustment'}). New balance: ${nextBalance}.`,
    });
    this.save();
    return credits;
  }

  updateUserAccountStatus(uid: string, status: 'active' | 'suspended' | 'banned'): UserRecord {
    const user = this.state.users[uid];
    if (!user) throw new Error('User not found.');
    if (user.isOwner || user.email?.toLowerCase() === OFFICIAL_OWNER_EMAIL) {
      throw new Error('The official Owner account cannot be suspended or banned.');
    }
    user.accountStatus = status;
    user.updatedAt = new Date().toISOString();
    this.appendLog({
      userId: uid,
      level: 'warn',
      message: `Admin changed account status to '${status}'.`,
    });
    this.save();
    return user;
  }

  addAdminEntry(entry: { uid: string; email: string; displayName?: string }): AdminEntry {
    const record: AdminEntry = {
      uid: entry.uid.trim(),
      email: entry.email.trim().toLowerCase(),
      displayName: (entry.displayName || entry.email.split('@')[0]).trim(),
      addedAt: new Date().toISOString(),
    };
    this.state.admin_users[record.uid] = record;
    if (this.state.users[record.uid]) {
      this.state.users[record.uid].role = 'admin';
    }
    this.save();
    return record;
  }

  removeAdminEntry(uid: string) {
    const user = this.state.users[uid];
    if (user?.isOwner || user?.email?.toLowerCase() === OFFICIAL_OWNER_EMAIL) {
      throw new Error('Official Owner privileges cannot be revoked.');
    }
    delete this.state.admin_users[uid];
    if (this.state.users[uid]) {
      this.state.users[uid].role = 'user';
    }
    this.save();
  }

  cancelQueueItem(queueId: string) {
    const q = this.state.generation_queue[queueId];
    if (!q) throw new Error('Queue item not found.');
    if (q.status === 'completed' || q.status === 'failed') {
      throw new Error('Cannot cancel a finished job.');
    }
    this.failGenerationAndRestoreCredits(queueId, 'Cancelled by administrator.');
    q.status = 'cancelled';
    this.save();
  }

  requeueItem(queueId: string): GenerationQueueRecord {
    const q = this.state.generation_queue[queueId];
    if (!q) throw new Error('Queue item not found.');
    const gen = this.state.video_generations[q.generationId];
    if (!gen) throw new Error('Associated generation not found.');
    const now = new Date().toISOString();
    q.status = 'queued';
    q.attempts = 0;
    q.updatedAt = now;
    gen.status = 'queued';
    gen.progressPercent = 5;
    gen.errorMessage = undefined;
    gen.updatedAt = now;
    this.save();
    return q;
  }

  getQueuedItems(): GenerationQueueRecord[] {
    return Object.values(this.state.generation_queue)
      .filter((q) => q.status === 'queued')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
}

export const studioStore = new StudioStore();
