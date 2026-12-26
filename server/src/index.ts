import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer } from 'node:http';
import { ZodError } from 'zod';
import { authRouter } from './api/auth.js';
import { listenRouter } from './api/listen.js';
import { apiRouter } from './api/routes.js';
import { config } from './config.js';
import { client } from './discord/bot.js';
import { attachRealtime } from './realtime.js';
import { HttpError } from './types.js';

const app = express();
app.set('trust proxy', 1);
app.use(cors({ origin: config.frontendOrigins }));
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, bot: client.isReady() ? client.user.tag : null });
});
app.use('/api', authRouter);
app.use('/api', listenRouter);
app.use('/api', apiRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Route introuvable.' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
  } else if (err instanceof ZodError) {
    res.status(400).json({ error: 'Requête invalide.', details: err.issues });
  } else {
    console.error(err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur interne.' });
  }
});

const server = createServer(app);
attachRealtime(server);

await client.login(config.botToken);
server.listen(config.port, () => {
  console.log(`🌐 API sur http://localhost:${config.port} — frontends autorisés : ${config.frontendUrls.join(', ')}`);
});

const shutdown = () => {
  client.destroy();
  server.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
