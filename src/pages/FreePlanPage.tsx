import { CheckCircle2, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute } from '../types/studio';
import { DEFAULT_DURATION_CREDIT_TIERS } from '../utils/studioLogic';

interface FreePlanPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function FreePlanPage({ onNavigate }: FreePlanPageProps) {
  const { catalog, firebaseUser, openAuthModal } = useAuth();
  const { settings } = catalog;
  const tiers =
    settings.durationCreditTiers && settings.durationCreditTiers.length > 0
      ? settings.durationCreditTiers
      : DEFAULT_DURATION_CREDIT_TIERS;
  const hdSurcharge = Math.max(0, settings.cost1080p - settings.cost720p);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-12">
      <div className="space-y-3 max-w-2xl">
        <p className="text-xs font-medium text-amber-400">
          Zero Subscriptions · Zero Credit Cards · 100% Free-Only
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
          Transparent Free Credit System
        </h1>
        <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
          FREE AI VIDEO STUDIO runs exclusively on free open-source inference providers (ZeroGPU
          Spaces, free HF_TOKEN quotas, and self-hosted Colab/Kaggle GPUs). Paid billing APIs
          are permanently disabled, and daily allowances reset automatically every day.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-6 sm:p-8 space-y-5">
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">For All Registered Creators</p>
            <h2 className="font-display text-2xl font-bold text-white">Free Studio Tier</h2>
          </div>
          <p className="font-display text-4xl font-bold text-amber-400 tabular-nums">$0 / month</p>
          <ul className="space-y-3 text-sm text-zinc-300">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span className="tabular-nums">
                <strong>{settings.newUserFreeCredits} free credits</strong> granted on registration
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span className="tabular-nums">
                <strong>+{settings.dailyLoginBonusCredits} daily login bonus</strong> on your first
                visit each day
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span className="tabular-nums">
                Up to <strong>{settings.maxDailyGenerations} queued jobs per day</strong>
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Flexible durations from <strong>1s–60s</strong> short clips up to{' '}
                <strong>20m 50s</strong> multi-scene chained MP4 exports
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Credits are reserved on enqueue, deducted only after a real MP4 is created, and
                100% restored on failure
              </span>
            </li>
          </ul>
          <div className="pt-2">
            {firebaseUser ? (
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="w-full py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
              >
                Start Generating Free Videos
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="w-full py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
              >
                Create Free Account
              </button>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-6 sm:p-8 space-y-5">
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">Live Duration-Based Credit Schedule</p>
            <h2 className="font-display text-2xl font-bold text-white">Generation Costs</h2>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs border-b border-white/10 pb-4">
            {tiers.map((tier) => (
              <div
                key={tier.id}
                className="flex items-center justify-between py-1.5 border-b border-white/5"
              >
                <span className="text-zinc-300">{tier.label}</span>
                <span className="font-mono font-semibold text-amber-400 tabular-nums">
                  {tier.credits} cr
                </span>
              </div>
            ))}
          </div>

          <div className="divide-y divide-white/10 text-sm">
            <div className="py-2.5 flex items-center justify-between">
              <div>
                <p className="font-medium text-white">1080p Full HD Upgrade</p>
                <p className="text-xs text-zinc-400">On models supporting native 1080p</p>
              </div>
              <span className="font-mono font-semibold text-amber-400 tabular-nums">
                +{hdSurcharge} credits
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <div>
                <p className="font-medium text-white">MP4 Download &amp; Playback</p>
                <p className="text-xs text-zinc-400">Direct streaming and file export</p>
              </div>
              <span className="font-mono font-semibold text-emerald-400">Free</span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#090A0D] border border-white/10 flex items-start gap-3 text-xs text-zinc-400">
            <Shield className="w-4 h-4 text-zinc-300 shrink-0 mt-0.5" />
            <span>
              Fair usage rate limiting (5 requests/min) and duplicate submission detection prevent
              accidental credit loss.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
