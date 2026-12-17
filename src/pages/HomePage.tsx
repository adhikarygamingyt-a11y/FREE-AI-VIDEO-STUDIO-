import { ArrowRight, CheckCircle2, Film, ImagePlus, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute, CinematicStyleId } from '../types/studio';
import { DeveloperBranding } from '../components/DeveloperBranding';
import { isModelSelectableForGeneration } from '../utils/studioLogic';

interface HomePageProps {
  onNavigate: (route: AppRoute, options?: { style?: CinematicStyleId }) => void;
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
    specs: '35mm Anamorphic · Natural Lighting · 720p / 1080p',
    image: '/src/assets/images/showcase_realistic_portrait_1797250183083.jpg',
    description:
      'Consistent facial skin texture, authentic eye reflections, and subtle natural hand movement under motivated daylight.',
  },
  {
    title: 'Large-Scale Science Fiction Environments',
    style: 'Science Fiction',
    styleId: 'sci-fi',
    specs: 'IMAX Framing · Atmospheric Depth · Physically Based Mist',
    image: '/src/assets/images/showcase_scifi_horizon_1797250184246.jpg',
    description:
      'Grounded terrain textures, specular suit reflections, and steady wide-angle tracking camera motion.',
  },
  {
    title: 'Theatrical Anime Motion',
    style: 'Anime',
    styleId: 'anime',
    specs: '24fps Cel Lighting · Ocean Reflections · Consistent Linework',
    image: '/src/assets/images/showcase_anime_train_1797250184495.jpg',
    description:
      'Hand-painted atmospheric skies and smooth architectural tracking shots across complex coastal environments.',
  },
  {
    title: 'High-Speed Commercial Product',
    style: 'Professional Commercial',
    styleId: 'professional-commercial',
    specs: 'Macro Lens · Studio Rim Light · Fluid Droplet Physics',
    image: '/src/assets/images/showcase_commercial_product_1797250186733.jpg',
    description:
      'Crisp specular highlights on brushed metal and accurate water droplet physics for commercial product reels.',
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
              Cinematic AI Video Generation Without Subscriptions
            </h1>

            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-xl">
              Generate high-craft Text-to-Video and Image-to-Video clips powered by open-source video
              models and compatible free inference APIs. Every user receives{' '}
              <span className="text-white font-semibold tabular-nums">
                {settings.newUserFreeCredits} free credits
              </span>{' '}
              on signup plus{' '}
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
                onClick={() => onNavigate('image-to-video')}
                className="px-5 py-3 rounded-lg border border-white/15 bg-[#12141A] text-white font-medium text-sm hover:bg-white/5 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <ImagePlus className="w-4 h-4 text-zinc-300" />
                <span>Animate an Image</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 pt-1">
              <span>Native 720p HD &amp; 1080p Full HD</span>
              <span aria-hidden="true" className="hidden sm:inline text-zinc-600">
                ·
              </span>
              <span>9:16, 16:9, 1:1 &amp; 4:5 Framing</span>
              <span aria-hidden="true" className="hidden sm:inline text-zinc-600">
                ·
              </span>
              <span>1s–60s Shorts · Up to 20m 50s Multi-Scene MP4</span>
              <span aria-hidden="true" className="hidden sm:inline text-zinc-600">
                ·
              </span>
              <span>100% Credit Refund on Failure</span>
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
                    LTX-Video · Wan 2.1 · CogVideoX-5B · HunyuanVideo (100% Free-Only)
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
            <p className="text-xs text-zinc-400">720p HD / 1080p Full HD</p>
            <p className="font-display text-2xl font-bold text-white tabular-nums">
              from 5 cr (1–5s)
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">Failed Job Protection</p>
            <p className="font-display text-2xl font-bold text-emerald-400">100% Refunded</p>
          </div>
        </div>
      </section>

      {/* Capabilities Sequence */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-amber-400">Production Pipeline</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Twelve Cinematic Styles &amp; Honest Native Resolutions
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
              Transparent Free Infrastructure &amp; Fair Queueing
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
              We never claim unlimited free GPU generation or artificially upscale lower-resolution
              outputs to 1080p. Each model displays its true native resolution, aspect ratios,
              provider configuration status, and daily quota.
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-sm text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Server-validated credit reservation &amp; automatic failure refunds</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Duplicate-request &amp; per-minute rate limit protection</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Free fallback chain across Wan 2.1, LTX-Video, CogVideoX &amp; HunyuanVideo</span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Firebase Authentication &amp; strict Firestore access control</span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#090A0D] p-6 space-y-4">
            <p className="text-xs text-zinc-400">Start Creating</p>
            <h3 className="font-display text-xl font-semibold text-white">
              Ready to render your first AI scene?
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Sign in with Google or email to unlock {settings.newUserFreeCredits} starter credits and
              track your asynchronous queue jobs in real time.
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
                onClick={() => onNavigate('free-plan')}
                className="px-4 py-2.5 rounded-lg border border-white/15 text-sm text-zinc-200 hover:bg-white/5 transition-colors"
              >
                View Free Plan
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
