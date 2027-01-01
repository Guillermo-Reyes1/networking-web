'use client'
// "use client" — signOut() is a next-auth/react function; click handler requires browser event

import { useState } from 'react'
import { signOut } from 'next-auth/react'
import { logoutAction } from './actions'

export function LogoutButton() {
  const [failed, setFailed] = useState(false)

  async function handleLogout() {
    setFailed(false)
    try {
      // Fails if the session has already ended. Still clear the cookie in that case.
      await logoutAction().catch(() => {})
      await signOut({ callbackUrl: '/login' })
    } catch {
      setFailed(true)
    }
  }

  return (
    <div>
      <button
        onClick={handleLogout}
        className="rounded bg-gray-100 px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-200"
      >
        Sign out
      </button>
      {failed && (
        <p role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">
          Could not sign out. Check your connection.
        </p>
      )}
    </div>
  )
}
