import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import AdminNav from './AdminNav';
import './admin.css';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/* Gate for everything under /admin. Anyone who is not a signed-in admin gets the normal "not found" page, so the
   panel's existence is not advertised. This is a convenience layer: the real protection is in the database
   (Row Level Security + the admin-only functions), which refuse non-admins no matter what the browser does. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const role = (data?.claims as { app_metadata?: { role?: string } } | undefined)?.app_metadata?.role;
  if (role !== 'admin') notFound();
  return <><AdminNav />{children}</>;
}
