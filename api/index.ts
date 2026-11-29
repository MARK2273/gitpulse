// @ts-expect-error Compiled during Vercel buildCommand
import { createApp } from '../backend/dist/app.js';

const app = createApp();

export default app;
