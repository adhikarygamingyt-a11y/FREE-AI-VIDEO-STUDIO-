import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { requireAdmin, requireAuth, type AuthenticatedRequest } from './server/auth';
import { studioStore, VIDEOS_DIR } from './server/store';
import { VideoQueueEngine } from './server/queueEngine';
import { providerRegistry } from './server/providers/registry';
import type {
  AspectRatio,
  CinematicStyleId,
  VideoGenerationRecord,
  VideoResolution,
} from './src/types/studio';

const PORT = Number(process.env.PORT) || 3000;
const STREAM_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function createSignedStreamToken(generationId: string, userId: string, expiresAtMs: number): string {
  const payload = `${generationId}:${userId}:${expiresAtMs}`;
  const sig = crypto.createHmac('sha256', STREAM_SECRET).update(payload).digest('hex');
  return `${expiresAtMs}.${sig}`;
}

function verifySignedStreamToken(generationId: string, userId: string, token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const expiresAtMs = Number(parts[0]);
  if (!Number.isFinite(expiresAtMs) || Date.now() > expiresAtMs) return false;
  const expected = createSignedStreamToken(generationId, userId, expiresAtMs);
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

const upload = multer({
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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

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
    });
  });

  app.post('/api/notifications/read', authGuard, (req: AuthenticatedRequest, res) => {
    studioStore.ensureUserSession(req.caller!);
    studioStore.markNotificationsRead(req.caller!.uid);
    res.json({ ok: true });
  });

  // Generation submission: Text-to-Video
  app.post('/api/generations/text-to-video', authGuard, (req: AuthenticatedRequest, res) => {
    try {
      studioStore.ensureUserSession(req.caller!);
      const { prompt, style, modelId, resolution, aspectRatio, durationSeconds, autoFallback } = req.body ?? {};
      const enqueued = studioStore.enqueueGeneration({
        userId: req.caller!.uid,
        caller: req.caller!,
        mode: 'text-to-video',
        prompt: String(prompt ?? ''),
        style: (style || 'realistic-cinematic') as CinematicStyleId,
        modelId: String(modelId ?? ''),
        resolution: (resolution || '720p') as VideoResolution,
        aspectRatio: (aspectRatio || '16:9') as AspectRatio,
        durationSeconds: Number(durationSeconds || 5),
        autoFallback: autoFallback !== false,
      });
      void queueEngine.processNext();
      res.status(202).json(enqueued);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to enqueue generation.' });
    }
  });

  // Generation submission: Image-to-Video
  app.post(
    '/api/generations/image-to-video',
    authGuard,
    upload.single('image'),
    (req: AuthenticatedRequest, res) => {
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'Please upload a JPG, JPEG, PNG, or WebP source image.' });
          return;
        }
        if (!verifyImageMagicBytes(file.buffer, file.mimetype)) {
          res.status(400).json({ error: 'Uploaded file signature does not match a valid JPG, PNG, or WebP image.' });
          return;
        }

        studioStore.ensureUserSession(req.caller!);
        const { prompt, style, modelId, resolution, aspectRatio, durationSeconds, autoFallback } = req.body ?? {};
        const imageHash = crypto.createHash('sha256').update(file.buffer).digest('hex').slice(0, 16);

        const enqueued = studioStore.enqueueGeneration({
          userId: req.caller!.uid,
          caller: req.caller!,
          mode: 'image-to-video',
          prompt: String(prompt ?? ''),
          style: (style || 'realistic-cinematic') as CinematicStyleId,
          modelId: String(modelId ?? ''),
          resolution: (resolution || '720p') as VideoResolution,
          aspectRatio: (aspectRatio || '16:9') as AspectRatio,
          durationSeconds: Number(durationSeconds || 5),
          autoFallback: autoFallback !== 'false' && autoFallback !== false,
          sourceImageName: file.originalname.slice(0, 120),
          imageSignature: imageHash,
        });

        queueEngine.attachImagePayload(enqueued.generation.id, {
          imageBytes: file.buffer,
          imageMimeType: file.mimetype === 'image/jpg' ? 'image/jpeg' : file.mimetype,
        });
        void queueEngine.processNext();

        res.status(202).json(enqueued);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to enqueue Image-to-Video.' });
      }
    }
  );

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

  // Secure Video Stream & Download (requires signed token or owner Bearer token)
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

    const st = typeof req.query.st === 'string' ? req.query.st : '';
    let authorized = st ? verifySignedStreamToken(gen.id, gen.userId, st) : false;

    if (!authorized && req.headers.authorization?.startsWith('Bearer ')) {
      try {
        const { verifyBearerToken } = await import('./server/auth');
        const caller = await verifyBearerToken(req.headers.authorization);
        authorized =
          caller.uid === gen.userId ||
          studioStore.isAdmin(caller.uid, caller.email, caller.emailVerified);
      } catch {
        authorized = false;
      }
    }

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

  // Protected Admin Endpoints
  app.get('/api/admin/overview', adminGuard, (_req, res) => {
    res.json(studioStore.getAdminOverview());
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

  // Error handler for Multer / JSON parsing
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(400).json({ error: err.message || 'Bad Request' });
  });

  // Mount Vite middleware in development, or serve static dist in production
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
