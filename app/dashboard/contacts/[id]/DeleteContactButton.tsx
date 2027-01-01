'use client'
// "use client" — asks for confirmation in the browser before a permanent delete

import { useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { deleteContact } from '../actions'

export function DeleteContactButton({ id, name }: { id: string; name: string }) {
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  function handleClick() {
    if (!window.confirm(`Delete ${name}? This cannot be undone.`)) return
    setError('')
    startTransition(async () => {
      let message: string
      try {
        message = await deleteContact(id)
      } catch (error) {
        unstable_rethrow(error) // redirect() after a delete works by throwing
        message =
          'Could not reach the server, so this may not have been deleted. Check your connection, or sign in again in another tab, then try again.'
      }
      startTransition(() => setError(message))
    })
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        className="w-full rounded border border-red-600 px-4 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white dark:hover:text-white disabled:opacity-50"
      >
        {pending ? 'Deleting…' : 'Delete contact'}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  )
}
