import { useState } from 'react';
import { Check, Cpu, Minus, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute } from '../types/studio';
import {
  formatDurationLabel,
  formatModelStatusLabel,
  formatProviderStatusLabel,
  formatRetryAfterLabel,
  isModelSelectableForGeneration,
} from '../utils/studioLogic';

interface ModelsPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function ModelsPage({ onNavigate }: ModelsPageProps) {
  const { catalog, refreshCatalog, showToast } = useAuth();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefreshProbes = async () => {
    setRefreshing(true);
    try {
      await fetch('/api/providers/refresh', { method: 'POST' });
      await refreshCatalog();
      showToast('Live free GPU provider health checks refreshed.', 'info');
    } catch {
      showToast('Unable to refresh live provider probes right now.', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Free Open-Source AI Video Models
          </h1>
          <p className="text-sm text-zinc-400">
            100% Free-Only Architecture — zero credit cards and zero paid billing APIs. Every model
            and upstream free GPU provider displays its verified real-time health status, cooldown
            timer, and automatic multi-provider fallback priority.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefreshProbes}
            className="px-3.5 py-2.5 rounded-lg border border-white/15 bg-[#12141A] text-zinc-200 font-medium text-xs sm:text-sm hover:bg-white/5 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Checking...' : 'Check Live Status'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="px-4 py-2.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs sm:text-sm hover:bg-amber-400 whitespace-nowrap shrink-0"
          >
            Open Generator
          </button>
        </div>
      </div>

      {/* Capability Comparison Table */}
      <div className="rounded-xl border border-white/10 bg-[#12141A] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-white/10 text-zinc-400 text-xs">
              <th className="py-3.5 px-4 font-medium">Model</th>
              <th className="py-3.5 px-4 font-medium">Access Policy</th>
              <th className="py-3.5 px-4 font-medium">Text-to-Video</th>
              <th className="py-3.5 px-4 font-medium">Image-to-Video</th>
              <th className="py-3.5 px-4 font-medium">Native Max</th>
              <th className="py-3.5 px-4 font-medium">Max Duration</th>
              <th className="py-3.5 px-4 font-medium">Aspect Ratios</th>
              <th className="py-3.5 px-4 font-medium">Live Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {catalog.models.map((model) => {
              const selectable = isModelSelectableForGeneration(model.status);
              const retryLabel = formatRetryAfterLabel(model.retryAfterSeconds);
              return (
                <tr key={model.id} className="hover:bg-white/[0.02]">
                  <td className="py-4 px-4">
                    <p className="font-semibold text-white">{model.name}</p>
                    <p className="text-xs text-zinc-400">{model.family}</p>
                  </td>
                  <td className="py-4 px-4">
                    {model.isFree && !model.requiresBilling ? (
                      <span className="text-xs font-medium text-emerald-400">100% Free</span>
                    ) : (
                      <span className="text-xs font-medium text-red-400">Billing Required</span>
                    )}
                  </td>
                  <td className="py-4 px-4">
                    {model.supportsTextToVideo ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 text-xs">
                        <Check className="w-3.5 h-3.5" /> Supported
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-zinc-500 text-xs">
                        <Minus className="w-3.5 h-3.5" /> No
                      </span>
                    )}
                  </td>
                  <td className="py-4 px-4">
                    {model.supportsImageToVideo ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 text-xs">
                        <Check className="w-3.5 h-3.5" /> Supported
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-zinc-500 text-xs">
                        <Minus className="w-3.5 h-3.5" /> No
                      </span>
                    )}
                  </td>
                  <td className="py-4 px-4 font-mono text-zinc-200 tabular-nums">
                    {model.maxResolution}
                  </td>
                  <td className="py-4 px-4 text-xs text-zinc-300 tabular-nums">
                    {model.nativeClipSeconds
                      ? `${model.nativeClipSeconds}s native · Up to ${formatDurationLabel(model.maxDurationSeconds)}`
                      : formatDurationLabel(model.maxDurationSeconds)}
                  </td>
                  <td className="py-4 px-4 font-mono text-xs text-zinc-300">
                    {model.supportedAspectRatios.join(', ')}
                  </td>
                  <td className="py-4 px-4">
                    <div className="space-y-0.5">
                      <span
                        className={`text-xs font-medium ${
                          selectable
                            ? 'text-emerald-400'
                            : model.status === 'billing_required' ||
                              model.status === 'disabled' ||
                              model.status === 'offline' ||
                              model.status === 'provider_offline'
                            ? 'text-red-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {formatModelStatusLabel(model.status)}
                      </span>
                      {retryLabel && (
                        <p className="text-[11px] font-mono text-zinc-400 tabular-nums">{retryLabel}</p>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Independent Free Provider Health Grid */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Independent Free Provider Failover Chain
            </h2>
            <p className="text-xs text-zinc-400">
              Each open-source model automatically fails over across verified free endpoints without
              restarting your job or switching to paid APIs.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {catalog.providers.map((provider) => {
            const retryLabel = formatRetryAfterLabel(provider.retryAfterSeconds);
            const isHealthy =
              provider.status === 'operational' || provider.status === 'free_quota_available';
            const isOfflineOrBilling =
              provider.status === 'offline' ||
              provider.status === 'provider_offline' ||
              provider.status === 'billing_required' ||
              provider.status === 'disabled';
            return (
              <div
                key={provider.id}
                className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-white">{provider.name}</p>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      isHealthy
                        ? 'text-emerald-400'
                        : isOfflineOrBilling
                        ? 'text-red-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {formatProviderStatusLabel(provider.status)}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">{provider.configHint}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-zinc-500 font-mono">
                  <span>
                    {provider.isFree && !provider.requiresBilling ? '100% Free Tier' : 'Locked Disabled'}
                  </span>
                  {retryLabel ? (
                    <span className="text-amber-300 tabular-nums">{retryLabel}</span>
                  ) : provider.verified ? (
                    <span className="text-emerald-400/80">Health Verified</span>
                  ) : (
                    <span>Checking...</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Detailed Model Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {catalog.models.map((model) => (
          <article
            key={model.id}
            className="rounded-xl border border-white/10 bg-[#12141A] p-6 space-y-3"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-zinc-400">
                  {model.family} · {model.isFree ? 'Free Open-Source' : 'Paid Service Disabled'}
                </p>
                <h2 className="font-display text-lg font-semibold text-white">{model.name}</h2>
              </div>
              <Cpu className="w-5 h-5 text-zinc-500 shrink-0" />
            </div>
            <p className="text-sm text-zinc-300">{model.defaultQualityNotes}</p>
            <div className="text-xs text-zinc-400 space-y-1 pt-2 border-t border-white/10">
              <p>
                <span className="text-zinc-200 font-medium">Duration &amp; Chaining:</span>{' '}
                {model.nativeClipSeconds
                  ? `${model.nativeClipSeconds}s native single pass · Up to ${formatDurationLabel(model.maxDurationSeconds)} multi-scene MP4`
                  : `Up to ${formatDurationLabel(model.maxDurationSeconds)}`}
              </p>
              <p>
                <span className="text-zinc-200 font-medium">Free Quota:</span> {model.quotaInfo}
              </p>
              <p>
                <span className="text-zinc-200 font-medium">Hardware &amp; Limits:</span>{' '}
                {model.limitationsNote}
              </p>
            </div>
          </article>
        ))}
      </div>

      {/* 100% Free GPU & HF_TOKEN Setup Guide */}
      <section className="rounded-2xl border border-white/10 bg-[#12141A] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-emerald-400" />
          <h2 className="font-display text-lg font-semibold text-white">
            100% Free Inference Setup Guide (Zero Credit Card Required)
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-zinc-300 leading-relaxed">
          <div className="space-y-2">
            <p className="font-semibold text-white">
              Option 1: Free Hugging Face Read Token (HF_TOKEN)
            </p>
            <p className="text-zinc-400">
              Public shared IPs on ZeroGPU Spaces share an anonymous daily GPU pool. Create a free
              Hugging Face account (no credit card), generate a Read token at{' '}
              <span className="text-zinc-200 font-mono">huggingface.co/settings/tokens</span>, and
              add <span className="text-amber-400 font-mono">HF_TOKEN</span> in Settings &gt;
              Secrets. Note that adding a token does not bypass upstream Hugging Face rate limits,
              so failed requests still rotate cleanly across backup Spaces.
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-white">
              Option 2: Free Self-Hosted Colab / Kaggle / Local GPU
            </p>
            <p className="text-zinc-400">
              Run Wan 2.1, LTX-Video, HunyuanVideo, or CogVideoX on a free Google Colab T4, Kaggle
              P100, or local GPU server and paste its endpoint URL into{' '}
              <span className="text-amber-400 font-mono">
                LTX_API_URL, WAN_API_URL, HUNYUAN_API_URL, or COGVIDEO_API_URL
              </span>
              . Self-hosted free endpoints are automatically prioritized first.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
