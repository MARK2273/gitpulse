import { Router } from 'express';
import {
  accounts,
  connect,
  disconnect,
  patchAccount,
  profile,
  repositories,
  searchUsers,
} from '../controllers/github.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const githubRouter = Router();

githubRouter.use(requireAuth);
githubRouter.post('/connect', connect);
githubRouter.get('/profile', profile);
githubRouter.get('/accounts', accounts);
githubRouter.post('/accounts', connect);
githubRouter.patch('/accounts/:id', patchAccount);
githubRouter.delete('/accounts/:id', disconnect);
githubRouter.get('/repositories', repositories);
githubRouter.get('/users/search', searchUsers);
githubRouter.delete('/disconnect', disconnect);
