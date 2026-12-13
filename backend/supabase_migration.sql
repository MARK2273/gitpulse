CREATE TABLE IF NOT EXISTS public.users (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_settings (
  id text PRIMARY KEY,
  user_id text NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  polling_interval_minutes integer NOT NULL DEFAULT 60,
  auto_polling_enabled boolean NOT NULL DEFAULT true,
  monitor_commits boolean NOT NULL DEFAULT true,
  monitor_new_prs boolean NOT NULL DEFAULT true,
  monitor_pr_updates boolean NOT NULL DEFAULT false,
  push_notifications_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.github_integrations (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  label text,
  github_username text NOT NULL,
  display_name text,
  avatar_url text,
  email text,
  encrypted_access_token text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_github_integrations_user_id ON public.github_integrations(user_id);

CREATE TABLE IF NOT EXISTS public.repositories (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  github_integration_id text REFERENCES public.github_integrations(id) ON DELETE SET NULL,
  github_repository_id bigint NOT NULL,
  owner text NOT NULL,
  name text NOT NULL,
  full_name text NOT NULL,
  html_url text NOT NULL,
  default_branch text NOT NULL,
  branch_mode text NOT NULL DEFAULT 'DEFAULT_ONLY',
  is_monitoring_enabled boolean NOT NULL DEFAULT true,
  notify_enabled boolean NOT NULL DEFAULT true,
  last_synced_at timestamptz,
  last_sync_status text NOT NULL DEFAULT 'IDLE',
  last_sync_error text,
  pulls_etag text,
  is_syncing boolean NOT NULL DEFAULT false,
  sync_locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_repo_user_github_id UNIQUE (user_id, github_repository_id)
);
CREATE INDEX IF NOT EXISTS idx_repositories_user_id ON public.repositories(user_id);
CREATE INDEX IF NOT EXISTS idx_repositories_github_integration_id ON public.repositories(github_integration_id);

CREATE TABLE IF NOT EXISTS public.monitored_developers (
  id text PRIMARY KEY,
  repository_id text NOT NULL REFERENCES public.repositories(id) ON DELETE CASCADE,
  github_username text NOT NULL,
  avatar_url text,
  is_enabled boolean NOT NULL DEFAULT true,
  notify_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_dev_repo_username UNIQUE (repository_id, github_username)
);
CREATE INDEX IF NOT EXISTS idx_monitored_developers_repo_id ON public.monitored_developers(repository_id);

CREATE TABLE IF NOT EXISTS public.monitored_branches (
  id text PRIMARY KEY,
  repository_id text NOT NULL REFERENCES public.repositories(id) ON DELETE CASCADE,
  branch_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_branch_repo_name UNIQUE (repository_id, branch_name)
);
CREATE INDEX IF NOT EXISTS idx_monitored_branches_repo_id ON public.monitored_branches(repository_id);

CREATE TABLE IF NOT EXISTS public.checkpoints (
  id text PRIMARY KEY,
  repository_id text NOT NULL REFERENCES public.repositories(id) ON DELETE CASCADE,
  branch_mode text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  cleared_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_checkpoints_repo_id ON public.checkpoints(repository_id);

CREATE TABLE IF NOT EXISTS public.checkpoint_branches (
  id text PRIMARY KEY,
  checkpoint_id text NOT NULL REFERENCES public.checkpoints(id) ON DELETE CASCADE,
  branch_name text NOT NULL,
  latest_commit_sha text NOT NULL,
  CONSTRAINT uq_cp_branch UNIQUE (checkpoint_id, branch_name)
);
CREATE INDEX IF NOT EXISTS idx_checkpoint_branches_cp_id ON public.checkpoint_branches(checkpoint_id);

CREATE TABLE IF NOT EXISTS public.activities (
  id text PRIMARY KEY,
  repository_id text NOT NULL REFERENCES public.repositories(id) ON DELETE CASCADE,
  checkpoint_id text NOT NULL REFERENCES public.checkpoints(id) ON DELETE CASCADE,
  type text NOT NULL,
  external_id text NOT NULL,
  commit_sha text,
  pr_number integer,
  pr_state text,
  pr_head_sha text,
  developer_username text NOT NULL,
  developer_avatar_url text,
  title text NOT NULL,
  description text,
  branch_name text,
  target_branch text,
  github_url text NOT NULL,
  occurred_at timestamptz NOT NULL,
  detected_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_activity_repo_type_ext UNIQUE (repository_id, type, external_id)
);
CREATE INDEX IF NOT EXISTS idx_activities_repo_checkpoint ON public.activities(repository_id, checkpoint_id);
CREATE INDEX IF NOT EXISTS idx_activities_occurred_at ON public.activities(occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  encrypted_subscription_keys text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON public.push_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS public.notifications (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  activity_id text REFERENCES public.activities(id) ON DELETE CASCADE,
  repository_id text REFERENCES public.repositories(id) ON DELETE CASCADE,
  repository_name text NOT NULL,
  developer_username text NOT NULL,
  developer_avatar_url text,
  activity_type text NOT NULL,
  github_url text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  sent_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_notification_user_activity UNIQUE (user_id, activity_id)
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_sent ON public.notifications(user_id, sent_at DESC);

CREATE TABLE IF NOT EXISTS public.polling_logs (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  repository_id text REFERENCES public.repositories(id) ON DELETE SET NULL,
  repository_full_name text,
  trigger_type text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  status text NOT NULL,
  activities_found integer NOT NULL DEFAULT 0,
  error_message text
);
CREATE INDEX IF NOT EXISTS idx_polling_logs_user_started ON public.polling_logs(user_id, started_at DESC);

GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;

ALTER TABLE public.users DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.github_integrations DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.repositories DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitored_developers DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitored_branches DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.checkpoints DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.checkpoint_branches DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.polling_logs DISABLE ROW LEVEL SECURITY;
