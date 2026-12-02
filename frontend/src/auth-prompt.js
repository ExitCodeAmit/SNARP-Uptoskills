import { createContext, useContext } from 'react'

export const AuthPromptContext = createContext({
  openAuthPrompt: () => {},
  closeAuthPrompt: () => {},
})

export function useAuthPrompt() {
  return useContext(AuthPromptContext)
}
