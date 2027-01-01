import { redirect } from 'next/navigation'
import { getSessionToken } from './session'

export type FieldErrors = Record<string, string>

type ApiResult<T> =
  | { status: 'ok'; data: T }
  | { status: 'invalid'; fields: FieldErrors }
  | { status: 'not-found' }

// Server-only client for this app's REST API. Keeps the access token out of the browser.
export async function callApi<T = undefined>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown
): Promise<ApiResult<T>> {
  const token = await getSessionToken()
  if (!token) redirect('/login')

  const res = await fetch(new URL(path, process.env.NEXTAUTH_URL ?? 'http://localhost:3000'), {
    method,
    headers: {
      Authorization: `Bearer ${token.accessToken}`,
      'Content-Type': 'application/json',
      'X-Sync-Version': '1',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  })

  if (res.status === 401) redirect('/login')
  if (res.status === 404) return { status: 'not-found' }
  if (res.status === 204) return { status: 'ok', data: undefined as T }
  if (res.ok) return { status: 'ok', data: await res.json() }
  if (res.status === 400) {
    const { error, fields } = await res.json()
    if (error === 'VALIDATION_ERROR') return { status: 'invalid', fields }
  }
  throw new Error(`${method} ${path} failed with status ${res.status}`)
}

export const contactPath = (id: string) => `/api/contacts/${encodeURIComponent(id)}`
