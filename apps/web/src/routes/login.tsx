import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Eye, EyeOff, Lock, LogIn, Moon, ShieldAlert, Sprout, Sun } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { AutoAlert } from '@/components/shared/auto-alert';
import { GalaxyParallaxBackground } from '@/components/shared/galaxy-parallax-background';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ShineBorder } from '@/components/ui/shine-border';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { applyThemePreference, readStoredTheme, type ThemePreference } from '@/lib/theme';

export const Route = createFileRoute('/login')({
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('superadmin@pos-sawit.test');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [theme, setTheme] = useState<ThemePreference>('system');
  const [systemDark, setSystemDark] = useState(false);
  const cardTiltRef = useRef<HTMLDivElement>(null);
  const spotlightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTheme(readStoredTheme());
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(media.matches);

    const handleMedia = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'color-scheme') {
        const synced = readStoredTheme();
        setTheme(synced);
        applyThemePreference(synced);
      }
    };

    media.addEventListener('change', handleMedia);
    window.addEventListener('storage', handleStorage);
    return () => {
      media.removeEventListener('change', handleMedia);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const isDark = theme === 'dark' || (theme === 'system' && systemDark);
  const handleToggleTheme = () => {
    const next: ThemePreference = isDark ? 'light' : 'dark';
    setTheme(next);
    applyThemePreference(next);
  };

  const handleCardPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = cardTiltRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const normX = (x / Math.max(1, rect.width) - 0.5) * 2;
    const normY = (y / Math.max(1, rect.height) - 0.5) * 2;

    const rotateY = normX * 4;
    const rotateX = -normY * 4;

    el.style.transition = 'none';
    el.style.transform = `perspective(1100px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`;

    if (spotlightRef.current) {
      spotlightRef.current.style.opacity = '1';
      spotlightRef.current.style.background = `radial-gradient(320px circle at ${x.toFixed(0)}px ${y.toFixed(0)}px, var(--galaxy-spotlight), transparent 65%)`;
    }
  };

  const handleCardPointerLeave = () => {
    const el = cardTiltRef.current;
    if (el) {
      el.style.transition = 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'perspective(1100px) rotateX(0deg) rotateY(0deg)';
    }
    if (spotlightRef.current) {
      spotlightRef.current.style.opacity = '0';
    }
  };

  const handlePasswordKeyEvent = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLockOn(event.getModifierState('CapsLock'));
  };

  const loginMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ user: { id: string; role: string } }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      await queryClient.invalidateQueries({ queryKey: ['auth-me'] });
      await navigate({ to: '/admin' });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Gagal terhubung ke server API. Pastikan server API sedang berjalan.');
      }
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    loginMutation.mutate();
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden p-4">
      <GalaxyParallaxBackground />

      {/* Navigasi Atas Melayang: Kembali ke Beranda & Toggle Tema */}
      <div className="fixed inset-x-0 top-0 z-20 flex items-center justify-between px-4 py-4 sm:px-6">
        <Link
          to="/"
          className="group inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium text-foreground backdrop-blur-md transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-primary/50 hover:text-primary hover:shadow-md motion-reduce:transition-none"
          style={{
            backgroundColor: 'var(--galaxy-card-bg)',
            borderColor: 'var(--galaxy-card-border)',
          }}
        >
          <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" />
          <span>Etalase Publik</span>
        </Link>

        <button
          type="button"
          onClick={handleToggleTheme}
          aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
          title={isDark ? 'Mode Terang' : 'Mode Gelap'}
          className="group inline-flex h-9 w-9 items-center justify-center rounded-full border text-foreground backdrop-blur-md transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-primary/50 hover:text-primary hover:shadow-md active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
          style={{
            backgroundColor: 'var(--galaxy-card-bg)',
            borderColor: 'var(--galaxy-card-border)',
          }}
        >
          {isDark ? (
            <Sun className="h-4 w-4 transition-transform duration-300 group-hover:rotate-45" />
          ) : (
            <Moon className="h-4 w-4 transition-transform duration-300 group-hover:-rotate-12" />
          )}
        </button>
      </div>

      {/* Kontainer Kartu Login 3D Tilt Interaktif */}
      <div
        ref={cardTiltRef}
        onPointerMove={handleCardPointerMove}
        onPointerLeave={handleCardPointerLeave}
        className="relative z-10 w-full max-w-md will-change-transform"
      >
        <Card
          className="relative overflow-hidden rounded-2xl border shadow-2xl shadow-primary/10 backdrop-blur-md"
          style={{
            backgroundColor: 'var(--galaxy-card-bg)',
            borderColor: 'var(--galaxy-card-border)',
          }}
        >
          <ShineBorder
            variant="beam"
            borderWidth={1.5}
            duration={6}
            color="var(--primary)"
            className="opacity-90"
          />
          <ShineBorder
            variant="beam"
            borderWidth={1.5}
            duration={6}
            reverse
            color="var(--success)"
            className="opacity-85"
          />

          <div
            ref={spotlightRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 opacity-0 transition-opacity duration-300"
          />

          <CardHeader className="relative z-10 space-y-2.5 pb-4 pt-7 text-center">
            <div className="mx-auto inline-flex items-center justify-center rounded-2xl border border-border/60 bg-card/80 p-2.5 shadow-sm backdrop-blur-sm transition-transform duration-300 ease-out hover:scale-105 motion-reduce:transition-none">
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Sprout className="h-6 w-6" />
              </div>
            </div>
            <div className="space-y-1">
              <CardTitle className="text-xl font-bold tracking-tight">
                Masuk POS Sawit &amp; Pupuk
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                Portal Operasional <strong className="text-foreground">POS Kasir</strong>,{' '}
                <strong className="text-foreground">Batch Umur &amp; FIFO</strong>, dan{' '}
                <strong className="text-foreground">Auto-Journal</strong>.
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="relative z-10 pb-7">
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg ? (
                <AutoAlert
                  type="error"
                  message={errorMsg}
                  durationMs={0}
                  onClose={() => setErrorMsg(null)}
                />
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="login-email">Email Pengguna</Label>
                <Input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={loginMutation.isPending}
                  placeholder="superadmin@pos-sawit.test"
                  className="bg-background/70 backdrop-blur-xs transition-all duration-200 focus-visible:bg-background"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="login-password">Kata Sandi</Label>
                <div className="relative">
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={handlePasswordKeyEvent}
                    onKeyDown={handlePasswordKeyEvent}
                    disabled={loginMutation.isPending}
                    placeholder="••••••••"
                    className="bg-background/70 pr-9 backdrop-blur-xs transition-all duration-200 focus-visible:bg-background"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    aria-pressed={showPassword}
                    disabled={loginMutation.isPending}
                    className="absolute inset-y-0 right-0 flex items-center px-2.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {capsLockOn ? (
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--warning-fg)]">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
                    Tombol Caps Lock aktif — periksa huruf besar/kecil kata sandi Anda.
                  </p>
                ) : null}
              </div>

              <Button
                type="submit"
                className="group w-full rounded-xl shadow-md shadow-primary/20 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/30 active:translate-y-0 active:scale-[0.99] motion-reduce:transition-none"
                disabled={loginMutation.isPending}
              >
                {loginMutation.isPending ? (
                  <Lock className="animate-pulse" />
                ) : (
                  <LogIn className="transition-transform duration-200 group-hover:translate-x-0.5" />
                )}
                {loginMutation.isPending ? 'Memverifikasi...' : 'Masuk ke Panel Admin'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
