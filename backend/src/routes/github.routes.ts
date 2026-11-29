import { Router } from 'express';
import {
  connect,
  disconnect,
  profile,
  repositories,
  searchUsers,
} from '../controllers/github.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const githubRouter = Router();

githubRouter.use(requireAuth);
githubRouter.post('/connect', connect);
githubRouter.get('/profile', profile);
githubRouter.get('/repositories', repositories);
githubRouter.get('/users/search', searchUsers);
githubRouter.delete('/disconnect', disconnect);
