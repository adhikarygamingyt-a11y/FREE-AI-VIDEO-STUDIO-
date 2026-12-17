import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { requireAdmin, requireAuth, type AuthenticatedRequest } from './server/auth';
import {
  AUDIO_DIR,
  saveAudioAssetToDisk,
  synthesizeProceduralAudioBedWav,
  synthesizeSpeechWav,
} from './server/audioService';
import { assistPromptWithDirector } from './server/characterDirector';
import {
  ANATOMY_CURRICULUM,
  FERTILIZATION_STAGES,
  PREGNANCY_MILESTONES,
  answerBiologyQuestion,
} from './server/educationService';
import { IMAGES_DIR, generateFreeAiImage } from './server/imageService';
import { generateTalkingAvatarVideo } from './server/lipSyncService';
import { verifyPromptSafety } from './server/moderation';
import { VideoQueueEngine } from './server/queueEngine';
import { providerRegistry } from './server/providers/registry';
import { studioStore, VIDEOS_DIR } from './server/store';
import { createExportVideoId, exportEditedVideoMp4 } from './server/videoEditor';
import type {
  AiCharacterRecord,
  AspectRatio,
  AudioTrackRecord,
  CameraMovementId,
  CinematicStyleId,
  GeneratedImageRecord,
  GenerationMode,
  ImageStyleId,
  LightingPresetId,
  StudioLanguage,
  VideoEditorExportRequest,
  VideoGenerationRecord,
  VideoQualityMode,
  VideoResolution,
  VideoWorkflowPreset,
  VoiceGender,
} from './src/types/studio';

const PORT = Number(process.env.PORT) || 3000;
const STREAM_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function createSignedStreamToken(assetId: string, userId: string, expiresAtMs: number): string {
  const payload = `${assetId}:${userId}:${expiresAtMs}`;
  const sig = crypto.createHmac('sha256', STREAM_SECRET).update(payload).digest('hex');
  return `${expiresAtMs}.${sig}`;
}

function verifySignedStreamToken(assetId: string, userId: string, token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const expiresAtMs = Number(parts[0]);
  if (!Number.isFinite(expiresAtMs) || Date.now() > expiresAtMs) return false;
  const expected = createSignedStreamToken(assetId, userId, expiresAtMs);
  const expectedSig = expected.split('.')[1];
  const providedSig = parts[1];
  if (expectedSig.length !== providedSig.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(providedSig));
}

function attachSignedVideoUrls(generations: VideoGenerationRecord[]): VideoGenerationRecord[] {
  const expires = Date.now() + 6 * 60 * 60 * 1000;
  return generations.map((g) => {
    if (g.status === 'completed' && g.videoUrl) {
      const st = createSignedStreamToken(g.id, g.userId, expires);
      return {
        ...g,
        videoUrl: `/api/videos/${g.id}/stream?st=${encodeURIComponent(st)}`,
      };
    }
    return g;
  });
}

function attachSignedImageUrls(images: GeneratedImageRecord[]): GeneratedImageRecord[] {
  const expires = Date.now() + 6 * 60 * 60 * 1000;
  return images.map((img) => {
    const st = createSignedStreamToken(img.id, img.userId, expires);
    return {
      ...img,
      imageUrl: `/api/images/${img.id}/stream?st=${encodeURIComponent(st)}`,
    };
  });
}

function attachSignedAudioUrls(tracks: AudioTrackRecord[]): AudioTrackRecord[] {
  const expires = Date.now() + 6 * 60 * 60 * 1000;
  return tracks.map((t) => {
    const st = createSignedStreamToken(t.id, t.userId, expires);
    return {
      ...t,
      audioUrl: `/api/audio/${t.id}/stream?st=${encodeURIComponent(st)}`,
    };
  });
}

function attachSignedCharacterUrls(chars: AiCharacterRecord[]): AiCharacterRecord[] {
  const expires = Date.now() + 6 * 60 * 60 * 1000;
  return chars.map((c) => {
    if (c.portraitImageId) {
      const st = createSignedStreamToken(c.portraitImageId, c.userId, expires);
      return {
        ...c,
        portraitUrl: `/api/images/${c.portraitImageId}/stream?st=${encodeURIComponent(st)}`,
      };
    }
    return c;
  });
}

function verifyImageMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function verifyVideoMagicBytes(buf: Buffer): boolean {
  if (buf.length < 16) return false;
  // MP4/MOV ('ftyp' at byte 4..8) or WebM/EBML (1A 45 DF A3)
  const isMp4 = buf.subarray(4, 8).toString('ascii') === 'ftyp';
  const isWebm = buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  return isMp4 || isWebm;
}

function findImageFilePath(id: string): { path: string; ext: string; mime: string } | null {
  if (!fs.existsSync(IMAGES_DIR)) return null;
  for (const ext of ['png', 'jpg', 'webp'] as const) {
    const p = path.resolve(IMAGES_DIR, `${id}.${ext}`);
    if (p.startsWith(IMAGES_DIR + path.sep) && fs.existsSync(p)) {
      return {
        path: p,
        ext,
        mime: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg',
      };
    }
  }
  return null;
}

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max
  },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.mimetype)) {
      cb(new Error('Unsupported image format. Allowed formats: JPG, JPEG, PNG, WebP.'));
      return;
    }
    cb(null, true);
  },
});

const videoUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 40 * 1024 * 1024, // 40 MB max per clip
  },
  fileFilter: (_req, file, cb) => {
    const allowed = ['video/mp4', 'video/webm', 'video/quicktime'];
    if (!allowed.includes(file.mimetype)) {
      cb(new Error('Unsupported video format. Allowed formats: MP4, WebM, MOV.'));
      return;
    }
    cb(null, true);
  },
});

async function assertAuthorizedAsset(
  req: express.Request,
  assetId: string,
  ownerUserId: string
): Promise<boolean> {
  const st = typeof req.query.st === 'string' ? req.query.st : '';
  if (st && verifySignedStreamToken(assetId, ownerUserId, st)) {
    return true;
  }
  if (req.headers.authorization?.startsWith('Bearer ')) {
    try {
      const { verifyBearerToken } = await import('./server/auth');
      const caller = await verifyBearerToken(req.headers.authorization);
      return (
        caller.uid === ownerUserId ||
        studioStore.isAdmin(caller.uid, caller.email, caller.emailVerified)
      );
    } catch {
      return false;
    }
  }
  return false;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  const queueEngine = new VideoQueueEngine(studioStore);
  queueEngine.start(1500);
  void providerRegistry.refreshLiveProbes().then(() => studioStore.refreshProviderHealth()).catch(() => {});

  const authGuard = requireAuth((uid) => studioStore.isUserActive(uid));
  const adminGuard = requireAdmin((uid, email, verified) =>
    studioStore.isAdmin(uid, email, verified)
  );

  // Public health & catalog
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'FREE AI VIDEO STUDIO', freeOnlyMode: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/catalog', async (_req, res) => {
    if (!providerRegistry.hasFreshProbe(45_000)) {
      await Promise.race([
        providerRegistry.refreshLiveProbes().then(() => studioStore.refreshProviderHealth()),
        new Promise<void>((resolve) => setTimeout(resolve, 3500)),
      ]).catch(() => {});
    }
    res.json(studioStore.getCatalog());
  });

  app.post('/api/providers/refresh', async (_req, res) => {
    await providerRegistry.refreshLiveProbes(true);
    res.json(studioStore.getCatalog());
  });

  app.post('/api/contact', (req, res) => {
    const { name, email, subject, message } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      typeof email !== 'string' ||
      typeof subject !== 'string' ||
      typeof message !== 'string' ||
      name.trim().length < 1 ||
      !email.includes('@') ||
      subject.trim().length < 2 ||
      message.trim().length < 5
    ) {
      res.status(400).json({ error: 'Please provide a valid name, email, subject, and message (at least 5 characters).' });
      return;
    }
    const saved = studioStore.submitContactMessage({ name, email, subject, message });
    res.status(201).json({ ok: true, id: saved.id });
  });

  // Public biology curriculum endpoint
  app.get('/api/education/curriculum', (_req, res) => {
    res.json({
      curriculum: ANATOMY_CURRICULUM,
      modules: ANATOMY_CURRICULUM,
      fertilizationStages: FERTILIZATION_STAGES,
      pregnancyMilestones: PREGNANCY_MILESTONES,
    });
  });

  app.post('/api/education/explain', async (req, res) => {
    try {
      const question = String(req.body?.question ?? '').trim();
      const language = (req.body?.language || 'en-US') as StudioLanguage;
      const topicContext = typeof req.body?.topicContext === 'string' ? req.body.topicContext : undefined;
      if (question.length < 3) {
        res.status(400).json({ error: 'Please ask a biology or anatomy question of at least 3 characters.' });
        return;
      }
      const safety = await verifyPromptSafety(question, { allowEducationalAnatomy: true });
      if (!safety.allowed) {
        studioStore.recordModerationEvent({
          surface: 'education',
          promptSnippet: question.slice(0, 140),
          category: safety.category,
          reason: safety.reason || 'Blocked policy violation',
        });
        res.status(400).json({ error: safety.reason });
        return;
      }
      const result = await answerBiologyQuestion({ question, language, topicContext });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to answer biology question.' });
    }
  });

  // Authenticated User Session & Profile
  app.post('/api/auth/session', authGuard, (req: AuthenticatedRequest, res) => {
    const caller = req.caller!;
    const result = studioStore.upsertUserSession(caller);
    res.json({
      user: result.user,
      credits: result.credits,
      bonusAwarded: result.bonusAwarded,
      isNewUser: result.isNewUser,
      isOwner: result.isOwner,
      isAdmin: studioStore.isAdmin(caller.uid, caller.email, caller.emailVerified),
    });
  });

  app.patch('/api/user/profile', authGuard, (req: AuthenticatedRequest, res) => {
    try {
      studioStore.ensureUserSession(req.caller!);
      const updated = studioStore.updateUserProfile(req.caller!.uid, {
        displayName: req.body?.displayName,
        notificationsEnabled: req.body?.notificationsEnabled,
        preferredStyle: req.body?.preferredStyle,
      });
      res.json({ user: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update profile.' });
    }
  });

  app.get('/api/user/dashboard', authGuard, (req: AuthenticatedRequest, res) => {
    const ensured = studioStore.ensureUserSession(req.caller!);
    const dashboard = studioStore.getUserDashboard(req.caller!.uid);
    res.json({
      ...dashboard,
      isOwner: ensured.isOwner,
      isAdmin: ensured.isAdmin,
      generations: attachSignedVideoUrls(dashboard.generations),
      images: attachSignedImageUrls(dashboard.images),
      audioTracks: attachSignedAudioUrls(dashboard.audioTracks),
      characters: attachSignedCharacterUrls(dashboard.characters),
    });
  });

  app.post('/api/notifications/read', authGuard, (req: AuthenticatedRequest, res) => {
    studioStore.ensureUserSession(req.caller!);
    studioStore.markNotificationsRead(req.caller!.uid);
    res.json({ ok: true });
  });

  // Deterministic pre-start & live ETA estimator endpoint
  app.get('/api/generations/estimate', (req, res) => {
    const modelId = String(req.query.modelId || 'ltx-video');
    const rawMode = String(req.query.mode || 'text-to-video');
    const mode: GenerationMode =
      rawMode === 'image-to-video' || rawMode === 'video-to-video' ? rawMode : 'text-to-video';
    const rawRes = String(req.query.resolution || '720p');
    const resolution: VideoResolution =
      rawRes === '480p' || rawRes === '1080p' ? rawRes : '720p';
    const durationSeconds = Number(req.query.durationSeconds || 5);
    const qualityMode: VideoQualityMode = req.query.qualityMode === 'fast' ? 'fast' : 'high';
    const hasAudio = req.query.hasAudio !== 'false';
    const hasLipSync = req.query.hasLipSync === 'true';

    const estimate = studioStore.getGenerationEtaEstimate({
      modelId,
      mode,
      resolution,
      durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : 5,
      qualityMode,
      hasAudio,
      hasLipSync,
    });
    res.json(estimate);
  });

  // Smart Story & Prompt Assistant (Gemini 4 Hydrogen + deterministic fallback)
  app.post('/api/assistant/enhance-prompt', authGuard, async (req: AuthenticatedRequest, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      const style = (req.body?.style || 'realistic-cinematic') as CinematicStyleId;
      const characterId = typeof req.body?.characterId === 'string' ? req.body.characterId : undefined;
      const dialogueLanguage = req.body?.dialogueLanguage as StudioLanguage | undefined;

      if (prompt.length < 4) {
        res.status(400).json({ error: 'Enter at least 4 characters describing your idea first.' });
        return;
      }

      const allowEdu =
        style === 'educational-animation' || style === 'pregnancy-fetal' || style === 'anatomy-3d';
      const safety = await verifyPromptSafety(prompt, { allowEducationalAnatomy: allowEdu });
      if (!safety.allowed) {
        studioStore.recordModerationEvent({
          userId: req.caller!.uid,
          surface: 'video',
          promptSnippet: prompt.slice(0, 140),
          category: safety.category,
          reason: safety.reason || 'Safety violation',
        });
        res.status(400).json({ error: safety.reason });
        return;
      }

      const char = characterId ? studioStore.getCharacter(characterId) : undefined;
      const result = await assistPromptWithDirector({
        prompt,
        style,
        character: char && char.userId === req.caller!.uid ? char : undefined,
        dialogueLanguage,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Prompt assistant failed.' });
    }
  });

  // Generation submission: Text-to-Video
  app.post('/api/generations/text-to-video', authGuard, async (req: AuthenticatedRequest, res) => {
    try {
      studioStore.ensureUserSession(req.caller!);
      const {
        projectTitle,
        workflowPreset,
        prompt,
        style,
        modelId,
        resolution,
        aspectRatio,
        durationSeconds,
        autoFallback,
        cameraMovement,
        lightingPreset,
        qualityMode,
        includeAudio,
        variationCount,
        seed,
        voiceConsentConfirmed,
        characterId,
        dialogueLanguage,
        dialogueGender,
        dialogueScript,
        includeBgm,
        enableLipSync,
        extendFromGenerationId,
      } = req.body ?? {};

      const promptText = String(prompt ?? '');
      const styleId = (style || 'realistic-cinematic') as CinematicStyleId;
      const allowEdu =
        styleId === 'educational-animation' ||
        styleId === 'pregnancy-fetal' ||
        styleId === 'anatomy-3d';

      const safety = await verifyPromptSafety(`${promptText} ${String(dialogueScript ?? '')}`, {
        allowEducationalAnatomy: allowEdu,
      });
      if (!safety.allowed) {
        studioStore.recordModerationEvent({
          userId: req.caller!.uid,
          surface: 'video',
          promptSnippet: promptText.slice(0, 140),
          category: safety.category,
          reason: safety.reason || 'Safety violation',
        });
        res.status(400).json({ error: safety.reason });
        return;
      }

      const safeVariations = Number(variationCount) === 2 ? 2 : 1;
      const baseSeed =
        typeof seed === 'number' && Number.isFinite(seed) ? Math.floor(seed) : undefined;
      const commonInput = {
        userId: req.caller!.uid,
        caller: req.caller!,
        mode: 'text-to-video' as const,
        workflowPreset: workflowPreset as VideoWorkflowPreset | undefined,
        prompt: promptText,
        style: styleId,
        modelId: String(modelId ?? ''),
        resolution: (resolution || '720p') as VideoResolution,
        aspectRatio: (aspectRatio || '16:9') as AspectRatio,
        durationSeconds: Number(durationSeconds || 5),
        autoFallback: autoFallback !== false,
        cameraMovement: cameraMovement as CameraMovementId | undefined,
        lightingPreset: lightingPreset as LightingPresetId | undefined,
        qualityMode: (qualityMode === 'fast' ? 'fast' : 'high') as VideoQualityMode,
        includeAudio: includeAudio !== false,
        variationCount: safeVariations,
        voiceConsentConfirmed: Boolean(voiceConsentConfirmed),
        characterId: typeof characterId === 'string' && characterId ? characterId : undefined,
        dialogueLanguage: dialogueLanguage as StudioLanguage | undefined,
        dialogueGender: dialogueGender as VoiceGender | undefined,
        dialogueScript: typeof dialogueScript === 'string' ? dialogueScript : undefined,
        includeBgm: includeBgm !== false,
        enableLipSync: enableLipSync !== false,
        extendFromGenerationId:
          typeof extendFromGenerationId === 'string' && VALID_ID_REGEX.test(extendFromGenerationId)
            ? extendFromGenerationId
            : undefined,
      };

      const enqueued = studioStore.enqueueGeneration({
        ...commonInput,
        projectTitle: typeof projectTitle === 'string' ? projectTitle : undefined,
        seed: baseSeed,
      });

      const variations = [enqueued.generation];
      if (safeVariations === 2) {
        try {
          const second = studioStore.enqueueGeneration({
            ...commonInput,
            projectTitle:
              typeof projectTitle === 'string' && projectTitle.trim()
                ? `${projectTitle.trim()} (Take 2)`
                : undefined,
            seed: (baseSeed ?? 1000) + 1,
          });
          variations.push(second.generation);
        } catch {
          // If second variation hits quota/rate limit, still succeed with primary
        }
      }

      void queueEngine.processNext();
      res.status(202).json({ ...enqueued, variations });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to enqueue generation.' });
    }
  });

  // Generation submission: Image-to-Video (supports single frame, First+Last frame, and up to 3 reference images)
  app.post(
    '/api/generations/image-to-video',
    authGuard,
    imageUpload.fields([
      { name: 'image', maxCount: 1 },
      { name: 'lastFrame', maxCount: 1 },
      { name: 'references', maxCount: 3 },
    ]),
    async (req: AuthenticatedRequest, res) => {
      try {
        const filesMap = (req.files as Record<string, Express.Multer.File[]>) ?? {};
        const primaryFile = filesMap.image?.[0] ?? filesMap.references?.[0];
        const lastFrameFile = filesMap.lastFrame?.[0];
        const refFiles = filesMap.references ?? [];

        const extendFromGenerationIdRaw =
          typeof req.body?.extendFromGenerationId === 'string'
            ? req.body.extendFromGenerationId.trim()
            : undefined;
        const validExtendId =
          extendFromGenerationIdRaw && VALID_ID_REGEX.test(extendFromGenerationIdRaw)
            ? extendFromGenerationIdRaw
            : undefined;

        if (!primaryFile && !validExtendId) {
          res.status(400).json({ error: 'Please upload a JPG, JPEG, PNG, or WebP source image.' });
          return;
        }
        for (const f of [primaryFile, lastFrameFile, ...refFiles].filter(Boolean) as Express.Multer.File[]) {
          if (!verifyImageMagicBytes(f.buffer, f.mimetype)) {
            res.status(400).json({ error: `Uploaded file "${f.originalname}" is not a valid JPG, PNG, or WebP image.` });
            return;
          }
        }

        studioStore.ensureUserSession(req.caller!);
        const {
          projectTitle,
          workflowPreset,
          prompt,
          style,
          modelId,
          resolution,
          aspectRatio,
          durationSeconds,
          autoFallback,
          cameraMovement,
          lightingPreset,
          qualityMode,
          includeAudio,
          variationCount,
          seed,
          voiceConsentConfirmed,
          characterId,
          dialogueLanguage,
          dialogueGender,
          dialogueScript,
          includeBgm,
          enableLipSync,
        } = req.body ?? {};

        const promptText = String(prompt ?? '');
        const styleId = (style || 'realistic-cinematic') as CinematicStyleId;
        const safety = await verifyPromptSafety(`${promptText} ${String(dialogueScript ?? '')}`, {
          allowEducationalAnatomy:
            styleId === 'educational-animation' || styleId === 'pregnancy-fetal' || styleId === 'anatomy-3d',
        });
        if (!safety.allowed) {
          studioStore.recordModerationEvent({
            userId: req.caller!.uid,
            surface: 'video',
            promptSnippet: promptText.slice(0, 140),
            category: safety.category,
            reason: safety.reason || 'Safety violation',
          });
          res.status(400).json({ error: safety.reason });
          return;
        }

        const hashSource = primaryFile?.buffer ?? Buffer.from(validExtendId || 'extend');
        const imageHash = crypto.createHash('sha256').update(hashSource).digest('hex').slice(0, 16);

        const enqueued = studioStore.enqueueGeneration({
          userId: req.caller!.uid,
          caller: req.caller!,
          projectTitle: typeof projectTitle === 'string' ? projectTitle : undefined,
          mode: 'image-to-video',
          workflowPreset: workflowPreset as VideoWorkflowPreset | undefined,
          prompt: promptText,
          style: styleId,
          modelId: String(modelId ?? ''),
          resolution: (resolution || '720p') as VideoResolution,
          aspectRatio: (aspectRatio || '16:9') as AspectRatio,
          durationSeconds: Number(durationSeconds || 5),
          autoFallback: autoFallback !== 'false' && autoFallback !== false,
          sourceImageName: primaryFile ? primaryFile.originalname.slice(0, 120) : `Extended (${validExtendId})`,
          imageSignature: imageHash,
          cameraMovement: cameraMovement as CameraMovementId | undefined,
          lightingPreset: lightingPreset as LightingPresetId | undefined,
          qualityMode: (qualityMode === 'fast' ? 'fast' : 'high') as VideoQualityMode,
          includeAudio: includeAudio !== 'false' && includeAudio !== false,
          variationCount: Number(variationCount) === 2 ? 2 : 1,
          seed: seed !== undefined && seed !== '' && Number.isFinite(Number(seed)) ? Number(seed) : undefined,
          voiceConsentConfirmed: voiceConsentConfirmed === 'true' || voiceConsentConfirmed === true,
          referenceImagesCount: refFiles.length || (primaryFile ? 1 : 0),
          extendFromGenerationId: validExtendId,
          characterId: typeof characterId === 'string' && characterId ? characterId : undefined,
          dialogueLanguage: dialogueLanguage as StudioLanguage | undefined,
          dialogueGender: dialogueGender as VoiceGender | undefined,
          dialogueScript: typeof dialogueScript === 'string' ? dialogueScript : undefined,
          includeBgm: includeBgm !== 'false' && includeBgm !== false,
          enableLipSync: enableLipSync !== 'false' && enableLipSync !== false,
        });

        queueEngine.attachImagePayload(enqueued.generation.id, {
          imageBytes: primaryFile?.buffer,
          imageMimeType: primaryFile
            ? primaryFile.mimetype === 'image/jpg'
              ? 'image/jpeg'
              : primaryFile.mimetype
            : undefined,
          lastFrameBytes: lastFrameFile?.buffer,
          lastFrameMimeType: lastFrameFile
            ? lastFrameFile.mimetype === 'image/jpg'
              ? 'image/jpeg'
              : lastFrameFile.mimetype
            : undefined,
          referenceImages: refFiles.map((rf) => ({
            imageBytes: rf.buffer,
            imageMimeType: rf.mimetype === 'image/jpg' ? 'image/jpeg' : rf.mimetype,
          })),
        });
        void queueEngine.processNext();

        res.status(202).json(enqueued);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to enqueue Image-to-Video.' });
      }
    }
  );

  // Generation submission: Video-to-Video & AI Video Editing
  app.post(
    '/api/generations/video-to-video',
    authGuard,
    videoUpload.single('video'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'Please upload an MP4, WebM, or MOV source video.' });
          return;
        }
        if (!verifyVideoMagicBytes(file.buffer)) {
          res.status(400).json({ error: 'Uploaded file signature does not match a valid MP4, MOV, or WebM video.' });
          return;
        }

        studioStore.ensureUserSession(req.caller!);
        const {
          projectTitle,
          workflowPreset,
          prompt,
          editInstruction,
          style,
          modelId,
          resolution,
          aspectRatio,
          durationSeconds,
          cameraMovement,
          lightingPreset,
          qualityMode,
          includeAudio,
          seed,
          voiceConsentConfirmed,
          dialogueLanguage,
          dialogueGender,
          dialogueScript,
          includeBgm,
          enableLipSync,
        } = req.body ?? {};

        const promptText = String(prompt ?? editInstruction ?? 'Cinematic Video-to-Video transformation');
        const safety = await verifyPromptSafety(`${promptText} ${String(editInstruction ?? '')} ${String(dialogueScript ?? '')}`, {
          allowEducationalAnatomy: true,
        });
        if (!safety.allowed) {
          studioStore.recordModerationEvent({
            userId: req.caller!.uid,
            surface: 'video',
            promptSnippet: promptText.slice(0, 140),
            category: safety.category,
            reason: safety.reason || 'Safety violation',
          });
          res.status(400).json({ error: safety.reason });
          return;
        }

        const vidHash = crypto.createHash('sha256').update(file.buffer).digest('hex').slice(0, 16);
        const enqueued = studioStore.enqueueGeneration({
          userId: req.caller!.uid,
          caller: req.caller!,
          projectTitle: typeof projectTitle === 'string' ? projectTitle : undefined,
          mode: 'video-to-video',
          workflowPreset: (workflowPreset || 'ai-edit') as VideoWorkflowPreset,
          prompt: promptText,
          editInstruction: typeof editInstruction === 'string' ? editInstruction : undefined,
          style: (style || 'realistic-cinematic') as CinematicStyleId,
          modelId: String(modelId || 'ltx-video'),
          resolution: (resolution || '720p') as VideoResolution,
          aspectRatio: (aspectRatio || '16:9') as AspectRatio,
          durationSeconds: Number(durationSeconds || 8),
          autoFallback: true,
          sourceImageName: file.originalname.slice(0, 120),
          imageSignature: vidHash,
          cameraMovement: cameraMovement as CameraMovementId | undefined,
          lightingPreset: lightingPreset as LightingPresetId | undefined,
          qualityMode: (qualityMode === 'fast' ? 'fast' : 'high') as VideoQualityMode,
          includeAudio: includeAudio !== 'false' && includeAudio !== false,
          seed: seed !== undefined && seed !== '' && Number.isFinite(Number(seed)) ? Number(seed) : undefined,
          voiceConsentConfirmed: voiceConsentConfirmed === 'true' || voiceConsentConfirmed === true,
          dialogueLanguage: dialogueLanguage as StudioLanguage | undefined,
          dialogueGender: dialogueGender as VoiceGender | undefined,
          dialogueScript: typeof dialogueScript === 'string' ? dialogueScript : undefined,
          includeBgm: includeBgm !== 'false' && includeBgm !== false,
          enableLipSync: enableLipSync !== 'false' && enableLipSync !== false,
        });

        queueEngine.attachVideoPayload(enqueued.generation.id, {
          videoBytes: file.buffer,
          mimeType: file.mimetype,
        });
        void queueEngine.processNext();
        res.status(202).json(enqueued);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to enqueue Video-to-Video.' });
      }
    }
  );

  // Extend existing generated video seamlessly from its final frame
  app.post('/api/generations/extend', authGuard, async (req: AuthenticatedRequest, res) => {
    try {
      studioStore.ensureUserSession(req.caller!);
      const sourceGenerationId = String(req.body?.sourceGenerationId ?? '').trim();
      if (!VALID_ID_REGEX.test(sourceGenerationId)) {
        res.status(400).json({ error: 'Invalid source generation ID.' });
        return;
      }
      const source = studioStore.getGeneration(sourceGenerationId);
      const isAdmin = studioStore.isAdmin(req.caller!.uid, req.caller!.email, req.caller!.emailVerified);
      if (!source || source.status !== 'completed' || (!isAdmin && source.userId !== req.caller!.uid)) {
        res.status(404).json({ error: 'Source completed video not found.' });
        return;
      }
      const filePath = path.resolve(VIDEOS_DIR, `${source.id}.mp4`);
      if (!filePath.startsWith(VIDEOS_DIR + path.sep) || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Source video MP4 file not found on storage.' });
        return;
      }

      const continuationPrompt =
        String(req.body?.prompt ?? '').trim() ||
        `Seamless continuation of: ${source.prompt}`;
      const safety = await verifyPromptSafety(continuationPrompt, { allowEducationalAnatomy: true });
      if (!safety.allowed) {
        res.status(400).json({ error: safety.reason });
        return;
      }

      const enqueued = studioStore.enqueueGeneration({
        userId: req.caller!.uid,
        caller: req.caller!,
        projectTitle: source.projectTitle ? `${source.projectTitle} (Extended)` : undefined,
        mode: 'image-to-video',
        workflowPreset: 'extend-video',
        prompt: continuationPrompt,
        style: (req.body?.style || source.style) as CinematicStyleId,
        modelId: String(req.body?.modelId || (source.modelId === 'ffmpeg-editor' ? 'ltx-video' : source.modelId)),
        resolution: (req.body?.resolution || source.resolution) as VideoResolution,
        aspectRatio: (req.body?.aspectRatio || source.aspectRatio) as AspectRatio,
        durationSeconds: Number(req.body?.durationSeconds || 8),
        autoFallback: true,
        sourceImageName: `Extended from ${source.id}`,
        extendFromGenerationId: source.id,
        cameraMovement: (req.body?.cameraMovement || source.cameraMovement) as CameraMovementId | undefined,
        lightingPreset: (req.body?.lightingPreset || source.lightingPreset) as LightingPresetId | undefined,
        characterId: source.characterId,
        dialogueLanguage: (req.body?.dialogueLanguage || source.dialogueLanguage) as StudioLanguage | undefined,
        dialogueGender: (req.body?.dialogueGender || source.dialogueGender) as VoiceGender | undefined,
        dialogueScript: typeof req.body?.dialogueScript === 'string' ? req.body.dialogueScript : undefined,
        includeAudio: req.body?.includeAudio !== false,
      });

      void queueEngine.processNext();
      res.status(202).json(enqueued);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to extend video.' });
    }
  });

  // Rename generation project
  app.patch('/api/generations/:id', authGuard, (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid generation ID.' });
      return;
    }
    try {
      const caller = req.caller!;
      const isAdmin = studioStore.isAdmin(caller.uid, caller.email, caller.emailVerified);
      const updated = studioStore.renameGeneration(id, caller.uid, isAdmin, String(req.body?.projectTitle ?? ''));
      res.json({ generation: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Rename failed.' });
    }
  });

  app.delete('/api/generations/:id', authGuard, (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid generation ID.' });
      return;
    }
    try {
      const caller = req.caller!;
      const isAdmin = studioStore.isAdmin(caller.uid, caller.email, caller.emailVerified);
      const deleted = studioStore.deleteGeneration(id, caller.uid, isAdmin);
      if (!deleted) {
        res.status(404).json({ error: 'Video generation not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Forbidden' });
    }
  });

  app.get('/api/videos/:id/subtitles.srt', authGuard, (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid generation ID.' });
      return;
    }
    const gen = studioStore.getGeneration(id);
    if (!gen || (gen.userId !== req.caller!.uid && !studioStore.isAdmin(req.caller!.uid, req.caller!.email, req.caller!.emailVerified))) {
      res.status(404).json({ error: 'Subtitles not found.' });
      return;
    }
    if (!gen.subtitleSrt) {
      res.status(404).json({ error: 'No subtitles generated for this video.' });
      return;
    }
    res.setHeader('Content-Type', 'application/x-subrip; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="subtitles-${gen.id}.srt"`);
    res.send(gen.subtitleSrt);
  });

  // Secure Video Stream & Download
  app.get('/api/videos/:id/:action', async (req, res) => {
    const id = String(req.params.id ?? '');
    const action = String(req.params.action ?? '');
    if (!VALID_ID_REGEX.test(id) || (action !== 'stream' && action !== 'download')) {
      res.status(400).json({ error: 'Invalid video request.' });
      return;
    }
    const gen = studioStore.getGeneration(id);
    if (!gen || gen.status !== 'completed') {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    const authorized = await assertAuthorizedAsset(req, gen.id, gen.userId);
    if (!authorized) {
      res.status(403).json({ error: 'Unauthorized video access.' });
      return;
    }

    const filePath = path.resolve(VIDEOS_DIR, `${gen.id}.mp4`);
    if (!filePath.startsWith(VIDEOS_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Video file missing on storage.' });
      return;
    }

    if (action === 'download') {
      studioStore.recordVideoDownload(gen.id);
      res.download(filePath, `free-ai-video-studio-${gen.id}.mp4`);
      return;
    }
    res.setHeader('Content-Type', 'video/mp4');
    res.sendFile(filePath);
  });

  // AI Image Studio routes (Text-to-Image & Image-to-Image)
  app.post(
    '/api/images/generate',
    authGuard,
    imageUpload.single('image'),
    async (req: AuthenticatedRequest, res) => {
      try {
        studioStore.ensureUserSession(req.caller!);
        const body = req.body ?? {};
        const mode = (body.mode === 'image-to-image' ? 'image-to-image' : 'text-to-image') as
          | 'text-to-image'
          | 'image-to-image';
        const prompt = String(body.prompt ?? '').trim();
        const style = (body.style || 'realistic-character') as ImageStyleId;
        const aspectRatio = (body.aspectRatio || '16:9') as AspectRatio;

        if (prompt.length < 5) {
          res.status(400).json({ error: 'Please describe your image with at least 5 characters.' });
          return;
        }

        const allowEdu = style === 'anatomy-medical' || style === 'reproductive-anatomy';
        const safety = await verifyPromptSafety(prompt, { allowEducationalAnatomy: allowEdu });
        if (!safety.allowed) {
          studioStore.recordModerationEvent({
            userId: req.caller!.uid,
            surface: 'image',
            promptSnippet: prompt.slice(0, 140),
            category: safety.category,
            reason: safety.reason || 'Safety violation',
          });
          res.status(400).json({ error: safety.reason });
          return;
        }

        if (mode === 'image-to-image') {
          if (!req.file) {
            res.status(400).json({ error: 'Please upload a source image for Image-to-Image transformation.' });
            return;
          }
          if (!verifyImageMagicBytes(req.file.buffer, req.file.mimetype)) {
            res.status(400).json({ error: 'Uploaded file is not a valid JPG, PNG, or WebP image.' });
            return;
          }
        }

        const { record } = await generateFreeAiImage({
          userId: req.caller!.uid,
          mode,
          prompt,
          style,
          aspectRatio,
          sourceImageBytes: req.file?.buffer,
          sourceImageMimeType: req.file?.mimetype,
          sourceFileName: req.file?.originalname,
          characterId: typeof body.characterId === 'string' ? body.characterId : undefined,
        });
        studioStore.saveGeneratedImage(record);
        const signed = attachSignedImageUrls([record])[0];
        res.status(201).json({ image: signed });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Image generation failed.' });
      }
    }
  );

  app.get('/api/images/:id/:action', async (req, res) => {
    const id = String(req.params.id ?? '');
    const action = String(req.params.action ?? '');
    if (!VALID_ID_REGEX.test(id) || (action !== 'stream' && action !== 'download')) {
      res.status(400).json({ error: 'Invalid image request.' });
      return;
    }
    const img = studioStore.getImage(id);
    if (!img) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    const authorized = await assertAuthorizedAsset(req, img.id, img.userId);
    if (!authorized) {
      res.status(403).json({ error: 'Unauthorized image access.' });
      return;
    }
    const located = findImageFilePath(img.id);
    if (!located) {
      res.status(404).json({ error: 'Image file missing on disk.' });
      return;
    }
    if (action === 'download') {
      studioStore.recordImageDownload(img.id);
      res.download(located.path, `free-ai-image-${img.id}.${located.ext}`);
      return;
    }
    res.setHeader('Content-Type', located.mime);
    res.sendFile(located.path);
  });

  app.delete('/api/images/:id', authGuard, (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid image ID.' });
      return;
    }
    try {
      const caller = req.caller!;
      const isAdmin = studioStore.isAdmin(caller.uid, caller.email, caller.emailVerified);
      if (!studioStore.deleteImage(id, caller.uid, isAdmin)) {
        res.status(404).json({ error: 'Image not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Forbidden' });
    }
  });

  // Audio Studio routes (Hindi, Bengali, English TTS + BGM/SFX)
  app.post('/api/audio/tts', authGuard, async (req: AuthenticatedRequest, res) => {
    try {
      studioStore.ensureUserSession(req.caller!);
      const text = String(req.body?.text ?? '').trim();
      const title = String(req.body?.title || text.slice(0, 48) || 'AI Voiceover');
      const language = (req.body?.language || 'en-US') as StudioLanguage;
      const gender = (req.body?.gender || 'female') as VoiceGender;
      const voiceName = typeof req.body?.voiceName === 'string' ? req.body.voiceName : undefined;
      const stylePrompt = typeof req.body?.stylePrompt === 'string' ? req.body.stylePrompt : undefined;
      const speed = typeof req.body?.speed === 'number' ? req.body.speed : 1;

      if (text.length < 2) {
        res.status(400).json({ error: 'Please enter speech text (at least 2 characters).' });
        return;
      }

      const safety = await verifyPromptSafety(text, { allowEducationalAnatomy: true });
      if (!safety.allowed) {
        studioStore.recordModerationEvent({
          userId: req.caller!.uid,
          surface: 'audio',
          promptSnippet: text.slice(0, 140),
          category: safety.category,
          reason: safety.reason || 'Safety violation',
        });
        res.status(400).json({ error: safety.reason });
        return;
      }

      const synth = await synthesizeSpeechWav({ text, language, gender, voiceName, stylePrompt, speed });
      const record = saveAudioAssetToDisk(req.caller!.uid, {
        kind: 'tts',
        title,
        text,
        language,
        gender,
        voiceName: synth.voiceUsed,
        stylePrompt,
        durationSeconds: synth.durationSeconds,
        wavBuffer: synth.wavBuffer,
      });
      studioStore.saveAudioTrack(record);
      res.status(201).json({ track: attachSignedAudioUrls([record])[0] });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'TTS generation failed.' });
    }
  });

  app.post('/api/audio/sfx', authGuard, async (req: AuthenticatedRequest, res) => {
    try {
      studioStore.ensureUserSession(req.caller!);
      const mood = String(req.body?.mood || 'cinema-drama');
      const title = String(req.body?.title || `Soundscape (${mood})`);
      const durationSeconds = Math.max(2, Math.min(60, Number(req.body?.durationSeconds || 10)));
      const wavBuffer = await synthesizeProceduralAudioBedWav(mood, durationSeconds);
      const record = saveAudioAssetToDisk(req.caller!.uid, {
        kind: 'bgm-sfx',
        title,
        language: 'en-US',
        gender: 'female',
        voiceName: mood,
        durationSeconds,
        wavBuffer,
        includeSubtitles: false,
      });
      studioStore.saveAudioTrack(record);
      res.status(201).json({ track: attachSignedAudioUrls([record])[0] });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'BGM/SFX synthesis failed.' });
    }
  });

  app.get('/api/audio/:id/:action', async (req, res) => {
    const id = String(req.params.id ?? '');
    const action = String(req.params.action ?? '');
    if (!VALID_ID_REGEX.test(id) || (action !== 'stream' && action !== 'download')) {
      res.status(400).json({ error: 'Invalid audio request.' });
      return;
    }
    const track = studioStore.getAudioTrack(id);
    if (!track) {
      res.status(404).json({ error: 'Audio track not found.' });
      return;
    }
    const authorized = await assertAuthorizedAsset(req, track.id, track.userId);
    if (!authorized) {
      res.status(403).json({ error: 'Unauthorized audio access.' });
      return;
    }
    const filePath = path.resolve(AUDIO_DIR, `${track.id}.wav`);
    if (!filePath.startsWith(AUDIO_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Audio file missing on disk.' });
      return;
    }
    if (action === 'download') {
      res.download(filePath, `free-ai-audio-${track.id}.wav`);
      return;
    }
    res.setHeader('Content-Type', 'audio/wav');
    res.sendFile(filePath);
  });

  app.delete('/api/audio/:id', authGuard, (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid audio ID.' });
      return;
    }
    try {
      const caller = req.caller!;
      const isAdmin = studioStore.isAdmin(caller.uid, caller.email, caller.emailVerified);
      if (!studioStore.deleteAudioTrack(id, caller.uid, isAdmin)) {
        res.status(404).json({ error: 'Audio track not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Forbidden' });
    }
  });

  // AI Character Studio routes
  app.post('/api/characters', authGuard, async (req: AuthenticatedRequest, res) => {
    try {
      studioStore.ensureUserSession(req.caller!);
      const {
        name,
        gender,
        ageGroup,
        facialFeatures,
        hairStyle,
        outfit,
        background,
        voiceGender,
        preferredLanguage,
        style,
        generatePortrait,
      } = req.body ?? {};

      const charName = String(name ?? '').trim();
      if (charName.length < 2) {
        res.status(400).json({ error: 'Character name must be at least 2 characters.' });
        return;
      }

      const fullDesc = `${charName}, ${String(ageGroup ?? 'young adult')} ${String(gender ?? 'female')}, ${String(facialFeatures ?? '')}, ${String(hairStyle ?? '')}, wearing ${String(outfit ?? '')}, setting: ${String(background ?? '')}`;
      const safety = await verifyPromptSafety(fullDesc, { allowEducationalAnatomy: false });
      if (!safety.allowed) {
        studioStore.recordModerationEvent({
          userId: req.caller!.uid,
          surface: 'character',
          promptSnippet: fullDesc.slice(0, 140),
          category: safety.category,
          reason: safety.reason || 'Safety violation',
        });
        res.status(400).json({ error: safety.reason });
        return;
      }

      const id = `char_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const now = new Date().toISOString();
      const charRecord: AiCharacterRecord = {
        id,
        userId: req.caller!.uid,
        name: charName.slice(0, 60),
        gender: gender === 'male' || gender === 'non-binary' ? gender : 'female',
        ageGroup: String(ageGroup || '25-year-old fictional adult').slice(0, 40),
        facialFeatures: String(facialFeatures || 'expressive natural eyes, clear features').slice(0, 200),
        hairStyle: String(hairStyle || 'natural textured hair').slice(0, 120),
        outfit: String(outfit || 'modern casual jacket and linen shirt').slice(0, 160),
        background: String(background || 'soft daylight film set').slice(0, 160),
        voiceGender: voiceGender === 'male' ? 'male' : 'female',
        preferredLanguage: (preferredLanguage || 'en-US') as StudioLanguage,
        style: (style || 'realistic-character') as ImageStyleId,
        createdAt: now,
        updatedAt: now,
      };

      if (generatePortrait !== false) {
        const { record: imgRec } = await generateFreeAiImage({
          userId: req.caller!.uid,
          mode: 'text-to-image',
          prompt: `Fictional adult character reference portrait of ${charRecord.name}, ${charRecord.ageGroup} ${charRecord.gender}, ${charRecord.facialFeatures}, ${charRecord.hairStyle}, wearing ${charRecord.outfit}, background ${charRecord.background}, looking directly at camera`,
          style: charRecord.style,
          aspectRatio: '1:1',
          characterId: id,
        });
        studioStore.saveGeneratedImage(imgRec);
        charRecord.portraitImageId = imgRec.id;
        charRecord.portraitUrl = imgRec.imageUrl;
      }

      studioStore.saveCharacter(charRecord);
      res.status(201).json({ character: attachSignedCharacterUrls([charRecord])[0] });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed creating character.' });
    }
  });

  app.post('/api/characters/:id/render-scene', authGuard, async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid character ID.' });
      return;
    }
    const char = studioStore.getCharacter(id);
    if (!char || (char.userId !== req.caller!.uid && !studioStore.isAdmin(req.caller!.uid, req.caller!.email, req.caller!.emailVerified))) {
      res.status(404).json({ error: 'Character not found.' });
      return;
    }
    try {
      const scenePrompt = String(req.body?.scenePrompt ?? '').trim() || `standing calmly in ${char.background}`;
      const safety = await verifyPromptSafety(scenePrompt, { allowEducationalAnatomy: false });
      if (!safety.allowed) {
        res.status(400).json({ error: safety.reason });
        return;
      }

      const portraitFile = char.portraitImageId ? findImageFilePath(char.portraitImageId) : null;
      const mode = portraitFile ? 'image-to-image' : 'text-to-image';
      const prompt = `Keep exact same character identity ${char.name} (${char.ageGroup} ${char.gender}, ${char.facialFeatures}, ${char.hairStyle}, wearing ${char.outfit}) — new scene: ${scenePrompt}`;

      const { record } = await generateFreeAiImage({
        userId: req.caller!.uid,
        mode,
        prompt,
        style: char.style,
        aspectRatio: (req.body?.aspectRatio || '16:9') as AspectRatio,
        sourceImageBytes: portraitFile ? fs.readFileSync(portraitFile.path) : undefined,
        sourceImageMimeType: portraitFile?.mime,
        characterId: char.id,
      });
      studioStore.saveGeneratedImage(record);
      res.status(201).json({ image: attachSignedImageUrls([record])[0] });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Character scene render failed.' });
    }
  });

  app.post('/api/characters/:id/talking-avatar', authGuard, async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid character ID.' });
      return;
    }
    const char = studioStore.getCharacter(id);
    if (!char || (char.userId !== req.caller!.uid && !studioStore.isAdmin(req.caller!.uid, req.caller!.email, req.caller!.emailVerified))) {
      res.status(404).json({ error: 'Character not found.' });
      return;
    }
    try {
      const dialogueText = String(req.body?.dialogue ?? '').trim();
      const language = (req.body?.language || char.preferredLanguage || 'en-US') as StudioLanguage;
      if (dialogueText.length < 2) {
        res.status(400).json({ error: 'Enter dialogue speech text for your talking avatar.' });
        return;
      }
      const safety = await verifyPromptSafety(dialogueText, { allowEducationalAnatomy: true });
      if (!safety.allowed) {
        res.status(400).json({ error: safety.reason });
        return;
      }
      const portraitFile = char.portraitImageId ? findImageFilePath(char.portraitImageId) : null;
      if (!portraitFile) {
        res.status(400).json({ error: 'This character needs a generated portrait image first before creating a talking avatar.' });
        return;
      }

      const speech = await synthesizeSpeechWav({
        text: dialogueText,
        language,
        gender: char.voiceGender,
      });
      const avatarOut = await generateTalkingAvatarVideo({
        portraitImage: fs.readFileSync(portraitFile.path),
        portraitMimeType: portraitFile.mime,
        speechWav: speech.wavBuffer,
      });

      const genId = createExportVideoId();
      const rec = studioStore.saveEditedVideoGeneration({
        id: genId,
        userId: req.caller!.uid,
        title: `Talking Avatar (${char.name}): ${dialogueText.slice(0, 60)}`,
        resolution: '480p',
        durationSeconds: speech.durationSeconds,
        mp4Buffer: avatarOut.videoBuffer,
      });
      const signed = attachSignedVideoUrls([rec])[0];
      res.status(201).json({ video: signed, providerUsed: avatarOut.providerUsed });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Talking avatar generation failed.' });
    }
  });

  app.delete('/api/characters/:id', authGuard, (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid character ID.' });
      return;
    }
    try {
      const caller = req.caller!;
      const isAdmin = studioStore.isAdmin(caller.uid, caller.email, caller.emailVerified);
      if (!studioStore.deleteCharacter(id, caller.uid, isAdmin)) {
        res.status(404).json({ error: 'Character not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Forbidden' });
    }
  });

  // Video Editor FFmpeg Timeline Export
  app.post(
    '/api/editor/export',
    authGuard,
    videoUpload.array('uploadClips', 4),
    async (req: AuthenticatedRequest, res) => {
      try {
        studioStore.ensureUserSession(req.caller!);
        const rawProj = typeof req.body?.project === 'string' ? JSON.parse(req.body.project) : req.body;
        const proj = rawProj as VideoEditorExportRequest;
        if (!proj || !Array.isArray(proj.clips) || proj.clips.length === 0) {
          res.status(400).json({ error: 'Provide at least one clip in the timeline project.' });
          return;
        }

        const isAdmin = studioStore.isAdmin(req.caller!.uid, req.caller!.email, req.caller!.emailVerified);
        const uploadedFiles = (req.files as Express.Multer.File[]) ?? [];
        let uploadCursor = 0;

        const clipBuffers: { buffer: Buffer; trimStartSec?: number; trimEndSec?: number; speed?: number }[] = [];
        for (const clip of proj.clips) {
          if (clip.sourceType === 'upload') {
            const file = uploadedFiles[uploadCursor++];
            if (!file || !verifyVideoMagicBytes(file.buffer)) {
              res.status(400).json({ error: 'One of the uploaded timeline video files is invalid.' });
              return;
            }
            clipBuffers.push({
              buffer: file.buffer,
              trimStartSec: clip.trimStartSec,
              trimEndSec: clip.trimEndSec,
              speed: clip.speed,
            });
          } else if (clip.sourceType === 'generation' && clip.generationId) {
            const gen = studioStore.getGeneration(clip.generationId);
            if (!gen || gen.status !== 'completed' || (!isAdmin && gen.userId !== req.caller!.uid)) {
              res.status(403).json({ error: 'Referenced clip was not found or belongs to another user.' });
              return;
            }
            const fp = path.resolve(VIDEOS_DIR, `${gen.id}.mp4`);
            if (!fp.startsWith(VIDEOS_DIR + path.sep) || !fs.existsSync(fp)) {
              res.status(404).json({ error: 'Clip video file missing from disk.' });
              return;
            }
            clipBuffers.push({
              buffer: fs.readFileSync(fp),
              trimStartSec: clip.trimStartSec,
              trimEndSec: clip.trimEndSec,
              speed: clip.speed,
            });
          }
        }

        const loadOwnedAudio = (audioId?: string): Buffer | undefined => {
          if (!audioId || !VALID_ID_REGEX.test(audioId)) return undefined;
          const rec = studioStore.getAudioTrack(audioId);
          if (!rec || (!isAdmin && rec.userId !== req.caller!.uid)) return undefined;
          const fp = path.resolve(AUDIO_DIR, `${rec.id}.wav`);
          if (!fp.startsWith(AUDIO_DIR + path.sep) || !fs.existsSync(fp)) return undefined;
          return fs.readFileSync(fp);
        };

        const { mp4Buffer, durationSeconds } = await exportEditedVideoMp4({
          request: proj,
          clipBuffers,
          voiceWav: loadOwnedAudio(proj.voiceAudioId),
          bgmWav: loadOwnedAudio(proj.bgmAudioId),
        });

        const exportId = createExportVideoId();
        const saved = studioStore.saveEditedVideoGeneration({
          id: exportId,
          userId: req.caller!.uid,
          title: (proj.title || 'Timeline Export').slice(0, 80),
          resolution: proj.resolution ?? '720p',
          durationSeconds,
          mp4Buffer,
        });

        res.status(201).json({ video: attachSignedVideoUrls([saved])[0] });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Video editor export failed.' });
      }
    }
  );

  // Protected Admin Endpoints
  app.get('/api/admin/overview', adminGuard, (_req, res) => {
    res.json(studioStore.getAdminOverview());
  });

  app.get('/api/admin/storage', adminGuard, (_req, res) => {
    res.json({ storage: studioStore.getStorageStats() });
  });

  app.post('/api/admin/storage/prune', adminGuard, (_req, res) => {
    const result = studioStore.pruneOrphanedMedia();
    res.json({ ...result, storage: studioStore.getStorageStats() });
  });

  app.patch('/api/admin/settings', adminGuard, (req, res) => {
    try {
      const updated = studioStore.updateSystemSettings(req.body ?? {});
      res.json({ settings: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update settings.' });
    }
  });

  app.patch('/api/admin/models/:id', adminGuard, (req, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid model ID.' });
      return;
    }
    try {
      const model = studioStore.updateModelConfig(id, req.body ?? {});
      res.json({ model });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Model update failed.' });
    }
  });

  app.patch('/api/admin/providers/:id', adminGuard, (req, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid provider ID.' });
      return;
    }
    try {
      const provider = studioStore.updateProviderConfig(id, req.body ?? {});
      res.json({ provider });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Provider update failed.' });
    }
  });

  app.post('/api/admin/providers/:id/probe', adminGuard, async (req, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid provider ID.' });
      return;
    }
    providerRegistry.clearCooldown(id);
    await providerRegistry.refreshLiveProbes();
    const probe = providerRegistry.probeProvider(id);
    studioStore.refreshProviderHealth();
    res.json({ probe });
  });

  app.post('/api/admin/users/:uid/credits', adminGuard, (req, res) => {
    const uid = String(req.params.uid ?? '');
    if (!VALID_ID_REGEX.test(uid)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const delta = Number(req.body?.delta);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
    if (!Number.isFinite(delta) || delta === 0) {
      res.status(400).json({ error: 'Provide a non-zero numeric credit adjustment.' });
      return;
    }
    try {
      const credits = studioStore.adjustUserCredits(uid, delta, reason);
      res.json({ credits });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Failed to adjust credits.' });
    }
  });

  app.patch('/api/admin/users/:uid/status', adminGuard, (req, res) => {
    const uid = String(req.params.uid ?? '');
    const status = req.body?.status;
    if (!VALID_ID_REGEX.test(uid) || !['active', 'suspended', 'banned'].includes(status)) {
      res.status(400).json({ error: 'Invalid user ID or account status.' });
      return;
    }
    try {
      const user = studioStore.updateUserAccountStatus(uid, status);
      res.json({ user });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Failed to update status.' });
    }
  });

  app.post('/api/admin/admins', adminGuard, (req, res) => {
    const { uid, email, displayName } = req.body ?? {};
    if (typeof uid !== 'string' || typeof email !== 'string' || !VALID_ID_REGEX.test(uid) || !email.includes('@')) {
      res.status(400).json({ error: 'Provide a valid Firebase UID and email address.' });
      return;
    }
    const entry = studioStore.addAdminEntry({ uid, email, displayName });
    res.status(201).json({ admin: entry });
  });

  app.delete('/api/admin/admins/:uid', adminGuard, (req, res) => {
    const uid = String(req.params.uid ?? '');
    if (!VALID_ID_REGEX.test(uid)) {
      res.status(400).json({ error: 'Invalid UID.' });
      return;
    }
    studioStore.removeAdminEntry(uid);
    res.json({ ok: true });
  });

  app.post('/api/admin/queue/:id/retry', adminGuard, (req, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid queue ID.' });
      return;
    }
    try {
      const item = studioStore.requeueItem(id);
      void queueEngine.processNext();
      res.json({ item });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Retry failed.' });
    }
  });

  app.post('/api/admin/queue/:id/cancel', adminGuard, (req, res) => {
    const id = String(req.params.id ?? '');
    if (!VALID_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid queue ID.' });
      return;
    }
    try {
      studioStore.cancelQueueItem(id);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Cancel failed.' });
    }
  });

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(400).json({ error: err.message || 'Bad Request' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FREE AI VIDEO STUDIO server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
