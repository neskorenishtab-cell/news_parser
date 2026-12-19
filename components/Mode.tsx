'use client';
import { createContext,useContext } from 'react';
import type { writer } from '@/lib/writer';

type Mode=ReturnType<typeof writer>;
const Context=createContext<Mode>('manual');
const Storage=createContext(false);
export function ModeProvider({mode,storage,children}:{mode:Mode;storage:boolean;children:React.ReactNode}) {
  return <Context.Provider value={mode}><Storage.Provider value={storage}>{children}</Storage.Provider></Context.Provider>;
}
export function useMode() {return useContext(Context);}
export function useStorage() {return useContext(Storage);}
