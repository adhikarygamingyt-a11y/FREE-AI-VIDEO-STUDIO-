import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Mic,
  Scissors,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute, CinematicStyleId, StudioNavigationOptions } from '../types/studio';
import { DeveloperBranding } from '../components/DeveloperBranding';
import { isModelSelectableForGeneration } from '../utils/studioLogic';

interface HomePageProps {
  onNavigate: (route: AppRoute, options?: StudioNavigationOptions) => void;
}

const SHOWCASE_FRAMES: {
  title: string;
  style: string;
  styleId: CinematicStyleId;
  specs: string;
  image: string;
  description: string;
}[] = [
  {
    title: 'Realistic Cinematic & Facial Detail',
    style: 'Realistic Cinematic',
    styleId: 'realistic-cinematic',
    specs: '35mm Anamorphic · Natural Lighting · 480p / 720p / 1080p',
    image: '/src/assets/images/showcase_realistic_portrait_1797250183083.jpg',
    description:
      'Strict character identity lock, authentic skin texture, and natural eye catchlights without unrelated extra people.',
  },
  {
    title: 'Large-Scale Science Fiction Environments',
    style: 'Science Fiction',
    styleId: 'sci-fi',
    specs: 'IMAX Framing · Atmospheric Depth · Physically Based Mist',
    image: '/src/assets/images/showcase_scifi_horizon_1797250184246.jpg',
    description:
      'Grounded terrain textures, specular reflections, and steady camera dolly tracking controls.',
  },
  {
    title: 'Theatrical Anime & Educational Biology',
    style: 'Anime',
    styleId: 'anime',
    specs: '24fps Cel Lighting · Trilingual Narration · Subtitles',
    image: '/src/assets/images/showcase_anime_train_1797250184495.jpg',
    description:
      'Expressive 2D/3D storytelling paired with Hindi, Bengali, and English voiceover synthesis and BGM balancing.',
  },
  {
    title: 'High-Speed Commercial & Character Reels',
    style: 'Professional Commercial',
    styleId: 'professional-commercial',
    specs: 'Macro Lens · Studio Rim Light · Multi-Track Editor',
    image: '/src/assets/images/showcase_commercial_product_1797250186733.jpg',
    description:
      'Crisp specular highlights and seamless Video Editor transitions across generated scenes and local MP4 clips.',
  },
];

const PLATFORM_MODULES: {
  route: AppRoute;
  title: string;
  subtitle: string;
  icon: typeof Film;
}[] = [
  {
    route: 'studio',
    title: 'AI Video Studio',
    subtitle: 'Text-to-Video, Image-to-Video & Video-to-Video up to 20m 50s with camera & lighting presets.',
    icon: Film,
  },
  {
    route: 'image-studio',
    title: 'AI Image Studio',
    subtitle: 'Text-to-Image & Image-to-Image portraits, anime, 3D renders, and biology textbook illustrations.',
    icon: ImageIcon,
  },
  {
    route: 'audio-studio',
    title: 'Voice, Audio & Subtitles',
    subtitle: 'Hindi, Bengali & English male/female speech synthesis, procedural BGM/SFX, and timed .srt subtitles.',
    icon: Mic,
  },
  {
    route: 'character-studio',
    title: 'Character & Lip-Sync Avatars',
    subtitle: 'Create locked fictional adult characters and generate synchronized talking-avatar MP4 clips.',
    icon: UserCheck,
  },
  {
    route: 'education-studio',
    title: 'Human Anatomy Education',
    subtitle: 'Interactive adult male/female & reproductive systems, cycle curves, fetal stages, and 3D viewer.',
    icon: BookOpen,
  },
  {
    route: 'video-editor',
    title: 'Multi-Track Video Editor',
    subtitle: 'Trim, adjust playback speed, mix voice/BGM audio, burn captions, and export FFmpeg MP4.',
    icon: Scissors,
  },
];

export function HomePage({ onNavigate }: HomePageProps) {
  const { catalog } = useAuth();
  const { settings, models } = catalog;
  const availableModelsCount = models.filter(
    (m) => m.isFree && !m.requiresBilling && isModelSelectableForGeneration(m.status)
  ).length;

  return (
    <div className="space-y-24 pb-12">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 sm:pt-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <DeveloperBranding variant="hero" />

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
              Complete Free AI Video, Image &amp; Audio Studio
            </h1>

            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-xl">
              Create synchronized AI videos, HD character portraits, Hindi/Bengali/English
              voiceovers, talking avatars, and scientific biology animations using free open-source
              infrastructure. Start with{' '}
              <span className="text-white font-semibold tabular-nums">
                {settings.newUserFreeCredits} free credits
              </span>{' '}
              plus{' '}
              <span className="text-white font-semibold tabular-nums">
                +{settings.dailyLoginBonusCredits} daily login credits
              </span>
              .
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="px-6 py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Film className="w-4 h-4" />
                <span>Launch Video Studio</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('image-studio')}
                className="px-5 py-3 rounded-lg border border-white/15 bg-[#12141A] text-white font-medium text-sm hover:bg-white/5 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <ImageIcon className="w-4 h-4 text-zinc-300" />
                <span>Open Image Studio</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 pt-1">
              <span>480p · 720p HD · 1080p Full HD</span>
              <span aria-hidden="true" className="hidden sm:inline text-zinc-600">
                ·
              </span>
              <span>Hindi, Bengali &amp; English Voice + Lip-Sync</span>
              <span aria-hidden="true" className="hidden sm:inline text-zinc-600">
                ·
              </span>
              <span>Human Anatomy Education</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[280px] sm:min-h-[380px] rounded-2xl overflow-hidden border border-white/10 bg-[#12141A]">
              <img
                src="/src/assets/images/hero_cinema_studio_1797250185508.jpg"
                alt="Cinema post-production suite calibrated for AI video generation"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <p className="text-xs text-zinc-300">
                    LTX-Video · Wan 2.1 · CogVideoX-5B · HunyuanVideo · FLUX.1
                  </p>
                  <p className="text-sm font-semibold text-white mt-1">
                    {availableModelsCount > 0
                      ? `${availableModelsCount} free open-source model${availableModelsCount > 1 ? 's' : ''} ready on this server`
                      : 'Modular free adapters ready for ZeroGPU Spaces, HF_TOKEN, or Colab GPU URLs'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('models')}
                  className="text-xs font-medium text-amber-400 hover:text-amber-300 whitespace-nowrap shrink-0"
                >
                  Inspect Model Matrix →
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 4-column studio metrics strip */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-white/10 pt-8">
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">New Account Starter</p>
            <p className="font-display text-2xl font-bold text-white tabular-nums">
              {settings.newUserFreeCredits} Free Credits
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">Daily Login Refresh</p>
            <p className="font-display text-2xl font-bold text-white tabular-nums">
              +{settings.dailyLoginBonusCredits} Credits / Day
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">Audio &amp; Lip-Sync QA</p>
            <p className="font-display text-2xl font-bold text-white">Pre-Publish Audit</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">Failed Job Protection</p>
            <p className="font-display text-2xl font-bold text-emerald-400">100% Refunded</p>
          </div>
        </div>
      </section>

      {/* Six Integrated Studios */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-amber-400">Unified Creative Workspace</p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Six Specialized AI Studios in One Free Platform
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {PLATFORM_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.route}
                type="button"
                onClick={() => onNavigate(mod.route)}
                className="text-left rounded-xl border border-white/10 bg-[#12141A] hover:border-amber-500/50 p-5 space-y-2.5 transition-colors"
              >
                <Icon className="w-5 h-5 text-amber-400" />
                <h3 className="font-display text-base font-semibold text-white">{mod.title}</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">{mod.subtitle}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Capabilities Sequence */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-amber-400">Production Pipeline</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Eighteen Cinematic &amp; Educational Styles
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="text-sm font-medium text-zinc-300 hover:text-white whitespace-nowrap shrink-0"
          >
            Open Video Generator →
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {SHOWCASE_FRAMES.map((frame) => (
            <article
              key={frame.title}
              className="rounded-xl overflow-hidden border border-white/10 bg-[#12141A] flex flex-col"
            >
              <div className="aspect-video bg-[#090A0D] overflow-hidden">
                <img
                  src={frame.image}
                  alt={frame.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 sm:p-6 space-y-2 flex-1 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <p className="text-xs text-zinc-400">{frame.specs}</p>
                  <h3 className="font-display text-lg font-semibold text-white">{frame.title}</h3>
                  <p className="text-sm text-zinc-400 leading-relaxed">{frame.description}</p>
                </div>
                <div className="pt-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('studio', { style: frame.styleId })}
                    className="text-xs font-semibold text-amber-400 hover:text-amber-300"
                  >
                    Generate in {frame.style} →
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Transparent Infrastructure & Guarantees */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Character Accuracy, Synchronized Audio &amp; Transparent QA
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
              Every dialogue prompt runs through strict character-lock enforcement so only the exact
              requested characters appear. Spoken voiceovers in Hindi, Bengali, or English are
              synthesized, mixed with balanced BGM, and verified by FFmpeg audio stream inspection
              before marking any render complete.
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-sm text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Exact character identity lock without random substitutions</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Automatic Hindi, Bengali &amp; English narration + .srt subtitles</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Free fallback chain across Wan 2.1, LTX-Video, CogVideoX &amp; HunyuanVideo</span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>100% Free-Only enforcement with zero credit cards or hidden billing</span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#090A0D] p-6 space-y-4">
            <p className="text-xs text-zinc-400">Start Creating</p>
            <h3 className="font-display text-xl font-semibold text-white">
              Ready to direct your next AI project?
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Explore our video generator, biology anatomy sandbox, character avatar studio, or
              FFmpeg timeline editor in one workspace.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="px-5 py-2.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
              >
                Open Studio
              </button>
              <button
                type="button"
                onClick={() => onNavigate('education-studio')}
                className="px-4 py-2.5 rounded-lg border border-white/15 text-sm text-zinc-200 hover:bg-white/5 transition-colors"
              >
                Explore Biology Studio
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
