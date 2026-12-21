import { connection } from 'next/server';
import { getSignInOptions } from '@/modules/accounts/server';

// Which ways in are on (Google, the e-mailed code) and which captcha to show. Read per request, not at build: the sheet other pages open asks for it when it opens
export const GET = async () => {
  await connection();

  return Response.json(getSignInOptions(), { headers: { 'Cache-Control': 'no-store' } });
};
