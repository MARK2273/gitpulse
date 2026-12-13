import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import webpush from 'web-push';
import { createApp } from '../app.js';
import { githubClient } from '../integrations/github/githubClient.js';
import { store } from '../repositories/store.js';
import { runScheduledPollingCycle } from '../services/polling.service.js';

vi.mock('web-push', () => ({
  default: {
    setVapidDetails: vi.fn(),
    generateVAPIDKeys: vi.fn(() => ({ publicKey: 'test-pub', privateKey: 'test-priv' })),
    sendNotification: vi.fn().mockResolvedValue({ statusCode: 201 }),
  },
}));

describe('GitPulse Backend E2E & Polling Engine', () => {
  const app = createApp();
  let authCookie: string;

  beforeEach(async () => {
    store.resetForTests();
    vi.restoreAllMocks();

    const res = await request(app).post('/api/auth/register').send({
      name: 'Ayush',
      email: 'ayush@example.com',
      password: 'password123',
    });
    expect(res.status).toBe(201);
    const setCookie = res.headers['set-cookie'];
    authCookie = Array.isArray(setCookie) ? setCookie[0].split(';')[0] : '';
  });

  it('rejects unauthenticated requests', async () => {
    const res = await request(app).get('/api/repositories');
    expect(res.status).toBe(401);
  });

  it('validates GitHub PAT, encrypts token at rest, never exposes it, and supports disconnect', async () => {
    vi.spyOn(githubClient, 'validateToken').mockResolvedValue({
      login: 'ayush-dev',
      name: 'Ayush Mehta',
      avatarUrl: 'https://avatars.githubusercontent.com/u/1',
      email: 'ayush@github.com',
    });

    const connectRes = await request(app)
      .post('/api/github/connect')
      .set('Cookie', authCookie)
      .send({ personalAccessToken: 'ghp_secret_token_1234567890' });

    expect(connectRes.status).toBe(200);
    expect(connectRes.body.profile.githubUsername).toBe('ayush-dev');
    expect(JSON.stringify(connectRes.body)).not.toContain('ghp_secret_token_1234567890');

    // Stored encrypted
    const stored = store.data.githubIntegrations[0];
    expect(stored.encryptedAccessToken).not.toContain('ghp_secret_token_1234567890');
    expect(stored.encryptedAccessToken.split(':')).toHaveLength(3);

    const disconnectRes = await request(app)
      .delete('/api/github/disconnect')
      .set('Cookie', authCookie);
    expect(disconnectRes.status).toBe(200);
    expect(store.data.githubIntegrations).toHaveLength(0);
  });

  it('executes full checkpoint, developer filtering, commit/PR detection, dedup, and push notification flow', async () => {
    vi.spyOn(githubClient, 'validateToken').mockResolvedValue({
      login: 'ayush-dev',
      name: 'Ayush',
      avatarUrl: 'https://avatars.githubusercontent.com/u/1',
      email: 'ayush@example.com',
    });

    await request(app)
      .post('/api/github/connect')
      .set('Cookie', authCookie)
      .send({ personalAccessToken: 'ghp_valid_token_1234567890' });

    vi.spyOn(githubClient, 'getRepository').mockResolvedValue({
      id: 101,
      owner: 'company',
      name: 'frontend',
      fullName: 'company/frontend',
      htmlUrl: 'https://github.com/company/frontend',
      defaultBranch: 'main',
      private: true,
      description: 'Frontend app',
      updatedAt: '2026-11-29T00:00:00Z',
    });

    const repoRes = await request(app)
      .post('/api/repositories')
      .set('Cookie', authCookie)
      .send({ fullName: 'company/frontend' });
    expect(repoRes.status).toBe(201);
    const repoId = repoRes.body.repository.id as string;

    // Add developer_one
    vi.spyOn(githubClient, 'getUser').mockResolvedValue({
      login: 'developer_one',
      avatarUrl: 'https://avatars.githubusercontent.com/u/2',
      htmlUrl: 'https://github.com/developer_one',
    });
    const devRes = await request(app)
      .post(`/api/repositories/${repoId}/developers`)
      .set('Cookie', authCookie)
      .send({ githubUsername: 'developer_one' });
    expect(devRes.status).toBe(201);

    // Subscribe to push notifications
    const subRes = await request(app)
      .post('/api/notifications/subscribe')
      .set('Cookie', authCookie)
      .send({
        endpoint: 'https://push.example.com/sub-1',
        keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
      });
    expect(subRes.status).toBe(201);

    // Set Checkpoint at SHA_0
    vi.spyOn(githubClient, 'listBranches').mockResolvedValueOnce([
      { name: 'main', commitSha: 'SHA_0' },
    ]);
    const cpRes = await request(app)
      .post(`/api/repositories/${repoId}/checkpoint`)
      .set('Cookie', authCookie);
    expect(cpRes.status).toBe(201);
    expect(cpRes.body.checkpoint.branches[0].latestCommitSha).toBe('SHA_0');

    const cpTime = new Date(cpRes.body.checkpoint.createdAt).getTime();
    const afterCpIso = new Date(cpTime + 10_000).toISOString();
    const beforeCpIso = new Date(cpTime - 60_000).toISOString();

    // Next hourly poll: main moved to SHA_3; 3 commits by developer_one + 1 by unmonitored_dev + 1 unresolved
    vi.spyOn(githubClient, 'listBranches').mockResolvedValue([
      { name: 'main', commitSha: 'SHA_3' },
    ]);
    vi.spyOn(githubClient, 'listCommitsSinceCheckpoint').mockResolvedValue([
      {
        sha: 'SHA_3',
        message: 'Commit 3',
        authorLogin: 'developer_one',
        committerLogin: 'developer_one',
        authorAvatarUrl: null,
        occurredAt: afterCpIso,
        htmlUrl: 'https://github.com/company/frontend/commit/SHA_3',
      },
      {
        sha: 'SHA_UNMONITORED',
        message: 'Should be ignored',
        authorLogin: 'other_dev',
        committerLogin: 'other_dev',
        authorAvatarUrl: null,
        occurredAt: afterCpIso,
        htmlUrl: 'https://github.com/company/frontend/commit/SHA_UNMONITORED',
      },
      {
        sha: 'SHA_UNRESOLVED',
        message: 'Unresolved author ignored',
        authorLogin: null,
        committerLogin: null,
        authorAvatarUrl: null,
        occurredAt: afterCpIso,
        htmlUrl: 'https://github.com/company/frontend/commit/SHA_UNRESOLVED',
      },
      {
        sha: 'SHA_2',
        message: 'Commit 2',
        authorLogin: 'developer_one',
        committerLogin: 'developer_one',
        authorAvatarUrl: null,
        occurredAt: afterCpIso,
        htmlUrl: 'https://github.com/company/frontend/commit/SHA_2',
      },
      {
        sha: 'SHA_1',
        message: 'Commit 1',
        authorLogin: 'developer_one',
        committerLogin: 'developer_one',
        authorAvatarUrl: null,
        occurredAt: afterCpIso,
        htmlUrl: 'https://github.com/company/frontend/commit/SHA_1',
      },
    ]);

    vi.spyOn(githubClient, 'listPullRequests').mockResolvedValue({
      notModified: false,
      etag: '"etag-1"',
      pulls: [
        {
          number: 124,
          title: 'Implement auth API',
          body: null,
          state: 'open',
          mergedAt: null,
          createdAt: afterCpIso,
          updatedAt: afterCpIso,
          authorLogin: 'developer_one',
          authorAvatarUrl: null,
          headRef: 'feat/auth',
          headSha: 'HEAD_124',
          baseRef: 'main',
          htmlUrl: 'https://github.com/company/frontend/pull/124',
        },
        {
          number: 99,
          title: 'Old PR before checkpoint',
          body: null,
          state: 'open',
          mergedAt: null,
          createdAt: beforeCpIso,
          updatedAt: beforeCpIso,
          authorLogin: 'developer_one',
          authorAvatarUrl: null,
          headRef: 'old',
          headSha: 'HEAD_99',
          baseRef: 'main',
          htmlUrl: 'https://github.com/company/frontend/pull/99',
        },
      ],
    });

    const poll1 = await runScheduledPollingCycle();
    expect(poll1[0].status).toBe('SUCCESS');
    expect(poll1[0].activitiesFound).toBe(4); // 3 commits + 1 new PR

    // Run poll a second time with identical GitHub response -> 0 duplicates
    const poll2 = await runScheduledPollingCycle();
    expect(poll2[0].status).toBe('SUCCESS');
    expect(poll2[0].activitiesFound).toBe(0);

    const actsRes = await request(app).get('/api/activities').set('Cookie', authCookie);
    expect(actsRes.body.activities).toHaveLength(4);

    const notifRes = await request(app).get('/api/notifications').set('Cookie', authCookie);
    expect(notifRes.body.notifications).toHaveLength(4);
    expect(notifRes.body.unreadCount).toBe(4);
    expect(notifRes.body.notifications[0].developerAvatarUrl).toBe(
      'https://avatars.githubusercontent.com/u/2',
    );

    const lastPushCall = vi.mocked(webpush.sendNotification).mock.calls.at(-1);
    const livePayload = JSON.parse(String(lastPushCall?.[1] ?? '{}')) as { icon?: string };
    expect(livePayload.icon).toBe('https://avatars.githubusercontent.com/u/2');

    // Test notification uses default user's connected GitHub avatar
    const testNotifRes = await request(app).post('/api/notifications/test').set('Cookie', authCookie);
    expect(testNotifRes.status).toBe(200);
    expect(testNotifRes.body.notification.developerAvatarUrl).toBe(
      'https://avatars.githubusercontent.com/u/1',
    );
    const testPushCall = vi.mocked(webpush.sendNotification).mock.calls.at(-1);
    const testPayload = JSON.parse(String(testPushCall?.[1] ?? '{}')) as { icon?: string };
    expect(testPayload.icon).toBe('https://avatars.githubusercontent.com/u/1');

    // Update checkpoint -> old activities must not be re-detected
    vi.spyOn(githubClient, 'listBranches').mockResolvedValueOnce([
      { name: 'main', commitSha: 'SHA_3' },
    ]);
    const cp2Res = await request(app)
      .post(`/api/repositories/${repoId}/checkpoint`)
      .set('Cookie', authCookie);
    expect(cp2Res.status).toBe(201);
    expect(cp2Res.body.checkpoint.branches[0].latestCommitSha).toBe('SHA_3');

    const historyRes = await request(app)
      .get(`/api/repositories/${repoId}/checkpoints`)
      .set('Cookie', authCookie);
    expect(historyRes.body.checkpoints).toHaveLength(2);

    // Activities from previous checkpoint must no longer be shown
    const actsAfterCp2Res = await request(app).get('/api/activities').set('Cookie', authCookie);
    expect(actsAfterCp2Res.body.activities).toHaveLength(0);

    const repoActsAfterCp2Res = await request(app)
      .get(`/api/repositories/${repoId}/activities`)
      .set('Cookie', authCookie);
    expect(repoActsAfterCp2Res.body.activities).toHaveLength(0);
  });

  it('cleans up expired (410) push subscriptions automatically', async () => {
    vi.spyOn(githubClient, 'validateToken').mockResolvedValue({
      login: 'ayush-dev',
      name: 'Ayush',
      avatarUrl: 'https://avatars.githubusercontent.com/u/1',
      email: null,
    });
    await request(app)
      .post('/api/github/connect')
      .set('Cookie', authCookie)
      .send({ personalAccessToken: 'ghp_valid_token_1234567890' });

    vi.spyOn(githubClient, 'getRepository').mockResolvedValue({
      id: 102,
      owner: 'company',
      name: 'backend',
      fullName: 'company/backend',
      htmlUrl: 'https://github.com/company/backend',
      defaultBranch: 'main',
      private: true,
      description: null,
      updatedAt: null,
    });
    const repoRes = await request(app)
      .post('/api/repositories')
      .set('Cookie', authCookie)
      .send({ fullName: 'company/backend' });
    const repoId = repoRes.body.repository.id as string;

    vi.spyOn(githubClient, 'getUser').mockResolvedValue({
      login: 'dev_three',
      avatarUrl: 'https://avatars.githubusercontent.com/u/3',
      htmlUrl: 'https://github.com/dev_three',
    });
    await request(app)
      .post(`/api/repositories/${repoId}/developers`)
      .set('Cookie', authCookie)
      .send({ githubUsername: 'dev_three' });

    await request(app)
      .post('/api/notifications/subscribe')
      .set('Cookie', authCookie)
      .send({
        endpoint: 'https://push.example.com/expired',
        keys: { p256dh: 'p', auth: 'a' },
      });

    vi.spyOn(githubClient, 'listBranches').mockResolvedValueOnce([
      { name: 'main', commitSha: 'BASE_SHA' },
    ]);
    const cpRes = await request(app)
      .post(`/api/repositories/${repoId}/checkpoint`)
      .set('Cookie', authCookie);

    const afterIso = new Date(new Date(cpRes.body.checkpoint.createdAt).getTime() + 5000).toISOString();
    vi.spyOn(githubClient, 'listBranches').mockResolvedValueOnce([
      { name: 'main', commitSha: 'NEW_SHA' },
    ]);
    vi.spyOn(githubClient, 'listCommitsSinceCheckpoint').mockResolvedValueOnce([
      {
        sha: 'NEW_SHA',
        message: 'Test commit',
        authorLogin: 'dev_three',
        committerLogin: 'dev_three',
        authorAvatarUrl: null,
        occurredAt: afterIso,
        htmlUrl: 'https://github.com/company/backend/commit/NEW_SHA',
      },
    ]);
    vi.spyOn(githubClient, 'listPullRequests').mockResolvedValueOnce({
      notModified: true,
      etag: null,
      pulls: [],
    });

    vi.mocked(webpush.sendNotification).mockRejectedValueOnce({ statusCode: 410 });

    await runScheduledPollingCycle();
    expect(store.data.pushSubscriptions).toHaveLength(0);
  });

  it('supports multiple GitHub tokens per user, repo linking, per-token polling, and safe removal', async () => {
    vi.spyOn(githubClient, 'validateToken').mockImplementation(async (token: string) => {
      if (token === 'ghp_work_token_1111111111') {
        return {
          login: 'ayush-work',
          name: 'Ayush Work',
          avatarUrl: 'https://avatars.githubusercontent.com/u/10',
          email: 'work@example.com',
        };
      }
      return {
        login: 'ayush-personal',
        name: 'Ayush Personal',
        avatarUrl: 'https://avatars.githubusercontent.com/u/11',
        email: 'personal@example.com',
      };
    });

    const connect1 = await request(app)
      .post('/api/github/accounts')
      .set('Cookie', authCookie)
      .send({ label: 'Work', personalAccessToken: 'ghp_work_token_1111111111' });
    expect(connect1.status).toBe(200);
    expect(connect1.body.account.isDefault).toBe(true);
    expect(connect1.body.accounts).toHaveLength(1);

    const connect2 = await request(app)
      .post('/api/github/accounts')
      .set('Cookie', authCookie)
      .send({ label: 'Personal', personalAccessToken: 'ghp_personal_token_2222222222' });
    expect(connect2.status).toBe(200);
    expect(connect2.body.account.isDefault).toBe(false);
    expect(connect2.body.accounts).toHaveLength(2);

    const workAccId = connect1.body.account.id as string;
    const personalAccId = connect2.body.account.id as string;

    // Auto-detects Personal token when Work token cannot access personal/side-project
    vi.spyOn(githubClient, 'getRepository').mockImplementation(
      async (token: string, owner: string, repo: string) => {
        if (owner === 'work-org' && token === 'ghp_work_token_1111111111') {
          return {
            id: 201,
            owner,
            name: repo,
            fullName: `${owner}/${repo}`,
            htmlUrl: `https://github.com/${owner}/${repo}`,
            defaultBranch: 'main',
            private: true,
            description: null,
            updatedAt: null,
          };
        }
        if (owner === 'personal-dev' && token === 'ghp_personal_token_2222222222') {
          return {
            id: 202,
            owner,
            name: repo,
            fullName: `${owner}/${repo}`,
            htmlUrl: `https://github.com/${owner}/${repo}`,
            defaultBranch: 'main',
            private: true,
            description: null,
            updatedAt: null,
          };
        }
        throw new Error('Not found');
      },
    );

    const workRepoRes = await request(app)
      .post('/api/repositories')
      .set('Cookie', authCookie)
      .send({ fullName: 'work-org/app', githubIntegrationId: workAccId });
    expect(workRepoRes.status).toBe(201);
    expect(workRepoRes.body.repository.githubIntegrationId).toBe(workAccId);
    expect(workRepoRes.body.repository.githubAccount?.label).toBe('Work');

    const personalRepoRes = await request(app)
      .post('/api/repositories')
      .set('Cookie', authCookie)
      .send({ fullName: 'personal-dev/side-project' });
    expect(personalRepoRes.status).toBe(201);
    expect(personalRepoRes.body.repository.githubIntegrationId).toBe(personalAccId);
    expect(personalRepoRes.body.repository.githubAccount?.label).toBe('Personal');

    const listBranchesTokens: Record<string, string> = {};
    vi.spyOn(githubClient, 'listBranches').mockImplementation(
      async (token: string, owner: string) => {
        listBranchesTokens[owner] = token;
        return [{ name: 'main', commitSha: 'SHA_BASE' }];
      },
    );

    await request(app)
      .post(`/api/repositories/${workRepoRes.body.repository.id}/checkpoint`)
      .set('Cookie', authCookie);
    await request(app)
      .post(`/api/repositories/${personalRepoRes.body.repository.id}/checkpoint`)
      .set('Cookie', authCookie);

    expect(listBranchesTokens['work-org']).toBe('ghp_work_token_1111111111');
    expect(listBranchesTokens['personal-dev']).toBe('ghp_personal_token_2222222222');

    // Removing the default Work token preserves the repository row and promotes Personal to default
    const delWorkRes = await request(app)
      .delete(`/api/github/accounts/${workAccId}`)
      .set('Cookie', authCookie);
    expect(delWorkRes.status).toBe(200);
    expect(delWorkRes.body.accounts).toHaveLength(1);
    expect(delWorkRes.body.accounts[0].id).toBe(personalAccId);
    expect(delWorkRes.body.accounts[0].isDefault).toBe(true);

    const reposAfterRes = await request(app).get('/api/repositories').set('Cookie', authCookie);
    expect(reposAfterRes.body.repositories).toHaveLength(2);
    const unlinkedWorkRepo = reposAfterRes.body.repositories.find(
      (r: { id: string }) => r.id === workRepoRes.body.repository.id,
    );
    expect(unlinkedWorkRepo.githubIntegrationId).toBeNull();
  });
});
