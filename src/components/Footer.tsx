import { useAuth } from '../contexts/AuthContext';
import type { AppRoute } from '../types/studio';
import { DeveloperBranding } from './DeveloperBranding';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const { isAdmin } = useAuth();

  return (
    <footer className="border-t border-white/10 bg-[#090A0D] mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-10">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="space-y-3 md:col-span-1">
            <h2 className="font-display text-base font-bold text-white">FREE AI VIDEO STUDIO</h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Multi-modal open-source AI platform for video generation, HD image synthesis,
              trilingual Hindi/Bengali/English narration, lip-sync avatars, and interactive biology
              anatomy education.
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-zinc-200">Studio Suite</h3>
            <ul className="space-y-1.5 text-xs text-zinc-400">
              <li>
                <button type="button" onClick={() => onNavigate('studio')} className="hover:text-white">
                  AI Video Generator (T2V / I2V / V2V)
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('image-studio')} className="hover:text-white">
                  AI Image Generator
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('audio-studio')} className="hover:text-white">
                  Audio, Voice &amp; Subtitles
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('character-studio')} className="hover:text-white">
                  Character &amp; Avatar Studio
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('video-editor')} className="hover:text-white">
                  Timeline Video Editor
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-zinc-200">Education &amp; Infrastructure</h3>
            <ul className="space-y-1.5 text-xs text-zinc-400">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('education-studio')}
                  className="hover:text-white"
                >
                  Human Anatomy &amp; Reproduction
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('creations')} className="hover:text-white">
                  Creator Dashboard
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('models')} className="hover:text-white">
                  AI Models &amp; Quotas
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('free-plan')} className="hover:text-white">
                  100% Free Plan
                </button>
              </li>
              {isAdmin && (
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('admin')}
                    className="text-amber-400 hover:text-amber-300"
                  >
                    Admin Dashboard
                  </button>
                </li>
              )}
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-zinc-200">Company &amp; Legal</h3>
            <ul className="space-y-1.5 text-xs text-zinc-400">
              <li>
                <button type="button" onClick={() => onNavigate('about')} className="hover:text-white">
                  About Us
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('contact')} className="hover:text-white">
                  Contact Us
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-white">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('terms')} className="hover:text-white">
                  Terms and Conditions
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <p className="text-xs text-zinc-500">
            © {new Date().getFullYear()} FREE AI VIDEO STUDIO. All rights reserved.
          </p>
          <DeveloperBranding variant="footer" />
        </div>
      </div>
    </footer>
  );
}
