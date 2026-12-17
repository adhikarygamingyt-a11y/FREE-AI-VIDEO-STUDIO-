import { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { AuthModal } from './components/AuthModal';
import { HomePage } from './pages/HomePage';
import { StudioPage } from './pages/StudioPage';
import { CreationsPage } from './pages/CreationsPage';
import { ModelsPage } from './pages/ModelsPage';
import { FreePlanPage } from './pages/FreePlanPage';
import { ProfilePage } from './pages/ProfilePage';
import { AboutPage, ContactPage, PrivacyPage, TermsPage } from './pages/StaticPages';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { ImageStudioPage } from './pages/ImageStudioPage';
import { AudioStudioPage } from './pages/AudioStudioPage';
import { CharacterStudioPage } from './pages/CharacterStudioPage';
import { EducationStudioPage } from './pages/EducationStudioPage';
import { VideoEditorPage } from './pages/VideoEditorPage';
import type { AppRoute, StudioNavigationOptions } from './types/studio';

const ROUTE_PATHS: Record<AppRoute, string> = {
  home: '/',
  studio: '/studio',
  'image-to-video': '/image-to-video',
  'video-to-video': '/video-to-video',
  'image-studio': '/image-studio',
  'audio-studio': '/audio-studio',
  'character-studio': '/character-studio',
  'education-studio': '/education-studio',
  'video-editor': '/video-editor',
  creations: '/creations',
  models: '/models',
  'free-plan': '/free-plan',
  profile: '/profile',
  about: '/about',
  contact: '/contact',
  privacy: '/privacy',
  terms: '/terms',
  admin: '/admin',
};

function resolveRouteFromPath(pathname: string): AppRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  const entry = Object.entries(ROUTE_PATHS).find(([, path]) => path === normalized);
  return (entry?.[0] as AppRoute) || 'home';
}

function StudioShell() {
  const [route, setRoute] = useState<AppRoute>(() =>
    resolveRouteFromPath(typeof window !== 'undefined' ? window.location.pathname : '/')
  );
  const [navOptions, setNavOptions] = useState<StudioNavigationOptions>({});
  const { toastMessage } = useAuth();

  useEffect(() => {
    const onPopState = () => {
      setRoute(resolveRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback(
    (nextRoute: AppRoute, options?: StudioNavigationOptions) => {
      setNavOptions(options ?? {});
      setRoute(nextRoute);
      const nextPath = ROUTE_PATHS[nextRoute] || '/';
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const renderPage = () => {
    switch (route) {
      case 'home':
        return <HomePage onNavigate={navigate} />;
      case 'studio':
        return (
          <StudioPage
            initialMode="text-to-video"
            initialStyle={navOptions.style}
            initialPrompt={navOptions.prompt}
            initialCharacterId={navOptions.characterId}
            initialExtendGenId={navOptions.extendGenId}
            initialWorkflowPreset={navOptions.workflowPreset}
            onNavigate={navigate}
          />
        );
      case 'image-to-video':
        return (
          <StudioPage
            initialMode="image-to-video"
            initialStyle={navOptions.style}
            initialPrompt={navOptions.prompt}
            initialImageUrl={navOptions.imageUrl}
            initialImageName={navOptions.imageName}
            initialCharacterId={navOptions.characterId}
            initialExtendGenId={navOptions.extendGenId}
            initialWorkflowPreset={navOptions.workflowPreset}
            onNavigate={navigate}
          />
        );
      case 'video-to-video':
        return (
          <StudioPage
            initialMode="video-to-video"
            initialStyle={navOptions.style}
            initialPrompt={navOptions.prompt}
            initialCharacterId={navOptions.characterId}
            initialExtendGenId={navOptions.extendGenId}
            initialWorkflowPreset={navOptions.workflowPreset ?? 'ai-edit'}
            onNavigate={navigate}
          />
        );
      case 'image-studio':
        return (
          <ImageStudioPage
            initialPrompt={navOptions.prompt}
            initialStyle={navOptions.imageStyle}
            initialCharacterId={navOptions.characterId}
            onNavigate={navigate}
          />
        );
      case 'audio-studio':
        return <AudioStudioPage />;
      case 'character-studio':
        return <CharacterStudioPage onNavigate={navigate} />;
      case 'education-studio':
        return <EducationStudioPage onNavigate={navigate} />;
      case 'video-editor':
        return <VideoEditorPage initialGenId={navOptions.editorGenId} />;
      case 'creations':
        return <CreationsPage onNavigate={navigate} />;
      case 'models':
        return <ModelsPage onNavigate={navigate} />;
      case 'free-plan':
        return <FreePlanPage onNavigate={navigate} />;
      case 'profile':
        return <ProfilePage />;
      case 'about':
        return <AboutPage />;
      case 'contact':
        return <ContactPage />;
      case 'privacy':
        return <PrivacyPage />;
      case 'terms':
        return <TermsPage />;
      case 'admin':
        return <AdminDashboardPage />;
      default:
        return <HomePage onNavigate={navigate} />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#090A0D] text-zinc-100">
      <Navbar activeRoute={route} onNavigate={navigate} />

      <main className="flex-1">{renderPage()}</main>

      <Footer onNavigate={navigate} />
      <AuthModal />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs font-medium shadow-2xl ${
            toastMessage.tone === 'error'
              ? 'bg-red-950/95 border-red-500/40 text-red-100'
              : toastMessage.tone === 'success'
              ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-100'
              : 'bg-[#151821] border-white/15 text-zinc-100'
          }`}
        >
          {toastMessage.text}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <StudioShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
