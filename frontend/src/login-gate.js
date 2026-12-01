import { createContext, useContext } from 'react'

// On public pages, holds a function that asks a guest to log in or sign up (see LoginPrompt.jsx).
// It is null for signed-in users, so components can tell the two apart:
//   const askToLogin = useLoginGate()
//   if (askToLogin) return askToLogin('like')
export const LoginGateContext = createContext(null)

export const useLoginGate = () => useContext(LoginGateContext)
