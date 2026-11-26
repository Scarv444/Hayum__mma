'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Section switcher shown at the top of every admin page. */
export default function AdminNav() {
  const path = usePathname();
  const items = [
    { href: '/admin', label: 'Orders', on: !path.startsWith('/admin/stock') && !path.startsWith('/admin/reviews') },
    { href: '/admin/stock', label: 'Stock', on: path.startsWith('/admin/stock') },
    { href: '/admin/reviews', label: 'Reviews', on: path.startsWith('/admin/reviews') },
  ];
  return (
    <nav className="adm-nav" aria-label="Admin sections">
      {items.map((i) => <Link key={i.href} href={i.href} className={i.on ? 'on' : ''} aria-current={i.on ? 'page' : undefined}>{i.label}</Link>)}
    </nav>
  );
}
