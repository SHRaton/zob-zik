import { createHmac } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { openForBrowser } from '../player/audio.js';
import { HttpError } from '../types.js';
import { isYouTube } from '../youtube.js';

/**
 * Écoute d'un titre dans le navigateur, pour une seule personne : le salon vocal n'entend rien.
 *
 * Une balise <audio> ne sait pas envoyer la session, et la mettre dans l'adresse l'exposerait. Chacun reçoit donc
 * un laissez-passer (voir realtime.ts) qui n'ouvre que cette porte : il est signé avec une autre clé.
 */
const passKey = createHmac('sha256', config.sessionSecret).update('listen').digest();

export function listenPass(userId: string): string {
  return jwt.sign({}, passKey, { subject: userId, expiresIn: '30d' });
}

function checkPass(pass: string): void {
  try {
    jwt.verify(pass, passKey);
  } catch {
    throw new HttpError(401, 'Laissez-passer refusé : recharge la page.');
  }
}

export const listenRouter = Router();

listenRouter.get('/listen', async (req, res) => {
  const { url, pass } = z.object({ url: z.string().max(2000), pass: z.string() }).parse(req.query);
  checkPass(pass);
  if (!isYouTube(url)) throw new HttpError(400, 'Seuls les titres YouTube peuvent être écoutés dans le navigateur.');

  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  const from = Number(range?.[1] ?? 0);
  const to = range?.[2] ? Number(range[2]) : Infinity;

  const stop = new AbortController();
  res.on('close', () => stop.abort());
  const file = await openForBrowser(url, from, to, stop.signal).catch((err: Error) => {
    if (!stop.signal.aborted) console.warn(`Écoute impossible : ${url} (${err.message})`);
    return null;
  });
  if (stop.signal.aborted) return;
  if (!file) throw new HttpError(502, 'YouTube ne donne pas le son de ce titre.');

  const last = Math.min(to, file.size - 1);
  res.status(range ? 206 : 200).set({
    'Content-Type': file.type,
    'Content-Length': String(last - from + 1),
    'Accept-Ranges': 'bytes',
    ...(range && { 'Content-Range': `bytes ${from}-${last}/${file.size}` }),
  });
  await pipeline(file.stream, res).catch(() => {}); // il a changé de titre, ou fermé la page
});
