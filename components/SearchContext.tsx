'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';

type Ctx = { q: string; setQ: (v: string) => void };
const C = createContext<Ctx>({ q: '', setQ: () => {} });
export const useSearch = () => useContext(C);
export function SearchProvider({ children }: { children: ReactNode }) {
  const [q, setQ] = useState('');
  return <C.Provider value={{ q, setQ }}>{children}</C.Provider>;
}
