import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import Extras from '@/components/Extras';
import CatalogueProvider from '@/components/CatalogueProvider';
import { fetchCatalogue } from '@/lib/catalogue-server';
import { siteUrl } from '@/lib/site-url';
import AuthProvider from '@/components/AuthProvider';
import { SearchProvider } from '@/components/SearchContext';
import Tracker from '@/components/Tracker';
import ConsentNotice from '@/components/ConsentNotice';

export async function generateMetadata(): Promise<Metadata> {
  const title = 'HAYUM — Combat Sports Apparel';
  const description = 'HAYUM combat sports apparel: boxing gloves and graphic tees forged in black and gold.';
  return {
    metadataBase: new URL(await siteUrl()),            // lets share-preview image paths below become full addresses
    title: { default: title, template: '%s — HAYUM' },
    description,
    icons: { icon: '/brand_assets/Hayum Logo.png' },
    openGraph: { type: 'website', siteName: 'HAYUM', title, description, locale: 'en_IN', images: [{ url: '/brand_assets/Hayum Logo_2.png' }] },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const catalogue = await fetchCatalogue();
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <CatalogueProvider catalogue={catalogue}>
        <AuthProvider>
        <SearchProvider>
          <Header />
          {children}
          <Footer />
          <Extras />
          <Tracker />
          <ConsentNotice />
        </SearchProvider>
        </AuthProvider>
        </CatalogueProvider>
      </body>
    </html>
  );
}
