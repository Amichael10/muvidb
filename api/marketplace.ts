import type { VercelRequest, VercelResponse } from '@vercel/node';

export const maxDuration = 60;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { handleMarketplace } = await import('./_lib/marketplace_handler.js');
  return handleMarketplace(req, res);
}
