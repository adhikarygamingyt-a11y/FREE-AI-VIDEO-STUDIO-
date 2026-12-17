import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Captions,
  CheckCircle2,
  Download,
  Film,
  ImagePlus,
  Loader2,
  RefreshCw,
  Scissors,
  Sparkles,
  Upload,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type {
  AppRoute,
  AspectRatio,
  CameraMovementId,
  CinematicStyleId,
  GenerationMode,
  LightingPresetId,
  StudioLanguage,
  StudioNavigationOptions,
  VideoGenerationRecord,
  VideoQualityMode,
  VideoResolution,
  VideoWorkflowPreset,
  VoiceGender,
} from '../types/studio';
import {
  ASPECT_RATIO_OPTIONS,
  calculateGenerationCreditCost,
  CAMERA_MOVEMENT_OPTIONS,
  combineMinutesAndSeconds,
  DURATION_PRESETS_SECONDS,
  formatDurationLabel,
  formatGenerationStageLabel,
  formatMmSsDuration,
  formatModelStatusLabel,
  formatRetryAfterLabel,
  getAvailableAspectRatiosForModel,
  getAvailableResolutionsForModel,
  getSupportedDurationsForModel,
  isModelSelectableForGeneration,
  isModelSupportingMode,
  LIGHTING_PRESET_OPTIONS,
  LONG_DURATION_PRESETS_SECONDS,
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_MINUTES,
  MAX_VIDEO_TAIL_SECONDS,
  OWNER_STATUS_BADGE,
  SHORT_DURATION_PRESETS_SECONDS,
  splitMinutesAndSeconds,
  VIDEO_EDITING_PRESETS,
  VIDEO_STYLES,
  VIDEO_WORKFLOW_PRESETS,
} from '../utils/studioLogic';

interface StudioPageProps {
  initialMode: GenerationMode;
  initialStyle?: CinematicStyleId;
  initialPrompt?: string;
  initialImageUrl?: string;
  initialImageName?: string;
  initialCharacterId?: string;
  initialExtendGenId?: string;
  initialWorkflowPreset?: VideoWorkflowPreset;
  onNavigate: (route: AppRoute, options?: StudioNavigationOptions) => void;
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_UPLOAD_BYTES = 60 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

export function StudioPage({
  initialMode,
  initialStyle,
  initialPrompt,
  initialImageUrl,
  initialImageName,
  initialCharacterId,
  initialExtendGenId,
  initialWorkflowPreset,
  onNavigate,
}: StudioPageProps) {
  const {
    firebaseUser,
    isAdmin,
    isOwner,
    credits,
    catalog,
    generations,
    characters,
    queue,
    getIdToken,
    openAuthModal,
    refreshDashboard,
    showToast,
  } = useAuth();
  const hasUnlimitedAccess = isOwner || isAdmin;

  const [mode, setMode] = useState<GenerationMode>(initialMode);
  const [workflowPreset, setWorkflowPreset] = useState<VideoWorkflowPreset>(
    initialWorkflowPreset ??
      (initialMode === 'image-to-video'
        ? 'character-reference'
        : initialMode === 'video-to-video'
        ? 'ai-edit'
        : 'standard')
  );
  const [projectTitle, setProjectTitle] = useState('');
  const [prompt, setPrompt] = useState(initialPrompt ?? '');
  const [style, setStyle] = useState<CinematicStyleId>(initialStyle ?? 'realistic-cinematic');
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [resolution, setResolution] = useState<VideoResolution>('720p');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [durationSeconds, setDurationSeconds] = useState<number>(5);
  const [autoFallback, setAutoFallback] = useState<boolean>(true);
  const [qualityMode, setQualityMode] = useState<VideoQualityMode>('high');
  const [variationCount, setVariationCount] = useState<1 | 2>(1);
  const [seedInput, setSeedInput] = useState<string>('');

  const [cameraMovement, setCameraMovement] = useState<CameraMovementId>('auto');
  const [lightingPreset, setLightingPreset] = useState<LightingPresetId>('auto');
  const [characterId, setCharacterId] = useState<string>(initialCharacterId ?? '');

  const [includeAudio, setIncludeAudio] = useState<boolean>(true);
  const [dialogueLanguage, setDialogueLanguage] = useState<StudioLanguage>('hi-IN');
  const [dialogueGender, setDialogueGender] = useState<VoiceGender>('female');
  const [dialogueScript, setDialogueScript] = useState<string>('');
  const [includeBgm, setIncludeBgm] = useState<boolean>(true);
  const [enableLipSync, setEnableLipSync] = useState<boolean>(true);
  const [voiceConsentConfirmed, setVoiceConsentConfirmed] = useState<boolean>(false);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [lastFrameFile, setLastFrameFile] = useState<File | null>(null);
  const [lastFramePreviewUrl, setLastFramePreviewUrl] = useState<string | null>(null);
  const [referenceFiles, setReferenceFiles] = useState<{ file: File; previewUrl: string }[]>([]);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [extendSourceId, setExtendSourceId] = useState<string>(initialExtendGenId ?? '');
  const [editInstruction, setEditInstruction] = useState<string>('');

  const [assistingPrompt, setAssistingPrompt] = useState(false);
  const [assistantNote, setAssistantNote] = useState<string | null>(null);
  const [preStartEta, setPreStartEta] = useState<{
    estimatedGenerationSeconds: number;
    breakdown: string;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeGenerationId, setActiveGenerationId] = useState<string | null>(null);
  const [videoLoadError, setVideoLoadError] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialWorkflowPreset) {
      setWorkflowPreset(initialWorkflowPreset);
    }
  }, [initialWorkflowPreset]);

  useEffect(() => {
    if (initialExtendGenId) {
      setExtendSourceId(initialExtendGenId);
      setWorkflowPreset('extend-video');
      setMode('video-to-video');
    }
  }, [initialExtendGenId]);

  useEffect(() => {
    if (initialStyle) setStyle(initialStyle);
  }, [initialStyle]);

  useEffect(() => {
    if (initialPrompt) setPrompt(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    if (initialCharacterId) setCharacterId(initialCharacterId);
  }, [initialCharacterId]);

  useEffect(() => {
    if (!initialImageUrl) return;
    let cancelled = false;
    fetch(initialImageUrl)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob || cancelled) return;
        const mime = blob.type && ALLOWED_MIME_TYPES.includes(blob.type) ? blob.type : 'image/png';
        const file = new File([blob], initialImageName || 'studio-reference.png', { type: mime });
        setImageFile(file);
        setImagePreviewUrl(URL.createObjectURL(file));
      })
      .catch(() => {
        // user can upload manually if fetch fails
      });
    return () => {
      cancelled = true;
    };
  }, [initialImageUrl, initialImageName]);

  useEffect(() => {
    setVideoLoadError(false);
  }, [activeGenerationId]);

  const compatibleModels = useMemo(
    () => catalog.models.filter((m) => isModelSupportingMode(m, mode)),
    [catalog.models, mode]
  );

  // Pick best default FREE model when mode or catalog changes (never default to billing-required models)
  useEffect(() => {
    if (compatibleModels.length === 0) return;
    const current = compatibleModels.find((m) => m.id === selectedModelId);
    if (!current || current.requiresBilling) {
      const firstAvailable = compatibleModels.find(
        (m) => !m.requiresBilling && isModelSelectableForGeneration(m.status)
      );
      const firstFree = compatibleModels.find((m) => !m.requiresBilling && m.isFree);
      setSelectedModelId((firstAvailable ?? firstFree ?? compatibleModels[0]).id);
    }
  }, [compatibleModels, selectedModelId]);

  const selectedModel = useMemo(
    () => compatibleModels.find((m) => m.id === selectedModelId) ?? compatibleModels[0],
    [compatibleModels, selectedModelId]
  );

  const selectedProvider = useMemo(
    () => catalog.providers.find((p) => p.id === selectedModel?.providerId),
    [catalog.providers, selectedModel]
  );

  const completedGenerations = useMemo(
    () => generations.filter((g) => g.status === 'completed' && Boolean(g.videoUrl)),
    [generations]
  );

  const supportedResolutions = useMemo(
    () => getAvailableResolutionsForModel(selectedModel),
    [selectedModel]
  );
  const supportedAspectRatios = useMemo(
    () => getAvailableAspectRatiosForModel(selectedModel),
    [selectedModel]
  );
  const supportedDurations = useMemo(
    () => getSupportedDurationsForModel(selectedModel),
    [selectedModel]
  );

  const adminDurationCeiling = hasUnlimitedAccess
    ? MAX_VIDEO_DURATION_SECONDS
    : catalog.settings.maxLongVideoDurationSeconds ??
      catalog.settings.maxVideoDurationSeconds ??
      MAX_VIDEO_DURATION_SECONDS;

  const effectiveDurationCeiling = Math.min(
    MAX_VIDEO_DURATION_SECONDS,
    selectedModel?.maxDurationSeconds ?? MAX_VIDEO_DURATION_SECONDS,
    adminDurationCeiling
  );

  const enabledPresetSet = useMemo(() => {
    const list = catalog.settings.enabledDurationPresets;
    return new Set(list && list.length > 0 ? list : [...DURATION_PRESETS_SECONDS]);
  }, [catalog.settings.enabledDurationPresets]);

  const presetDurations = useMemo(() => {
    const base =
      supportedDurations.length > 0
        ? supportedDurations
        : DURATION_PRESETS_SECONDS.filter((s) => s <= effectiveDurationCeiling);
    return Array.from(new Set(base))
      .filter((s) => s <= effectiveDurationCeiling && (hasUnlimitedAccess || enabledPresetSet.has(s)))
      .sort((a, b) => a - b);
  }, [effectiveDurationCeiling, enabledPresetSet, hasUnlimitedAccess, supportedDurations]);

  useEffect(() => {
    if (supportedResolutions.length > 0 && !supportedResolutions.includes(resolution)) {
      setResolution(supportedResolutions[0]);
    }
    if (supportedAspectRatios.length > 0 && !supportedAspectRatios.includes(aspectRatio)) {
      setAspectRatio(supportedAspectRatios[0]);
    }
    if (selectedModel) {
      if (durationSeconds < 1 || durationSeconds > effectiveDurationCeiling) {
        setDurationSeconds(Math.min(5, effectiveDurationCeiling));
      }
    }
  }, [
    supportedResolutions,
    supportedAspectRatios,
    selectedModel,
    resolution,
    aspectRatio,
    durationSeconds,
    effectiveDurationCeiling,
  ]);

  const { minutes: durationMinutes, seconds: durationTailSeconds } = useMemo(
    () => splitMinutesAndSeconds(durationSeconds),
    [durationSeconds]
  );

  const alternativeOperationalModels = useMemo(
    () =>
      compatibleModels.filter(
        (m) =>
          m.id !== selectedModel?.id &&
          m.isFree &&
          !m.requiresBilling &&
          isModelSelectableForGeneration(m.status)
      ),
    [compatibleModels, selectedModel]
  );

  const estimatedCost =
    calculateGenerationCreditCost(resolution, catalog.settings, {
      isOwnerOrAdmin: hasUnlimitedAccess,
      durationSeconds,
      modelId: selectedModel?.id,
    }) * (mode === 'text-to-video' ? variationCount : 1);

  const activeGeneration: VideoGenerationRecord | undefined = useMemo(() => {
    if (activeGenerationId) {
      return generations.find((g) => g.id === activeGenerationId);
    }
    return generations[0];
  }, [activeGenerationId, generations]);

  // Pre-start deterministic ETA estimation
  useEffect(() => {
    if (!selectedModel?.id) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          modelId: selectedModel.id,
          mode,
          resolution,
          durationSeconds: String(durationSeconds),
          qualityMode,
          hasAudio: String(includeAudio),
          hasLipSync: String(includeAudio && enableLipSync),
        });
        const res = await fetch(`/api/generations/estimate?${qs.toString()}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          estimatedGenerationSeconds: number;
          breakdown: string;
        };
        if (!cancelled && typeof data.estimatedGenerationSeconds === 'number') {
          setPreStartEta(data);
        }
      } catch {
        // non-blocking
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedModel?.id, mode, resolution, durationSeconds, qualityMode, includeAudio, enableLipSync]);

  // Live 2s status polling while active job or queue items are running
  const hasRunningJobs =
    activeGeneration?.status === 'queued' ||
    activeGeneration?.status === 'processing' ||
    queue.some((q) => q.status === 'queued' || q.status === 'processing');

  useEffect(() => {
    if (!hasRunningJobs || !firebaseUser) return;
    const poll = window.setInterval(() => {
      void refreshDashboard();
    }, 2000);
    return () => window.clearInterval(poll);
  }, [hasRunningJobs, firebaseUser, refreshDashboard]);

  // Live 1s elapsed/remaining clock while active job is running
  useEffect(() => {
    if (
      activeGeneration?.status !== 'queued' &&
      activeGeneration?.status !== 'processing'
    ) {
      return;
    }
    setNowMs(Date.now());
    const ticker = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(ticker);
  }, [activeGeneration?.id, activeGeneration?.status]);

  const liveElapsedSeconds = useMemo(() => {
    if (!activeGeneration) return 0;
    if (activeGeneration.status === 'completed' && activeGeneration.processingTimeSeconds !== undefined) {
      return activeGeneration.processingTimeSeconds;
    }
    const anchorIso = activeGeneration.processingStartedAt || activeGeneration.createdAt;
    const anchorMs = Date.parse(anchorIso);
    if (!Number.isFinite(anchorMs)) return 0;
    return Math.max(0, Math.floor((nowMs - anchorMs) / 1000));
  }, [activeGeneration, nowMs]);

  const liveRemainingSeconds = useMemo(() => {
    if (!activeGeneration) return preStartEta?.estimatedGenerationSeconds ?? 0;
    if (activeGeneration.status === 'completed') return 0;
    if (activeGeneration.status === 'failed') return 0;
    if (typeof activeGeneration.estimatedRemainingSeconds === 'number') {
      // Smoothly tick down by elapsed delta since updatedAt
      const updatedMs = Date.parse(activeGeneration.updatedAt);
      const sinceUpdateSec = Number.isFinite(updatedMs)
        ? Math.max(0, Math.floor((nowMs - updatedMs) / 1000))
        : 0;
      const projected = activeGeneration.estimatedRemainingSeconds - sinceUpdateSec;
      return projected > 0 ? projected : Math.max(5, Math.min(20, 15 - (liveElapsedSeconds % 12)));
    }
    const totalEst =
      activeGeneration.estimatedGenerationSeconds ?? preStartEta?.estimatedGenerationSeconds ?? 45;
    return Math.max(5, totalEst - liveElapsedSeconds);
  }, [activeGeneration, preStartEta, liveElapsedSeconds, nowMs]);

  const validateImageUpload = (file: File): string | null => {
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      return 'Unsupported file format. Please upload a JPG, JPEG, PNG, or WebP image.';
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return 'Image exceeds the 10 MB upload limit.';
    }
    return null;
  };

  const handleFileSelected = (file: File | undefined) => {
    setErrorMsg(null);
    if (!file) return;
    const err = validateImageUpload(file);
    if (err) {
      setErrorMsg(err);
      return;
    }
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const handleLastFrameSelected = (file: File | undefined) => {
    setErrorMsg(null);
    if (!file) return;
    const err = validateImageUpload(file);
    if (err) {
      setErrorMsg(err);
      return;
    }
    if (lastFramePreviewUrl) URL.revokeObjectURL(lastFramePreviewUrl);
    setLastFrameFile(file);
    setLastFramePreviewUrl(URL.createObjectURL(file));
  };

  const handleReferenceFilesAdded = (filesList: FileList | null) => {
    setErrorMsg(null);
    if (!filesList || filesList.length === 0) return;
    const next = [...referenceFiles];
    for (const f of Array.from(filesList)) {
      if (next.length >= 3) break;
      const err = validateImageUpload(f);
      if (err) {
        setErrorMsg(err);
        return;
      }
      next.push({ file: f, previewUrl: URL.createObjectURL(f) });
    }
    setReferenceFiles(next);
  };

  const removeReferenceAt = (index: number) => {
    setReferenceFiles((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleVideoFileSelected = (file: File | undefined) => {
    setErrorMsg(null);
    if (!file) return;
    if (!ALLOWED_VIDEO_TYPES.includes(file.type) && !/\.(mp4|webm|mov)$/i.test(file.name)) {
      setErrorMsg('Unsupported video format. Upload MP4, WebM, or MOV.');
      return;
    }
    if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
      setErrorMsg('Source video exceeds the 60 MB upload limit.');
      return;
    }
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoFile(file);
    setVideoPreviewUrl(URL.createObjectURL(file));
  };

  const clearImage = () => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(null);
    setImagePreviewUrl(null);
  };

  const clearLastFrame = () => {
    if (lastFramePreviewUrl) URL.revokeObjectURL(lastFramePreviewUrl);
    setLastFrameFile(null);
    setLastFramePreviewUrl(null);
  };

  const clearVideo = () => {
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoFile(null);
    setVideoPreviewUrl(null);
  };

  const handleSelectWorkflowPreset = (presetId: VideoWorkflowPreset) => {
    const found = VIDEO_WORKFLOW_PRESETS.find((w) => w.id === presetId);
    if (!found) return;
    setWorkflowPreset(found.id);
    setMode(found.mode);
    const targetRoute: AppRoute =
      found.mode === 'image-to-video'
        ? 'image-to-video'
        : found.mode === 'video-to-video'
        ? 'video-to-video'
        : 'studio';
    onNavigate(targetRoute, { workflowPreset: found.id });
  };

  const handleEnhancePrompt = async () => {
    setErrorMsg(null);
    if (!firebaseUser) {
      openAuthModal('login');
      return;
    }
    if (prompt.trim().length < 4) {
      setErrorMsg('Enter a short story or scene idea (at least 4 characters) to enhance.');
      return;
    }
    setAssistingPrompt(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/assistant/enhance-prompt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt: prompt.trim(),
          style,
          characterId: characterId || undefined,
          dialogueLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Prompt assistant unavailable right now.');
        return;
      }
      if (typeof data.enhancedPrompt === 'string' && data.enhancedPrompt.trim()) {
        setPrompt(data.enhancedPrompt.trim());
      }
      if (cameraMovement === 'auto' && data.suggestedCamera) {
        setCameraMovement(data.suggestedCamera as CameraMovementId);
      }
      if (!dialogueScript.trim() && typeof data.suggestedDialogue === 'string' && data.suggestedDialogue.trim()) {
        setDialogueScript(data.suggestedDialogue.trim());
      }
      if (typeof data.continuitySummary === 'string') {
        setAssistantNote(data.continuitySummary);
      }
      showToast('Prompt enhanced with character and camera continuity.', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach prompt assistant.');
    } finally {
      setAssistingPrompt(false);
    }
  };

  const parsedSeed = useMemo(() => {
    const trimmed = seedInput.trim();
    if (!trimmed) return undefined;
    const n = Number(trimmed);
    return Number.isFinite(n) ? Math.floor(n) : undefined;
  }, [seedInput]);

  const submitGenerationRequest = async () => {
    setErrorMsg(null);

    if (!firebaseUser) {
      openAuthModal('login');
      return;
    }

    const isExtendFromExisting =
      workflowPreset === 'extend-video' && Boolean(extendSourceId) && !videoFile;

    if (!isExtendFromExisting && prompt.trim().length < 5 && editInstruction.trim().length < 5) {
      setErrorMsg('Please enter a detailed scene or motion description (at least 5 characters).');
      return;
    }

    if (mode === 'image-to-video' && !imageFile && referenceFiles.length === 0 && !extendSourceId) {
      setErrorMsg('Please upload a JPG, JPEG, PNG, or WebP source frame.');
      return;
    }

    if (mode === 'video-to-video' && !videoFile && !isExtendFromExisting) {
      setErrorMsg('Please upload a source video clip or pick a completed video to extend.');
      return;
    }

    if (!selectedModel) {
      setErrorMsg('No AI model selected.');
      return;
    }

    if (selectedModel.requiresBilling) {
      setErrorMsg(
        `${selectedModel.name} is permanently disabled because it requires a billing-enabled API key. Select a free open-source model.`
      );
      return;
    }

    const canAttemptWithFallback =
      mode === 'video-to-video' ||
      (autoFallback &&
        (alternativeOperationalModels.length > 0 ||
          selectedModel.status === 'busy' ||
          selectedModel.status === 'quota_exhausted'));

    if (!isModelSelectableForGeneration(selectedModel.status) && !canAttemptWithFallback) {
      setErrorMsg(
        `${selectedModel.name} is currently ${formatModelStatusLabel(selectedModel.status)}. ${selectedModel.limitationsNote}`
      );
      return;
    }

    setSubmitting(true);
    try {
      const token = await getIdToken();
      let res: Response;

      if (isExtendFromExisting) {
        res = await fetch('/api/generations/extend', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            sourceGenerationId: extendSourceId,
            prompt: prompt.trim() || undefined,
            style,
            modelId: selectedModel.id,
            resolution,
            aspectRatio,
            durationSeconds,
            cameraMovement,
            lightingPreset,
            dialogueLanguage,
            dialogueGender,
            dialogueScript: dialogueScript.trim() || undefined,
            includeAudio,
          }),
        });
      } else if (mode === 'text-to-video') {
        res = await fetch('/api/generations/text-to-video', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            projectTitle: projectTitle.trim() || undefined,
            workflowPreset,
            prompt,
            style,
            modelId: selectedModel.id,
            resolution,
            aspectRatio,
            durationSeconds,
            autoFallback,
            cameraMovement,
            lightingPreset,
            qualityMode,
            includeAudio,
            variationCount,
            seed: parsedSeed,
            voiceConsentConfirmed,
            characterId: characterId || undefined,
            dialogueLanguage,
            dialogueGender,
            dialogueScript: dialogueScript.trim() || undefined,
            includeBgm,
            enableLipSync,
          }),
        });
      } else if (mode === 'image-to-video') {
        const form = new FormData();
        if (imageFile) form.append('image', imageFile);
        if (lastFrameFile) form.append('lastFrame', lastFrameFile);
        for (const ref of referenceFiles) {
          form.append('references', ref.file);
        }
        if (extendSourceId) form.append('extendFromGenerationId', extendSourceId);
        if (projectTitle.trim()) form.append('projectTitle', projectTitle.trim());
        form.append('workflowPreset', workflowPreset);
        form.append('prompt', prompt);
        form.append('style', style);
        form.append('modelId', selectedModel.id);
        form.append('resolution', resolution);
        form.append('aspectRatio', aspectRatio);
        form.append('durationSeconds', String(durationSeconds));
        form.append('autoFallback', String(autoFallback));
        form.append('cameraMovement', cameraMovement);
        form.append('lightingPreset', lightingPreset);
        form.append('qualityMode', qualityMode);
        form.append('includeAudio', String(includeAudio));
        if (parsedSeed !== undefined) form.append('seed', String(parsedSeed));
        form.append('voiceConsentConfirmed', String(voiceConsentConfirmed));
        if (characterId) form.append('characterId', characterId);
        form.append('dialogueLanguage', dialogueLanguage);
        form.append('dialogueGender', dialogueGender);
        if (dialogueScript.trim()) form.append('dialogueScript', dialogueScript.trim());
        form.append('includeBgm', String(includeBgm));
        form.append('enableLipSync', String(enableLipSync));

        res = await fetch('/api/generations/image-to-video', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
      } else {
        const form = new FormData();
        form.append('video', videoFile!);
        if (projectTitle.trim()) form.append('projectTitle', projectTitle.trim());
        form.append('workflowPreset', workflowPreset);
        form.append('prompt', prompt.trim() || editInstruction.trim());
        if (editInstruction.trim()) form.append('editInstruction', editInstruction.trim());
        form.append('style', style);
        form.append('modelId', selectedModel.id);
        form.append('resolution', resolution);
        form.append('aspectRatio', aspectRatio);
        form.append('durationSeconds', String(durationSeconds));
        form.append('cameraMovement', cameraMovement);
        form.append('lightingPreset', lightingPreset);
        form.append('qualityMode', qualityMode);
        form.append('includeAudio', String(includeAudio));
        if (parsedSeed !== undefined) form.append('seed', String(parsedSeed));
        form.append('voiceConsentConfirmed', String(voiceConsentConfirmed));
        form.append('dialogueLanguage', dialogueLanguage);
        form.append('dialogueGender', dialogueGender);
        if (dialogueScript.trim()) form.append('dialogueScript', dialogueScript.trim());
        form.append('includeBgm', String(includeBgm));
        form.append('enableLipSync', String(enableLipSync));

        res = await fetch('/api/generations/video-to-video', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
      }

      const rawText = await res.text();
      let data: { error?: string; generation?: VideoGenerationRecord } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = {};
        }
      }
      if (!res.ok || !data.generation) {
        setErrorMsg(
          data.error ||
            (res.status === 401
              ? 'Your session expired. Please sign in again.'
              : `Unable to submit generation request (HTTP ${res.status}).`)
        );
        return;
      }

      setActiveGenerationId(data.generation.id);
      setVideoLoadError(false);
      showToast(
        hasUnlimitedAccess
          ? `Video generation queued with ${isOwner ? OWNER_STATUS_BADGE : 'Admin Unlimited Access'} (0 credits).`
          : 'Video generation queued! Credits reserved safely until MP4 succeeds.',
        'success'
      );
      await refreshDashboard();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error submitting generation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitGenerationRequest();
  };

  const handleRetryFailedGeneration = async () => {
    if (activeGeneration) {
      setPrompt(activeGeneration.prompt);
      setStyle(activeGeneration.style);
      setResolution(activeGeneration.resolution);
      setAspectRatio(activeGeneration.aspectRatio);
      setDurationSeconds(activeGeneration.durationSeconds);
    }
    await submitGenerationRequest();
  };

  const handleExtendCompletedVideo = (gen: VideoGenerationRecord) => {
    setExtendSourceId(gen.id);
    setWorkflowPreset('extend-video');
    setMode('video-to-video');
    setPrompt(`Continue smoothly from the closing action of: ${gen.prompt.slice(0, 140)}`);
    setStyle(gen.style);
    setResolution(gen.resolution);
    setAspectRatio(gen.aspectRatio);
    onNavigate('video-to-video', { extendGenId: gen.id, workflowPreset: 'extend-video' });
  };

  const showDialogueConsentWarning =
    includeAudio && (Boolean(dialogueScript.trim()) || Boolean(characterId));

  const quotaRemaining = selectedProvider
    ? Math.max(0, selectedProvider.quotaLimitDaily - selectedProvider.quotaUsedToday)
    : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            AI Video Studio
          </h1>
          <p className="text-sm text-zinc-400">
            Generate cinematic films, animate first/last frames, apply character locks, or edit
            existing videos with natural-language instructions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {firebaseUser && (
            <div className="text-xs text-zinc-400 tabular-nums hidden sm:block">
              {isOwner ? (
                <span className="font-mono font-semibold text-amber-300">
                  {OWNER_STATUS_BADGE}
                </span>
              ) : isAdmin ? (
                <span className="text-amber-400 font-semibold">
                  Admin · Unlimited Access (0 credits)
                </span>
              ) : credits ? (
                <>
                  Balance: <span className="text-white font-semibold">{credits.balance} cr</span> ·{' '}
                  Daily Left:{' '}
                  <span className="text-white font-semibold">{credits.dailyRemaining}</span>
                </>
              ) : null}
            </div>
          )}
          <div className="inline-flex p-1 rounded-lg bg-[#12141A] border border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode('text-to-video');
                setWorkflowPreset('standard');
                onNavigate('studio');
              }}
              className={`px-3 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                mode === 'text-to-video'
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Text-to-Video</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('image-to-video');
                setWorkflowPreset('character-reference');
                onNavigate('image-to-video');
              }}
              className={`px-3 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                mode === 'image-to-video'
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Image-to-Video</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('video-to-video');
                setWorkflowPreset('ai-edit');
                onNavigate('video-to-video');
              }}
              className={`px-3 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                mode === 'video-to-video'
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Video-to-Video</span>
            </button>
          </div>
        </div>
      </div>

      {/* Filmmaking Workflow Selector */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {VIDEO_WORKFLOW_PRESETS.map((wf) => (
          <button
            key={wf.id}
            type="button"
            onClick={() => handleSelectWorkflowPreset(wf.id)}
            title={wf.hint}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 transition-colors ${
              workflowPreset === wf.id
                ? 'bg-amber-500/15 border-amber-500/60 text-amber-300 font-semibold'
                : 'bg-[#12141A] border-white/10 text-zinc-400 hover:text-white hover:border-white/25'
            }`}
          >
            {wf.label}
          </button>
        ))}
      </div>

      {catalog.settings.maintenanceMode && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-sm flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0 text-amber-400 mt-0.5" />
          <div>
            <p className="font-semibold">Scheduled Maintenance Mode Active</p>
            <p className="text-xs text-amber-200/80 mt-0.5">
              New video generations are temporarily paused by an administrator. Existing videos
              remain available for preview and download.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Generator Controls */}
        <form onSubmit={handleSubmit} className="lg:col-span-6 space-y-5" noValidate>
          {/* Image-to-Video / First+Last Frame / Multi-Reference Uploads */}
          {mode === 'image-to-video' && (
            <div className="space-y-4">
              {extendSourceId && (
                <div className="p-3 rounded-xl bg-[#12141A] border border-amber-500/30 flex items-center justify-between gap-3 text-xs">
                  <span className="text-amber-300">
                    Extending from saved clip <span className="font-mono">{extendSourceId}</span>{' '}
                    (final frame auto-extracted)
                  </span>
                  <button
                    type="button"
                    onClick={() => setExtendSourceId('')}
                    className="text-zinc-400 hover:text-white whitespace-nowrap shrink-0"
                  >
                    Clear link
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className={workflowPreset === 'first-last-frame' ? '' : 'sm:col-span-2'}>
                  <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                    {workflowPreset === 'first-last-frame'
                      ? 'First Frame (Start Keyframe)'
                      : 'Reference / Source Image (JPG, PNG, WebP · Max 10 MB)'}
                  </label>
                  {imagePreviewUrl ? (
                    <div className="relative rounded-xl overflow-hidden border border-white/10 bg-[#12141A]">
                      <img
                        src={imagePreviewUrl}
                        alt="Uploaded primary frame preview"
                        className="w-full max-h-48 object-contain bg-black"
                      />
                      <button
                        type="button"
                        onClick={clearImage}
                        aria-label="Remove uploaded image"
                        className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-white hover:bg-black"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/20 bg-[#12141A] p-6 cursor-pointer hover:border-amber-500/60 transition-colors text-center">
                      <Upload className="w-5 h-5 text-amber-400" />
                      <span className="text-xs font-medium text-white">
                        {workflowPreset === 'first-last-frame'
                          ? 'Upload First Frame'
                          : 'Click to upload source image'}
                      </span>
                      <span className="text-[11px] text-zinc-400">JPG, PNG, WebP up to 10 MB</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp"
                        onChange={(e) => handleFileSelected(e.target.files?.[0])}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>

                {workflowPreset === 'first-last-frame' && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                      Last Frame (Optional End Anchor)
                    </label>
                    {lastFramePreviewUrl ? (
                      <div className="relative rounded-xl overflow-hidden border border-white/10 bg-[#12141A]">
                        <img
                          src={lastFramePreviewUrl}
                          alt="Uploaded last frame preview"
                          className="w-full max-h-48 object-contain bg-black"
                        />
                        <button
                          type="button"
                          onClick={clearLastFrame}
                          aria-label="Remove last frame"
                          className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-white hover:bg-black"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/20 bg-[#12141A] p-6 cursor-pointer hover:border-amber-500/60 transition-colors text-center">
                        <Upload className="w-5 h-5 text-amber-400" />
                        <span className="text-xs font-medium text-white">Upload Last Frame</span>
                        <span className="text-[11px] text-zinc-400">Optional end keyframe</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/jpg,image/png,image/webp"
                          onChange={(e) => handleLastFrameSelected(e.target.files?.[0])}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>

              {(workflowPreset === 'multi-reference' ||
                workflowPreset === 'character-reference' ||
                workflowPreset === 'style-reference' ||
                workflowPreset === 'product-reference') && (
                <div className="rounded-xl border border-white/10 bg-[#12141A] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-200">
                      Additional Reference Images (Up to 3 ·{' '}
                      {workflowPreset === 'character-reference'
                        ? 'Face / Outfit Lock'
                        : workflowPreset === 'style-reference'
                        ? 'Artistic Style'
                        : workflowPreset === 'product-reference'
                        ? 'Product Angles'
                        : 'Scene Elements'}
                      )
                    </span>
                    <span className="text-[11px] text-zinc-400 tabular-nums">
                      {referenceFiles.length}/3 added
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {referenceFiles.map((rf, idx) => (
                      <div
                        key={rf.previewUrl}
                        className="relative w-16 h-16 rounded-lg overflow-hidden border border-white/15 bg-black"
                      >
                        <img
                          src={rf.previewUrl}
                          alt={`Reference ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removeReferenceAt(idx)}
                          aria-label={`Remove reference ${idx + 1}`}
                          className="absolute top-0.5 right-0.5 p-0.5 rounded bg-black/80 text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {referenceFiles.length < 3 && (
                      <label className="w-16 h-16 rounded-lg border border-dashed border-white/25 bg-[#090A0D] flex flex-col items-center justify-center cursor-pointer hover:border-amber-500/60 text-[10px] text-zinc-400">
                        <ImagePlus className="w-4 h-4 text-amber-400 mb-0.5" />
                        <span>Add</span>
                        <input
                          type="file"
                          multiple
                          accept="image/jpeg,image/jpg,image/png,image/webp"
                          onChange={(e) => handleReferenceFilesAdded(e.target.files)}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Video-to-Video / Extend Scene / AI Video Editing */}
          {mode === 'video-to-video' && (
            <div className="space-y-3">
              {workflowPreset === 'extend-video' && completedGenerations.length > 0 && (
                <div className="space-y-1.5">
                  <label htmlFor="studio-extend-select" className="block text-xs font-semibold text-zinc-200">
                    Continue From Existing Creation (Last-Frame Seamless Extend)
                  </label>
                  <select
                    id="studio-extend-select"
                    value={extendSourceId}
                    onChange={(e) => setExtendSourceId(e.target.value)}
                    className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="">Or upload a custom video clip below</option>
                    {completedGenerations.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.projectTitle || g.prompt.slice(0, 54)} ({formatMmSsDuration(g.durationSeconds)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!(workflowPreset === 'extend-video' && extendSourceId && !videoFile) && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-zinc-200">
                    Source Video Clip (MP4, WebM, MOV · Max 60 MB)
                  </label>
                  {videoPreviewUrl ? (
                    <div className="relative rounded-xl overflow-hidden border border-white/10 bg-[#12141A]">
                      <video
                        src={videoPreviewUrl}
                        controls
                        playsInline
                        className="w-full max-h-56 object-contain bg-black"
                      />
                      <button
                        type="button"
                        onClick={clearVideo}
                        aria-label="Remove uploaded video"
                        className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-white hover:bg-black"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-[#12141A] p-6 cursor-pointer hover:border-amber-500/60 transition-colors text-center">
                      <Upload className="w-6 h-6 text-amber-400" />
                      <span className="text-sm font-medium text-white">
                        Click to upload source video for AI editing or restyling
                      </span>
                      <span className="text-xs text-zinc-400">MP4, WebM, or MOV up to 60 MB</span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime"
                        onChange={(e) => handleVideoFileSelected(e.target.files?.[0])}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>
              )}

              {/* Natural-Language Video Editing Presets */}
              <div className="rounded-xl border border-white/10 bg-[#12141A] p-3.5 space-y-2.5">
                <label htmlFor="studio-edit-instruction" className="block text-xs font-semibold text-zinc-200">
                  AI Video Edit Instruction (Natural Language)
                </label>
                <input
                  id="studio-edit-instruction"
                  type="text"
                  value={editInstruction}
                  onChange={(e) => setEditInstruction(e.target.value)}
                  placeholder="e.g. Stabilize camera shake, shift lighting to golden hour, or expand to widescreen..."
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
                <div className="flex flex-wrap gap-1.5">
                  {VIDEO_EDITING_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setEditInstruction(preset.instruction)}
                      className="px-2.5 py-1 rounded text-[11px] border border-white/10 bg-[#090A0D] text-zinc-300 hover:border-amber-500/50 hover:text-white transition-colors whitespace-nowrap"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Prompt + Smart Prompt Assistant */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="studio-prompt" className="text-xs font-semibold text-zinc-200">
                {mode === 'image-to-video'
                  ? 'Motion & Dialogue Direction'
                  : mode === 'video-to-video'
                  ? 'Transformation & Scene Context'
                  : 'Scene Prompt'}
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={assistingPrompt}
                  onClick={handleEnhancePrompt}
                  className="px-2.5 py-1 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-300 text-[11px] font-semibold hover:bg-amber-500/20 inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {assistingPrompt ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Wand2 className="w-3 h-3" />
                  )}
                  <span>{assistingPrompt ? 'Enhancing...' : 'Enhance Prompt'}</span>
                </button>
                <span className="text-xs text-zinc-500 tabular-nums">{prompt.length} / 2000</span>
              </div>
            </div>
            <textarea
              id="studio-prompt"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                mode === 'image-to-video'
                  ? 'Describe natural movement, facial emotion, camera action, and optional spoken dialogue...'
                  : 'Describe requested character(s), action, scene setting, camera movement, and optional spoken dialogue...'
              }
              className="w-full rounded-xl bg-[#12141A] border border-white/10 p-3.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
            {assistantNote && (
              <p className="text-[11px] text-amber-300/90 leading-relaxed">{assistantNote}</p>
            )}
          </div>

          {/* Cinematic Style & Character Lock */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="studio-style" className="block text-xs font-semibold text-zinc-200">
                Cinematic &amp; Genre Style
              </label>
              <select
                id="studio-style"
                value={style}
                onChange={(e) => setStyle(e.target.value as CinematicStyleId)}
                className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
              >
                {VIDEO_STYLES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="studio-character" className="block text-xs font-semibold text-zinc-200">
                Character Identity Lock
              </label>
              <select
                id="studio-character"
                value={characterId}
                onChange={(e) => setCharacterId(e.target.value)}
                className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
              >
                <option value="">Strict Prompt Lock (No Extra Characters)</option>
                {characters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name} ({ch.gender} · {ch.preferredLanguage})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Camera & Lighting Presets */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="studio-camera" className="block text-xs font-semibold text-zinc-200">
                Camera Angle &amp; Movement
              </label>
              <select
                id="studio-camera"
                value={cameraMovement}
                onChange={(e) => setCameraMovement(e.target.value as CameraMovementId)}
                className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              >
                {CAMERA_MOVEMENT_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="studio-lighting" className="block text-xs font-semibold text-zinc-200">
                Lighting &amp; Environment
              </label>
              <select
                id="studio-lighting"
                value={lightingPreset}
                onChange={(e) => setLightingPreset(e.target.value as LightingPresetId)}
                className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              >
                {LIGHTING_PRESET_OPTIONS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Project Title, Quality Mode, Variations & Seed */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5 space-y-1.5">
              <label htmlFor="studio-project-title" className="block text-xs font-semibold text-zinc-200">
                Project Title (Optional)
              </label>
              <input
                id="studio-project-title"
                type="text"
                maxLength={120}
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                placeholder="e.g. Mountain Dawn Reel"
                className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="sm:col-span-4 space-y-1.5">
              <span className="block text-xs font-semibold text-zinc-200">Render Mode</span>
              <div className="flex p-0.5 rounded-lg bg-[#12141A] border border-white/10">
                <button
                  type="button"
                  onClick={() => setQualityMode('fast')}
                  className={`flex-1 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    qualityMode === 'fast'
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Fast Draft
                </button>
                <button
                  type="button"
                  onClick={() => setQualityMode('high')}
                  className={`flex-1 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    qualityMode === 'high'
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  High Quality
                </button>
              </div>
            </div>

            <div className="sm:col-span-3 space-y-1.5">
              <label htmlFor="studio-seed" className="block text-xs font-semibold text-zinc-200">
                Seed (Optional)
              </label>
              <input
                id="studio-seed"
                type="number"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                placeholder="Auto"
                className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2 text-xs text-white tabular-nums placeholder-zinc-500 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* AI Model Selector & Capability Checker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="studio-model" className="text-xs font-semibold text-zinc-200">
                AI Video Model
              </label>
              {mode === 'text-to-video' && (
                <div className="inline-flex items-center gap-1 text-[11px]">
                  <span className="text-zinc-400">Takes:</span>
                  <button
                    type="button"
                    onClick={() => setVariationCount(1)}
                    className={`px-2 py-0.5 rounded border tabular-nums ${
                      variationCount === 1
                        ? 'bg-amber-500 text-zinc-950 border-amber-500 font-semibold'
                        : 'bg-[#12141A] border-white/10 text-zinc-300'
                    }`}
                  >
                    1
                  </button>
                  <button
                    type="button"
                    onClick={() => setVariationCount(2)}
                    className={`px-2 py-0.5 rounded border tabular-nums ${
                      variationCount === 2
                        ? 'bg-amber-500 text-zinc-950 border-amber-500 font-semibold'
                        : 'bg-[#12141A] border-white/10 text-zinc-300'
                    }`}
                  >
                    2
                  </button>
                </div>
              )}
            </div>
            <select
              id="studio-model"
              value={selectedModel?.id ?? ''}
              onChange={(e) => setSelectedModelId(e.target.value)}
              className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
            >
              {compatibleModels.map((m) => (
                <option key={m.id} value={m.id} disabled={m.requiresBilling}>
                  {m.name} ({m.maxResolution} max) — {formatModelStatusLabel(m.status)}
                </option>
              ))}
            </select>

            {selectedModel && (
              <div className="rounded-lg border border-white/10 bg-[#12141A] p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-zinc-200">
                    {selectedModel.family} ·{' '}
                    <span className="text-zinc-400 font-normal">
                      {selectedModel.isFree ? '100% Free Open-Source' : 'Billing Required'}
                    </span>
                  </span>
                  <span
                    className={
                      isModelSelectableForGeneration(selectedModel.status)
                        ? 'text-emerald-400 font-medium'
                        : selectedModel.requiresBilling ||
                          selectedModel.status === 'offline' ||
                          selectedModel.status === 'provider_offline'
                        ? 'text-red-400 font-medium'
                        : 'text-amber-400 font-medium'
                    }
                  >
                    {formatModelStatusLabel(selectedModel.status)}
                    {formatRetryAfterLabel(selectedModel.retryAfterSeconds)
                      ? ` (${formatRetryAfterLabel(selectedModel.retryAfterSeconds)})`
                      : ''}
                  </span>
                </div>
                <p className="text-zinc-400">{selectedModel.defaultQualityNotes}</p>
                <div className="text-[11px] text-zinc-400 tabular-nums pt-0.5">
                  Supported: {selectedModel.supportedResolutions.join(' / ')} ·{' '}
                  {selectedModel.supportedAspectRatios.join(' / ')} · Up to{' '}
                  {formatDurationLabel(selectedModel.maxDurationSeconds)}
                  {selectedProvider && quotaRemaining !== null
                    ? ` · Provider daily quota: ${quotaRemaining}/${selectedProvider.quotaLimitDaily} remaining`
                    : ''}
                </div>
                {!isModelSelectableForGeneration(selectedModel.status) &&
                  alternativeOperationalModels.length > 0 && (
                    <p className="text-amber-300 pt-1">
                      Free alternative ready:{' '}
                      <button
                        type="button"
                        onClick={() => setSelectedModelId(alternativeOperationalModels[0].id)}
                        className="underline font-semibold"
                      >
                        Switch to {alternativeOperationalModels[0].name}
                      </button>
                    </p>
                  )}
              </div>
            )}

            <label className="flex items-center gap-2.5 pt-1 cursor-pointer text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={autoFallback}
                onChange={(e) => setAutoFallback(e.target.checked)}
                className="w-3.5 h-3.5 accent-amber-500"
              />
              <span>
                Auto-fallback to another free open-source model if upstream quota is busy
              </span>
            </label>
          </div>

          {/* Dialogue Audio, Subtitles & Lip-Sync Settings */}
          <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-white">
                Audio, Voiceover &amp; Lip-Sync
              </p>
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-zinc-200">
                <input
                  type="checkbox"
                  checked={includeAudio}
                  onChange={(e) => setIncludeAudio(e.target.checked)}
                  className="w-3.5 h-3.5 accent-amber-500"
                />
                <span>{includeAudio ? 'Audio On' : 'Silent Video'}</span>
              </label>
            </div>

            {includeAudio ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="studio-dlang" className="block text-[11px] text-zinc-400 mb-1">
                      Dialogue Language
                    </label>
                    <select
                      id="studio-dlang"
                      value={dialogueLanguage}
                      onChange={(e) => setDialogueLanguage(e.target.value as StudioLanguage)}
                      className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-1.5 text-xs text-white"
                    >
                      <option value="hi-IN">Hindi (हिन्दी)</option>
                      <option value="bn-IN">Bengali (বাংলা)</option>
                      <option value="en-US">English</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="studio-dgender" className="block text-[11px] text-zinc-400 mb-1">
                      Speaker Voice Gender
                    </label>
                    <select
                      id="studio-dgender"
                      value={dialogueGender}
                      onChange={(e) => setDialogueGender(e.target.value as VoiceGender)}
                      className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-1.5 text-xs text-white"
                    >
                      <option value="female">Female Voice</option>
                      <option value="male">Male Voice</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="studio-dscript" className="block text-[11px] text-zinc-400 mb-1">
                    Explicit Dialogue / Voiceover Script (Optional — auto-detected from quotes if blank)
                  </label>
                  <textarea
                    id="studio-dscript"
                    rows={2}
                    value={dialogueScript}
                    onChange={(e) => setDialogueScript(e.target.value)}
                    placeholder='Optional exact spoken lines (e.g. "क्या आपने कभी सोचा है...")'
                    className="w-full rounded-lg bg-[#090A0D] border border-white/10 p-2.5 text-xs text-white placeholder-zinc-500"
                  />
                </div>

                <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeBgm}
                      onChange={(e) => setIncludeBgm(e.target.checked)}
                      className="w-3.5 h-3.5 accent-amber-500"
                    />
                    <span>Include BGM &amp; Sound Effects</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableLipSync}
                      onChange={(e) => setEnableLipSync(e.target.checked)}
                      className="w-3.5 h-3.5 accent-amber-500"
                    />
                    <span>Apply Lip-Sync (when face speaks)</span>
                  </label>
                </div>

                {showDialogueConsentWarning && (
                  <label className="flex items-start gap-2 pt-1.5 border-t border-white/5 cursor-pointer text-[11px] text-zinc-400">
                    <input
                      type="checkbox"
                      checked={voiceConsentConfirmed}
                      onChange={(e) => setVoiceConsentConfirmed(e.target.checked)}
                      className="w-3.5 h-3.5 accent-amber-500 mt-0.5 shrink-0"
                    />
                    <span>
                      I confirm authorized consent for any custom fictional character voiceover and
                      am not impersonating a real person without permission.
                    </span>
                  </label>
                )}
              </>
            ) : (
              <p className="text-xs text-zinc-500">
                Video will render without generated dialogue voiceover or background audio.
              </p>
            )}
          </div>

          {/* Native Resolution & Aspect Ratio */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="space-y-2 sm:col-span-6">
              <label className="block text-xs font-semibold text-zinc-200">
                Native Resolution
              </label>
              <div className="flex gap-1.5">
                {supportedResolutions.map((resOpt) => (
                  <button
                    key={resOpt}
                    type="button"
                    onClick={() => setResolution(resOpt)}
                    className={`flex-1 py-2 px-2.5 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 transition-colors ${
                      resolution === resOpt
                        ? 'bg-amber-500 text-zinc-950 border-amber-500 font-semibold'
                        : 'bg-[#12141A] border-white/10 text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    {resOpt === '1080p' ? '1080p FHD' : resOpt === '480p' ? '480p SD' : '720p HD'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 sm:col-span-6">
              <label htmlFor="studio-aspect" className="block text-xs font-semibold text-zinc-200">
                Aspect Ratio
              </label>
              <select
                id="studio-aspect"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              >
                {ASPECT_RATIO_OPTIONS.filter((opt) =>
                  supportedAspectRatios.includes(opt.value)
                ).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.platformHint})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Flexible Duration Control (up to 20m 50s / 1,250s) */}
          <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="studio-duration" className="text-xs font-semibold text-zinc-200">
                Requested Video Duration (1s up to 20m 50s)
              </label>
              <span
                data-testid="selected-duration-label"
                className="text-xs font-mono font-semibold text-amber-400 tabular-nums"
              >
                {formatMmSsDuration(durationSeconds)} ({formatDurationLabel(durationSeconds)})
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6 space-y-1">
                <span className="block text-[11px] text-zinc-400">Quick Preset</span>
                <select
                  id="studio-duration"
                  value={presetDurations.includes(durationSeconds) ? String(durationSeconds) : 'custom'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== 'custom') setDurationSeconds(Number(val));
                  }}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white tabular-nums focus:outline-none focus:border-amber-500"
                >
                  {presetDurations.map((sec) => (
                    <option key={sec} value={String(sec)}>
                      {formatDurationLabel(sec)}
                      {sec === 50
                        ? ' (Single-Clip Max)'
                        : sec === MAX_VIDEO_DURATION_SECONDS
                        ? ' (Platform Max)'
                        : ''}
                    </option>
                  ))}
                  {!presetDurations.includes(durationSeconds) && (
                    <option value="custom">Custom ({formatDurationLabel(durationSeconds)})</option>
                  )}
                </select>
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="studio-duration-minutes" className="block text-[11px] text-zinc-400">
                  Minutes (0–{MAX_VIDEO_MINUTES})
                </label>
                <input
                  id="studio-duration-minutes"
                  aria-label="Duration minutes"
                  type="number"
                  min={0}
                  max={MAX_VIDEO_MINUTES}
                  value={durationMinutes}
                  onChange={(e) => {
                    const nextMin = Number(e.target.value);
                    const ceiling = Math.min(
                      MAX_VIDEO_DURATION_SECONDS,
                      selectedModel?.maxDurationSeconds ?? MAX_VIDEO_DURATION_SECONDS
                    );
                    setDurationSeconds(
                      Math.min(ceiling, combineMinutesAndSeconds(nextMin, durationTailSeconds))
                    );
                  }}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="studio-duration-seconds" className="block text-[11px] text-zinc-400">
                  Seconds (0–{durationMinutes >= MAX_VIDEO_MINUTES ? MAX_VIDEO_TAIL_SECONDS : 59})
                </label>
                <input
                  id="studio-duration-seconds"
                  aria-label="Duration seconds"
                  type="number"
                  min={0}
                  max={durationMinutes >= MAX_VIDEO_MINUTES ? MAX_VIDEO_TAIL_SECONDS : 59}
                  value={durationTailSeconds}
                  onChange={(e) => {
                    const nextSec = Number(e.target.value);
                    const ceiling = Math.min(
                      MAX_VIDEO_DURATION_SECONDS,
                      selectedModel?.maxDurationSeconds ?? MAX_VIDEO_DURATION_SECONDS
                    );
                    setDurationSeconds(
                      Math.min(ceiling, combineMinutesAndSeconds(durationMinutes, nextSec))
                    );
                  }}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {preStartEta && (
              <div className="pt-2 border-t border-white/5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-zinc-400">{preStartEta.breakdown}</span>
                <span className="font-mono font-semibold text-zinc-200 tabular-nums">
                  Est. Generation Time: {formatMmSsDuration(preStartEta.estimatedGenerationSeconds)}
                </span>
              </div>
            )}

            {/* Short & Long Preset Buttons */}
            <div className="space-y-2 pt-1 border-t border-white/5">
              <div>
                <span className="block text-[11px] text-zinc-500 mb-1">
                  Short Video Presets (1s–60s)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SHORT_DURATION_PRESETS_SECONDS.filter(
                    (s) => s <= effectiveDurationCeiling && (hasUnlimitedAccess || enabledPresetSet.has(s))
                  ).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setDurationSeconds(sec)}
                      className={`px-2.5 py-1 rounded text-[11px] font-mono tabular-nums border transition-colors ${
                        durationSeconds === sec
                          ? 'bg-amber-500 text-zinc-950 border-amber-500 font-semibold'
                          : 'bg-[#090A0D] border-white/10 text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      {formatDurationLabel(sec)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[11px] text-zinc-500 mb-1">
                  Long Video Presets (2m–20m 50s)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[...LONG_DURATION_PRESETS_SECONDS, MAX_VIDEO_DURATION_SECONDS]
                    .filter(
                      (s) =>
                        s <= effectiveDurationCeiling && (hasUnlimitedAccess || enabledPresetSet.has(s))
                    )
                    .map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setDurationSeconds(sec)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono tabular-nums border transition-colors ${
                          durationSeconds === sec
                            ? 'bg-amber-500 text-zinc-950 border-amber-500 font-semibold'
                            : 'bg-[#090A0D] border-white/10 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        {formatDurationLabel(sec)}
                      </button>
                    ))}
                </div>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-white/10">
            <div className="text-xs text-zinc-400">
              {hasUnlimitedAccess ? (
                <span>
                  <span className="text-amber-400 font-semibold">
                    {isOwner ? OWNER_STATUS_BADGE : 'Admin Unlimited Access'}
                  </span>{' '}
                  · 0 credits required
                </span>
              ) : (
                <>
                  Cost:{' '}
                  <span className="text-white font-semibold tabular-nums">
                    {estimatedCost} credits
                  </span>{' '}
                  · Charged only after real MP4 output
                </>
              )}
            </div>
            <button
              type="submit"
              disabled={submitting || (catalog.settings.maintenanceMode && !hasUnlimitedAccess)}
              className="px-6 py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Queuing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {!firebaseUser
                      ? 'Sign In to Generate'
                      : workflowPreset === 'extend-video' && extendSourceId && !videoFile
                      ? 'Extend Video Scene'
                      : variationCount === 2 && mode === 'text-to-video'
                      ? 'Generate 2 Variations'
                      : 'Generate Video'}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Right: Clean Studio Output Monitor & Active Queue */}
        <div className="lg:col-span-6 space-y-6">
          <div className="rounded-2xl border border-white/10 bg-[#12141A] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Studio Output Monitor</h2>
              {activeGeneration ? (
                <span className="text-xs font-mono text-zinc-400 tabular-nums">
                  {activeGeneration.modelName} · {activeGeneration.resolution} ·{' '}
                  {activeGeneration.aspectRatio}
                </span>
              ) : (
                <span className="text-xs text-zinc-500">Ready</span>
              )}
            </div>

            <div className="aspect-video bg-[#07080B] flex items-center justify-center p-6">
              {activeGeneration?.status === 'completed' && activeGeneration.videoUrl && !videoLoadError ? (
                <video
                  key={activeGeneration.id}
                  src={activeGeneration.videoUrl}
                  controls
                  playsInline
                  onError={() => setVideoLoadError(true)}
                  className="w-full h-full object-contain rounded-lg"
                />
              ) : activeGeneration?.status === 'completed' && videoLoadError ? (
                <div className="text-center space-y-2 max-w-sm">
                  <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-sm font-semibold text-white">Video Stream Unavailable</p>
                  <p className="text-xs text-zinc-400">
                    The video file could not be loaded in this browser view. Try Download MP4 below
                    or re-generate.
                  </p>
                </div>
              ) : activeGeneration &&
                (activeGeneration.status === 'queued' ||
                  activeGeneration.status === 'processing') ? (
                <div className="text-center space-y-3 w-full max-w-sm">
                  <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
                  <p className="text-sm font-semibold text-white">
                    {formatGenerationStageLabel(
                      activeGeneration.generationStage,
                      activeGeneration.status
                    )}
                  </p>

                  {activeGeneration.progressIndeterminate ? (
                    <div className="space-y-1.5">
                      <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden relative">
                        <div className="h-full w-1/2 bg-amber-500 rounded-full animate-pulse mx-auto" />
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Running on free GPU queue (live % not reported by upstream provider)
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-amber-500 transition-all duration-300"
                          style={{ width: `${activeGeneration.progressPercent}%` }}
                        />
                      </div>
                      <p className="text-xs font-mono text-amber-300 tabular-nums">
                        {activeGeneration.progressPercent}%
                      </p>
                    </div>
                  )}

                  <div className="pt-1 flex items-center justify-center gap-4 text-xs font-mono text-zinc-300 tabular-nums">
                    <span>Elapsed: {formatMmSsDuration(liveElapsedSeconds)}</span>
                    <span className="text-zinc-600">·</span>
                    <span>Est. Remaining: {formatMmSsDuration(liveRemainingSeconds)}</span>
                  </div>
                </div>
              ) : activeGeneration?.status === 'failed' ? (
                <div className="text-center space-y-2.5 max-w-md">
                  <AlertTriangle className="w-8 h-8 text-red-400 mx-auto" />
                  <p className="text-sm font-semibold text-white">Generation Failed</p>
                  <p className="text-xs text-red-200/80">{activeGeneration.errorMessage}</p>
                  {activeGeneration.creditsRefunded && (
                    <p className="text-xs text-emerald-400 font-medium">
                      {activeGeneration.creditCost} reserved credits were restored to your balance.
                    </p>
                  )}
                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleRetryFailedGeneration}
                      className="px-4 py-2 rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-300 text-xs font-semibold hover:bg-amber-500/25 inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Free Providers</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-center space-y-2 max-w-sm">
                  <Film className="w-8 h-8 text-zinc-600 mx-auto" />
                  <p className="text-sm font-medium text-zinc-300">No active render selected</p>
                  <p className="text-xs text-zinc-500">
                    Choose a filmmaking workflow, configure your model and duration, and submit to
                    begin.
                  </p>
                </div>
              )}
            </div>

            {/* Clean Generation Timing & Duration Telemetry Strip */}
            <div className="px-5 py-3 border-t border-white/10 bg-[#0D0F14] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <p className="text-[11px] text-zinc-500">Status</p>
                <p className="font-semibold text-white mt-0.5 truncate">
                  {activeGeneration
                    ? formatGenerationStageLabel(
                        activeGeneration.generationStage,
                        activeGeneration.status
                      )
                    : 'Idle'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-500">Requested Duration</p>
                <p className="font-mono font-semibold text-white mt-0.5 tabular-nums">
                  {formatMmSsDuration(activeGeneration?.durationSeconds ?? durationSeconds)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-500">Actual Duration</p>
                <p className="font-mono font-semibold text-amber-300 mt-0.5 tabular-nums">
                  {activeGeneration?.actualDurationSeconds
                    ? formatMmSsDuration(activeGeneration.actualDurationSeconds)
                    : '--:--'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-500">
                  {activeGeneration?.status === 'completed'
                    ? 'Processing Time'
                    : activeGeneration &&
                      (activeGeneration.status === 'queued' ||
                        activeGeneration.status === 'processing')
                    ? 'Elapsed / Remaining'
                    : 'Estimated Time'}
                </p>
                <p className="font-mono font-semibold text-zinc-200 mt-0.5 tabular-nums">
                  {activeGeneration?.status === 'completed'
                    ? formatMmSsDuration(
                        activeGeneration.processingTimeSeconds ?? liveElapsedSeconds
                      )
                    : activeGeneration &&
                      (activeGeneration.status === 'queued' ||
                        activeGeneration.status === 'processing')
                    ? `${formatMmSsDuration(liveElapsedSeconds)} / ${formatMmSsDuration(
                        liveRemainingSeconds
                      )}`
                    : formatMmSsDuration(
                        activeGeneration?.estimatedGenerationSeconds ??
                          preStartEta?.estimatedGenerationSeconds ??
                          0
                      )}
                </p>
              </div>
            </div>

            {activeGeneration?.status === 'completed' && activeGeneration.videoUrl && (
              <div className="px-5 py-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-zinc-300 truncate">
                    {activeGeneration.projectTitle || activeGeneration.prompt}
                  </p>
                  {activeGeneration.fallbackUsed && (
                    <p className="text-[11px] text-amber-300 mt-0.5">
                      Free fallback active: rendered with {activeGeneration.modelName}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {activeGeneration.subtitleSrt && (
                    <a
                      href={`/api/videos/${activeGeneration.id}/subtitles.srt`}
                      download
                      className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-zinc-200 hover:bg-white/5 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Captions className="w-3.5 h-3.5 text-amber-400" />
                      <span>.SRT</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleExtendCompletedVideo(activeGeneration)}
                    className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-zinc-200 hover:bg-white/5 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Film className="w-3.5 h-3.5 text-amber-400" />
                    <span>Extend</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('video-editor', { editorGenId: activeGeneration.id })
                    }
                    className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-zinc-200 hover:bg-white/5 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Scissors className="w-3.5 h-3.5 text-amber-400" />
                    <span>Edit</span>
                  </button>
                  <a
                    href={activeGeneration.videoUrl.replace('/stream', '/download')}
                    download
                    onClick={() => setTimeout(() => void refreshDashboard(), 1200)}
                    className="px-4 py-1.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download MP4</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Pre-Publish Quality Control Report */}
          {activeGeneration?.qualityControl && (
            <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Production Quality Control Audit</span>
                </h3>
                <span
                  className={`text-xs font-medium ${
                    activeGeneration.qualityControl.overallPass
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                  }`}
                >
                  {activeGeneration.qualityControl.overallPass ? 'Verified' : 'With Limitations'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg bg-[#090A0D] border border-white/5">
                  <p className="text-zinc-400">Character Lock</p>
                  <p className="font-semibold text-white mt-0.5">
                    {activeGeneration.qualityControl.correctCharactersPresent &&
                    activeGeneration.qualityControl.noUnwantedCharacters
                      ? 'Exact Match'
                      : 'Flagged'}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[#090A0D] border border-white/5">
                  <p className="text-zinc-400">Dialogue Audio</p>
                  <p className="font-semibold text-white mt-0.5 tabular-nums">
                    {activeGeneration.qualityControl.audioWorking
                      ? `${activeGeneration.qualityControl.audioStreamCount} stream · ${activeGeneration.qualityControl.audioPeakDb ?? -6} dB`
                      : 'Silent'}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[#090A0D] border border-white/5 col-span-2">
                  <p className="text-zinc-400">Lip-Sync Engine Status</p>
                  <p className="font-semibold text-amber-300 mt-0.5">
                    {activeGeneration.qualityControl.lipSyncStatus.replace(/_/g, ' ')}
                  </p>
                </div>
              </div>

              <p className="text-xs text-zinc-400 leading-relaxed">
                {activeGeneration.qualityControl.lipSyncDetail}
              </p>
              {activeGeneration.directorBrief &&
                activeGeneration.directorBrief.unsupportedWarnings.length > 0 && (
                  <p className="text-xs text-amber-300">
                    Notice: {activeGeneration.directorBrief.unsupportedWarnings.join(' · ')}
                  </p>
                )}
            </div>
          )}

          {/* Active Queue Snapshot */}
          <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Active Queue</h3>
              <button
                type="button"
                onClick={() => onNavigate('creations')}
                className="text-xs text-amber-400 hover:text-amber-300"
              >
                Open My Creations →
              </button>
            </div>
            {queue.length === 0 ? (
              <p className="text-xs text-zinc-500">Your generation queue is currently empty.</p>
            ) : (
              <div className="space-y-2">
                {queue.map((q) => (
                  <div
                    key={q.id}
                    className="p-3 rounded-lg bg-[#090A0D] border border-white/5 flex items-center justify-between text-xs"
                  >
                    <span className="text-zinc-200 font-medium">{q.modelId}</span>
                    <span className="text-amber-400 font-mono tabular-nums">
                      {q.status} · #{q.position}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
