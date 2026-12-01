import { createContext, useContext } from 'react';

export const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);
export const LookupCtx = createContext(null);
export const useLookups = () => useContext(LookupCtx);
