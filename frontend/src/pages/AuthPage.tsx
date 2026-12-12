import { FormEvent, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { BrandMark, BrandWordmark } from '../components/BrandMark';
import { Button } from '../components/ui/Button';
import { NoticeBanner } from '../components/ui/Feedback';
import { Input } from '../components/ui/Input';
import { User } from '../types';

export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload = mode === 'login' ? { email, password } : { name, email, password };
      const data = await apiRequest<{ user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      queryClient.clear();
      queryClient.setQueryData(['auth', 'me'], { user: data.user });
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen bg-[var(--color-paper)] flex items-center justify-center p-4 overflow-hidden">
      {/* Subtle warm pastel corner accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full bg-[var(--color-mint-tint)] opacity-60 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-24 w-80 h-80 rounded-full bg-[var(--color-accent-soft)] opacity-75 blur-2xl"
      />

      <div className="relative w-full max-w-sm rounded-[24px] bg-[var(--color-paper-2)] border-[1.5px] border-[var(--color-rule)] shadow-[0_4px_0_var(--color-rule)] p-6 sm:p-7 space-y-6">
        <div className="flex items-center gap-3">
          <BrandMark className="w-9 h-9" />
          <div>
            <h1 className="leading-none">
              <BrandWordmark />
            </h1>
            <p className="text-xs font-semibold text-[var(--color-muted)] mt-1.5">
              Commit & pull request checkpoint radar
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 bg-[var(--color-paper-3)] border-[1.5px] border-[var(--color-rule)] p-1 rounded-full gap-1">
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`h-8 text-xs font-bold rounded-full motion-safe:transition-[background-color,color,box-shadow] duration-[var(--dur-micro)] cursor-pointer disabled:opacity-50 ${
              mode === 'login'
                ? 'bg-[var(--color-paper-2)] text-[var(--color-ink)] border border-[var(--color-rule)] shadow-[0_2px_0_var(--color-rule)]'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`h-8 text-xs font-bold rounded-full motion-safe:transition-[background-color,color,box-shadow] duration-[var(--dur-micro)] cursor-pointer disabled:opacity-50 ${
              mode === 'register'
                ? 'bg-[var(--color-paper-2)] text-[var(--color-ink)] border border-[var(--color-rule)] shadow-[0_2px_0_var(--color-rule)]'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            Create account
          </button>
        </div>

        {error && <NoticeBanner tone="error">{error}</NoticeBanner>}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label
                htmlFor="auth-name"
                className="block text-xs font-bold text-[var(--color-ink)] mb-1.5"
              >
                Name
              </label>
              <Input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-bold text-[var(--color-ink)] mb-1.5"
            >
              Email
            </label>
            <Input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-bold text-[var(--color-ink)] mb-1.5"
            >
              Password
            </label>
            <Input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
            />
          </div>

          <Button type="submit" variant="primary" size="lg" disabled={loading} className="w-full">
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}
          </Button>
        </form>
      </div>
    </div>
  );
}
