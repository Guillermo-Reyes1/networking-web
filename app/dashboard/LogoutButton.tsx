'use client'
// "use client" — signOut() is a next-auth/react function; click handler requires browser event

import { signOut } from 'next-auth/react'
import { logoutAction } from './actions'

export function LogoutButton() {
  async function handleLogout() {
    await logoutAction()
    await signOut({ callbackUrl: '/login' })
  }

  return (
    <button
      onClick={handleLogout}
      className="rounded bg-gray-100 px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-200"
    >
      Sign out
    </button>
  )
}
