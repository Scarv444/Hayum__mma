import type { NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /* Skip static files and images; run on everything else. */
    '/((?!_next/static|_next/image|favicon.ico|brand_assets|Products|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
