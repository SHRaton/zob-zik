import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { ensureUser, upsertUser, type DiscordUserData } from '../db.js';
import { avatarUrl, HttpError, type UserRef } from '../types.js';

const DISCORD_API = 'https://discord.com/api/v10';

interface SessionPayload {
  sub: string;
  name: string;
  avatar: string | null;
}

export function signSession(user: DiscordUserData): string {
  const payload: SessionPayload = { sub: user.id, name: user.global_name ?? user.username, avatar: user.avatar };
  return jwt.sign(payload, config.sessionSecret, { expiresIn: '30d' });
}

function decodeSession(token: string): SessionPayload {
  try {
    return jwt.verify(token, config.sessionSecret) as SessionPayload;
  } catch {
    throw new HttpError(401, 'Session expirée, reconnecte-toi.');
  }
}

export function verifySession(token: string): UserRef {
  const p = decodeSession(token);
  return { id: p.sub, name: p.name, avatarUrl: avatarUrl(p.sub, p.avatar) };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw new HttpError(401, 'Non connecté.');
  const p = decodeSession(token);
  ensureUser(p.sub, p.name, p.avatar);
  res.locals.user = { id: p.sub, name: p.name, avatarUrl: avatarUrl(p.sub, p.avatar) } satisfies UserRef;
  next();
}

export function currentUser(res: Response): UserRef {
  return res.locals.user as UserRef;
}

function isAllowedRedirect(uri: string): boolean {
  const normalized = uri.replace(/\/+$/, '');
  return config.frontendUrls.includes(normalized);
}

export const authRouter = Router();

authRouter.get('/auth/config', (_req, res) => {
  res.json({ clientId: config.clientId });
});

authRouter.post('/auth/callback', async (req, res) => {
  const body = z.object({ code: z.string().min(1), redirectUri: z.string().url() }).parse(req.body);
  if (!isAllowedRedirect(body.redirectUri)) {
    throw new HttpError(400, `redirect_uri non autorisée : ajoute-la à FRONTEND_URLS (${body.redirectUri}).`);
  }

  const tokenRes = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'authorization_code',
      code: body.code,
      redirect_uri: body.redirectUri,
    }),
  });
  if (!tokenRes.ok) {
    console.warn('Échec OAuth :', tokenRes.status, await tokenRes.text());
    throw new HttpError(401, 'Connexion Discord refusée. Réessaie.');
  }
  const { access_token } = (await tokenRes.json()) as { access_token: string };

  const userRes = await fetch(`${DISCORD_API}/users/@me`, { headers: { Authorization: `Bearer ${access_token}` } });
  if (!userRes.ok) throw new HttpError(502, 'Impossible de récupérer ton profil Discord.');
  const user = (await userRes.json()) as DiscordUserData;

  upsertUser(user);
  res.json({
    token: signSession(user),
    user: { id: user.id, name: user.global_name ?? user.username, avatarUrl: avatarUrl(user.id, user.avatar) },
  });
});
