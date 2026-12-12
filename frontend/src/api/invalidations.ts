import { QueryClient } from '@tanstack/react-query';

/**
 * Invalidate all queries that depend on GitHub connection state.
 */
export async function invalidateGitHubQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['github'] }),
    queryClient.invalidateQueries({ queryKey: ['repositories'] }),
    queryClient.invalidateQueries({ queryKey: ['repository'] }),
    queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
  ]);
}

/**
 * Invalidate all queries affected by repository, checkpoint, developer, branch, or sync mutations.
 */
export async function invalidateRepositoryQueries(
  queryClient: QueryClient,
  repositoryId?: string,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['repositories'] }),
    queryClient.invalidateQueries({
      queryKey: repositoryId ? ['repository', repositoryId] : ['repository'],
    }),
    queryClient.invalidateQueries({ queryKey: ['activities'] }),
    queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
  ]);
}

/**
 * Invalidate settings and dependent monitoring status queries.
 */
export async function invalidateSettingsQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['settings'] }),
    queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
  ]);
}

/**
 * Invalidate notifications and monitoring status queries.
 */
export async function invalidateNotificationQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    queryClient.invalidateQueries({ queryKey: ['monitoring', 'status'] }),
  ]);
}
