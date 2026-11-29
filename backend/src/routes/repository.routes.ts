import { Router } from 'express';
import {
  createCheckpoint,
  createDev,
  createRepo,
  deleteCheckpoint,
  deleteDev,
  getBranches,
  getCheckpoint,
  getCheckpointsHistory,
  getDevs,
  getRepo,
  listRepos,
  patchDev,
  patchRepo,
  postRestoreCheckpoint,
  putBranches,
  removeRepo,
} from '../controllers/repository.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const repositoryRouter = Router();

repositoryRouter.use(requireAuth);

repositoryRouter.get('/', listRepos);
repositoryRouter.post('/', createRepo);
repositoryRouter.get('/:id', getRepo);
repositoryRouter.patch('/:id', patchRepo);
repositoryRouter.delete('/:id', removeRepo);

repositoryRouter.get('/:id/developers', getDevs);
repositoryRouter.post('/:id/developers', createDev);
repositoryRouter.patch('/:id/developers/:developerId', patchDev);
repositoryRouter.delete('/:id/developers/:developerId', deleteDev);

repositoryRouter.get('/:id/branches', getBranches);
repositoryRouter.put('/:id/branches', putBranches);

repositoryRouter.post('/:id/checkpoint', createCheckpoint);
repositoryRouter.get('/:id/checkpoint', getCheckpoint);
repositoryRouter.delete('/:id/checkpoint', deleteCheckpoint);
repositoryRouter.get('/:id/checkpoints', getCheckpointsHistory);
repositoryRouter.post('/:id/checkpoint/:checkpointId/restore', postRestoreCheckpoint);
