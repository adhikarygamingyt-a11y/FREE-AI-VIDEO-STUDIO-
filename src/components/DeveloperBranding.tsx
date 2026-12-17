import { useAuth } from '../contexts/AuthContext';
import { DEVELOPER_BRANDING_TEXT } from '../utils/studioLogic';
import type { BrandingStyle } from '../types/studio';

interface DeveloperBrandingProps {
  variant?: 'footer' | 'hero' | 'auth' | 'about' | 'admin';
  forceShow?: boolean;
  className?: string;
}

export function DeveloperBranding({
  variant = 'footer',
  forceShow = false,
  className = '',
}: DeveloperBrandingProps) {
  const { catalog } = useAuth();
  const { developerBrandingEnabled, developerBrandingStyle } = catalog.settings;

  if (!forceShow && !developerBrandingEnabled) {
    return null;
  }

  const style: BrandingStyle = developerBrandingStyle || 'gradient';

  const textStyleClass =
    style === 'gradient'
      ? 'branding-gradient-text font-semibold tracking-wider'
      : style === 'signature'
      ? 'text-amber-300 font-semibold tracking-widest font-display'
      : 'text-zinc-300 font-medium tracking-wide';

  if (variant === 'hero') {
    return (
      <div className={`inline-flex items-center gap-3 text-xs sm:text-sm ${className}`}>
        <span className="text-zinc-500">Creator Credit</span>
        <span aria-hidden="true" className="text-zinc-600">
          ·
        </span>
        <span className={textStyleClass}>{DEVELOPER_BRANDING_TEXT}</span>
      </div>
    );
  }

  if (variant === 'auth') {
    return (
      <div className={`pt-4 border-t border-white/10 text-center ${className}`}>
        <p className={`text-xs ${textStyleClass}`}>{DEVELOPER_BRANDING_TEXT}</p>
      </div>
    );
  }

  if (variant === 'about') {
    return (
      <div
        className={`rounded-xl border border-white/10 bg-[#12141A] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${className}`}
      >
        <div className="space-y-1">
          <p className="text-xs text-zinc-400">Platform Architecture & Engineering</p>
          <p className={`text-lg sm:text-xl ${textStyleClass}`}>{DEVELOPER_BRANDING_TEXT}</p>
        </div>
        <p className="text-sm text-zinc-400 max-w-md">
          Built with transparent open-source AI video provider adapters, server-enforced free daily
          quotas, and zero hidden subscription walls.
        </p>
      </div>
    );
  }

  if (variant === 'admin') {
    return (
      <div className={`text-xs ${textStyleClass}`}>
        {DEVELOPER_BRANDING_TEXT}
      </div>
    );
  }

  return (
    <div className={`text-xs sm:text-sm ${textStyleClass} ${className}`}>
      {DEVELOPER_BRANDING_TEXT}
    </div>
  );
}
