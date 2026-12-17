import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type {
  AppRoute,
  AspectRatio,
  GeneratedImageRecord,
  ImageStyleId,
  StudioNavigationOptions,
} from '../types/studio';
import { ASPECT_RATIO_OPTIONS, IMAGE_STYLES, OWNER_STATUS_BADGE } from '../utils/studioLogic';

interface ImageStudioPageProps {
  initialPrompt?: string;
  initialStyle?: ImageStyleId;
  initialCharacterId?: string;
  onNavigate: (route: AppRoute, options?: StudioNavigationOptions) => void;
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

export function ImageStudioPage({
  initialPrompt,
  initialStyle,
  initialCharacterId,
  onNavigate,
}: ImageStudioPageProps) {
  const {
    firebaseUser,
    isOwner,
    images,
    characters,
    getIdToken,
    openAuthModal,
    refreshDashboard,
    showToast,
  } = useAuth();

  const [mode, setMode] = useState<'text-to-image' | 'image-to-image'>('text-to-image');
  const [prompt, setPrompt] = useState(initialPrompt ?? '');
  const [style, setStyle] = useState<ImageStyleId>(initialStyle ?? 'realistic-character');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [characterId, setCharacterId] = useState<string>(initialCharacterId ?? '');
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourcePreview, setSourcePreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState<GeneratedImageRecord | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (initialPrompt) setPrompt(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    if (initialStyle) setStyle(initialStyle);
  }, [initialStyle]);

  useEffect(() => {
    if (initialCharacterId) setCharacterId(initialCharacterId);
  }, [initialCharacterId]);

  useEffect(() => {
    if (!activeImage && images.length > 0) {
      setActiveImage(images[0]);
    }
  }, [activeImage, images]);

  const handleFileChange = (file: File | undefined) => {
    setErrorMsg(null);
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setErrorMsg('Please upload a JPG, JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMsg('Reference image exceeds the 10 MB upload limit.');
      return;
    }
    if (sourcePreview) URL.revokeObjectURL(sourcePreview);
    setSourceFile(file);
    setSourcePreview(URL.createObjectURL(file));
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!firebaseUser) {
      openAuthModal('login');
      return;
    }
    if (prompt.trim().length < 5) {
      setErrorMsg('Describe your image with at least 5 characters.');
      return;
    }
    if (mode === 'image-to-image' && !sourceFile) {
      setErrorMsg('Upload a reference image for Image-to-Image transformation.');
      return;
    }

    setSubmitting(true);
    try {
      const token = await getIdToken();
      let res: Response;
      if (mode === 'text-to-image') {
        res = await fetch('/api/images/generate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            mode,
            prompt,
            style,
            aspectRatio,
            characterId: characterId || undefined,
          }),
        });
      } else {
        const form = new FormData();
        form.append('image', sourceFile!);
        form.append('mode', 'image-to-image');
        form.append('prompt', prompt);
        form.append('style', style);
        form.append('aspectRatio', aspectRatio);
        if (characterId) form.append('characterId', characterId);
        res = await fetch('/api/images/generate', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
      }

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        image?: GeneratedImageRecord;
      };
      if (!res.ok || !data.image) {
        setErrorMsg(data.error || `Image generation failed (HTTP ${res.status}).`);
        return;
      }

      setActiveImage(data.image);
      showToast('Free AI image generated and saved to your library.', 'success');
      await refreshDashboard();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error generating image.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/images/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Could not delete image.', 'error');
        return;
      }
      if (activeImage?.id === id) setActiveImage(null);
      showToast('Image deleted from library.', 'info');
      await refreshDashboard();
    } finally {
      setDeletingId(null);
    }
  };

  const sendToVideoStudio = (img: GeneratedImageRecord) => {
    onNavigate('image-to-video', {
      imageUrl: img.imageUrl,
      imageName: `${img.id}.png`,
      prompt: img.prompt,
      characterId: img.characterId,
    });
  };

  const currentStyleMeta = IMAGE_STYLES.find((s) => s.id === style) ?? IMAGE_STYLES[0];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              AI Image Studio
            </h1>
            {isOwner && (
              <span className="text-xs font-mono text-amber-300">{OWNER_STATUS_BADGE}</span>
            )}
          </div>
          <p className="text-sm text-zinc-400">
            Generate photorealistic fictional adult characters, cinematic portraits, fantasy, anime,
            3D renders, and scientific biology anatomy diagrams — 100% free with zero watermarks.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-[#12141A] border border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => setMode('text-to-image')}
            className={`px-3.5 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              mode === 'text-to-image'
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Text-to-Image</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('image-to-image')}
            className={`px-3.5 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              mode === 'image-to-image'
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Image-to-Image</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <form onSubmit={handleGenerate} className="lg:col-span-5 space-y-5" noValidate>
          {mode === 'image-to-image' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-zinc-200">
                Source Image (JPG, PNG, WebP · Max 10 MB)
              </label>
              {sourcePreview ? (
                <div className="relative rounded-xl overflow-hidden border border-white/10 bg-[#12141A]">
                  <img
                    src={sourcePreview}
                    alt="Uploaded Image-to-Image source"
                    className="w-full max-h-52 object-contain bg-black"
                  />
                  <button
                    type="button"
                    aria-label="Clear source image"
                    onClick={() => {
                      if (sourcePreview) URL.revokeObjectURL(sourcePreview);
                      setSourceFile(null);
                      setSourcePreview(null);
                    }}
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-white hover:bg-black"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-[#12141A] p-7 cursor-pointer hover:border-amber-500/60 transition-colors text-center">
                  <Upload className="w-6 h-6 text-amber-400" />
                  <span className="text-sm font-medium text-white">Upload Reference Photo</span>
                  <span className="text-xs text-zinc-400">
                    Transforms pose, lighting, outfit, or artistic style cleanly
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    onChange={(e) => handleFileChange(e.target.files?.[0])}
                    className="sr-only"
                  />
                </label>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="image-prompt" className="text-xs font-semibold text-zinc-200">
                {mode === 'image-to-image' ? 'Transformation Instructions' : 'Image Prompt'}
              </label>
              <span className="text-xs text-zinc-500 tabular-nums">{prompt.length} / 2000</span>
            </div>
            <textarea
              id="image-prompt"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                mode === 'image-to-image'
                  ? 'Convert into cinematic 35mm golden hour film portrait keeping exact facial identity...'
                  : 'Describe subject, attire, pose, lighting, environment, or biology anatomical diagram labels...'
              }
              className="w-full rounded-xl bg-[#12141A] border border-white/10 p-3.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="image-style" className="block text-xs font-semibold text-zinc-200">
              Visual &amp; Scientific Style
            </label>
            <select
              id="image-style"
              value={style}
              onChange={(e) => setStyle(e.target.value as ImageStyleId)}
              className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
            >
              {IMAGE_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-zinc-400">{currentStyleMeta.description}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label htmlFor="image-aspect" className="block text-xs font-semibold text-zinc-200">
                Aspect Ratio
              </label>
              <select
                id="image-aspect"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              >
                {ASPECT_RATIO_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label htmlFor="image-character" className="block text-xs font-semibold text-zinc-200">
                Saved Character Lock
              </label>
              <select
                id="image-character"
                value={characterId}
                onChange={(e) => setCharacterId(e.target.value)}
                className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              >
                <option value="">None (Prompt Only)</option>
                {characters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name} ({ch.gender})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-white/10 bg-[#12141A] p-3.5 text-xs text-zinc-400 space-y-1">
            <p className="font-semibold text-zinc-200">
              Free Inference Engine ·{' '}
              <span className="font-normal text-emerald-400">
                {mode === 'image-to-image'
                  ? 'Qwen-Image-Edit -> FLUX.1-Kontext-dev'
                  : 'FLUX.1-schnell -> FLUX.1-merged'}
              </span>
            </p>
            <p>
              Runs on 100% free open-source ZeroGPU endpoints or optional IMAGE_API_URL. Scientific
              human &amp; reproductive biology plates are supported respectfully.
            </p>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
            <span className="text-xs text-zinc-400">0 credits · Instant HD render</span>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating HD Image...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{firebaseUser ? 'Generate HD Image' : 'Sign In to Generate'}</span>
                </>
              )}
            </button>
          </div>
        </form>

        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl border border-white/10 bg-[#12141A] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Image Canvas Preview</h2>
              {activeImage && (
                <span className="text-xs font-mono text-zinc-400 tabular-nums">
                  {activeImage.modelName} · {activeImage.width}x{activeImage.height} ·{' '}
                  {activeImage.aspectRatio}
                </span>
              )}
            </div>

            <div className="min-h-[360px] bg-[#07080B] flex items-center justify-center p-4">
              {submitting ? (
                <div className="text-center space-y-3">
                  <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
                  <p className="text-sm font-medium text-white">
                    Synthesizing high-resolution image frames...
                  </p>
                </div>
              ) : activeImage && !brokenIds[activeImage.id] ? (
                <img
                  key={activeImage.id}
                  src={activeImage.imageUrl}
                  alt={activeImage.prompt}
                  referrerPolicy="no-referrer"
                  onError={() => setBrokenIds((prev) => ({ ...prev, [activeImage.id]: true }))}
                  className="max-h-[460px] w-auto object-contain rounded-lg"
                />
              ) : (
                <div className="text-center space-y-2 max-w-sm py-12">
                  <ImageIcon className="w-8 h-8 text-zinc-600 mx-auto" />
                  <p className="text-sm font-medium text-zinc-300">No active image selected</p>
                  <p className="text-xs text-zinc-500">
                    Choose a style, describe your scene or anatomical diagram, and generate an HD
                    image above.
                  </p>
                </div>
              )}
            </div>

            {activeImage && (
              <div className="px-5 py-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-zinc-400 truncate max-w-md">{activeImage.prompt}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => sendToVideoStudio(activeImage)}
                    className="px-3 py-1.5 rounded-lg border border-white/15 text-xs font-medium text-zinc-200 hover:bg-white/5 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Film className="w-3.5 h-3.5 text-amber-400" />
                    <span>Animate in Video Studio</span>
                  </button>
                  <a
                    href={activeImage.imageUrl.replace('/stream', '/download')}
                    download
                    className="px-4 py-1.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download HD</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          <section className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Your Generated Image Library</h2>
              <button
                type="button"
                onClick={() => onNavigate('character-studio')}
                className="text-xs text-amber-400 hover:text-amber-300 inline-flex items-center gap-1"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Open Character Studio →</span>
              </button>
            </div>

            {images.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Generated PNG/JPG images and biology textbook plates will appear here.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {images.map((img) => (
                  <div
                    key={img.id}
                    className={`rounded-lg border overflow-hidden bg-[#090A0D] flex flex-col ${
                      activeImage?.id === img.id ? 'border-amber-500' : 'border-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveImage(img)}
                      className="aspect-square bg-black overflow-hidden w-full text-left"
                    >
                      {!brokenIds[img.id] ? (
                        <img
                          src={img.imageUrl}
                          alt={img.prompt}
                          referrerPolicy="no-referrer"
                          onError={() => setBrokenIds((prev) => ({ ...prev, [img.id]: true }))}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center p-2 text-center text-[11px] text-zinc-500">
                          {img.style}
                        </div>
                      )}
                    </button>
                    <div className="p-2.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-zinc-300 truncate">{img.style}</span>
                      <button
                        type="button"
                        disabled={deletingId === img.id}
                        aria-label={`Delete image ${img.id}`}
                        onClick={() => handleDelete(img.id)}
                        className="text-red-300 hover:text-red-200 disabled:opacity-50 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
