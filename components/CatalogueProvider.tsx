'use client';
import type { ReactNode } from 'react';
import { setCatalogue, type Catalogue } from '@/lib/catalogue';

/** Publishes the server-loaded catalogue to the client-side lookups (byId, getItems…) before children render. */
export default function CatalogueProvider({ catalogue, children }: { catalogue: Catalogue; children: ReactNode }) {
  setCatalogue(catalogue);
  return <>{children}</>;
}
