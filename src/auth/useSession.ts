import { useSyncExternalStore } from 'react'
import { session } from './session'

export function useSession() {
  return useSyncExternalStore(session.subscribe, session.snapshot)
}

export function useCan(permission: string) {
  const { user } = useSession()
  return user?.permissions?.includes(permission) ?? false
}
