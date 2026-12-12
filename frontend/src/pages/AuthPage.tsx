import { FormEvent, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { BrandMark } from '../components/BrandMark';
import { Button } from '../components/ui/Button';
import { NoticeBanner } from '../components/ui/Feedback';
import { Input } from '../components/ui/Input';
import { Panel } from '../components/ui/Panel';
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
    <div className="min-h-screen bg-[var(--color-paper)] flex items-center justify-center p-4">
      <Panel className="w-full max-w-sm p-6 space-y-6 shadow-[var(--shadow-subtle)]">
        <div className="flex items-center gap-2.5">
          <BrandMark className="w-6 h-6 text-[var(--color-ink)]" />
          <div>
            <h1 className="text-lg font-medium text-[var(--color-ink)] leading-none">GitPulse</h1>
            <p className="text-xs text-[var(--color-muted)] mt-1">
              GitHub commit and pull request monitor
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 bg-[var(--color-paper-3)] border border-[var(--color-rule)] p-0.5 rounded-[var(--radius-control)]">
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`h-8 text-xs font-medium rounded-[var(--radius-tag)] transition-[background-color,color] duration-[var(--dur-micro)] cursor-pointer disabled:opacity-50 ${
              mode === 'login'
                ? 'bg-[var(--color-paper-2)] text-[var(--color-ink)] shadow-[var(--shadow-subtle)]'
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
            className={`h-8 text-xs font-medium rounded-[var(--radius-tag)] transition-[background-color,color] duration-[var(--dur-micro)] cursor-pointer disabled:opacity-50 ${
              mode === 'register'
                ? 'bg-[var(--color-paper-2)] text-[var(--color-ink)] shadow-[var(--shadow-subtle)]'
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
                className="block text-xs font-medium text-[var(--color-ink-2)] mb-1.5"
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
              className="block text-xs font-medium text-[var(--color-ink-2)] mb-1.5"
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
              className="block text-xs font-medium text-[var(--color-ink-2)] mb-1.5"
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
      </Panel>
    </div>
  );
}
