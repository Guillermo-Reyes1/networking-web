'use client'
// "use client" — event handlers + local state (useState, fetch, signIn) require the browser runtime

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { z } from 'zod'

const schema = z.object({
  email: z.string().email('Invalid email format.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
})

type FieldErrors = { email?: string; password?: string }

// Registration returns a token pair for non-web clients. The web session gets its own pair from
// signIn(), so revoke this one instead of leaving it valid for 30 days. Failure must not block
// sign-in: the account already exists.
async function revokeUnusedTokens(res: Response) {
  try {
    const { access_token, refresh_token } = await res.json()
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sync-Version': '1',
        Authorization: `Bearer ${access_token}`,
      },
      body: JSON.stringify({ refresh_token }),
    })
  } catch {
    // Best effort; the token still expires on its own.
  }
}

export function RegisterForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setFieldErrors({})
    setServerError(null)

    const parsed = schema.safeParse({ email, password })
    if (!parsed.success) {
      const errors: FieldErrors = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FieldErrors
        errors[key] = issue.message
      }
      setFieldErrors(errors)
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Sync-Version': '1' },
        body: JSON.stringify({ email, password }),
      })

      if (res.status === 201) {
        await revokeUnusedTokens(res)
        await signIn('credentials', { email, password, callbackUrl: '/dashboard' })
        return
      }

      const data = await res.json()
      if (res.status === 409) {
        setServerError('An account with this email address already exists.')
      } else if (res.status === 400 && data.error === 'VALIDATION_ERROR') {
        setFieldErrors(data.fields ?? {})
      } else {
        setServerError('Something went wrong. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-full max-w-sm space-y-6">
      <h1 className="text-2xl font-semibold">Create an account</h1>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="block text-sm font-medium mb-1">
            Email
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded border px-3 py-2 text-sm"
            autoComplete="email"
          />
          {fieldErrors.email && (
            <p className="mt-1 text-sm text-red-600 dark:text-red-400">{fieldErrors.email}</p>
          )}
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-medium mb-1">
            Password
          </label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded border px-3 py-2 text-sm"
            autoComplete="new-password"
          />
          {fieldErrors.password && (
            <p className="mt-1 text-sm text-red-600 dark:text-red-400">{fieldErrors.password}</p>
          )}
        </div>

        {serverError && <p className="text-sm text-red-600 dark:text-red-400">{serverError}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="text-center text-sm">
        Already have an account?{' '}
        <Link href="/login" className="text-blue-600 dark:text-blue-400 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  )
}
