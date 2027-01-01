import Link from 'next/link'
import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { callApi } from '@/lib/api'
import { serverComponentAuthOptions } from '@/lib/auth'
import type { Contact } from '@/lib/contacts'
import { LogoutButton } from './LogoutButton'

type ContactList = { data: Contact[]; pagination: { page: number; total: number; total_pages: number } }

const PRIORITY = {
  hot: { label: 'Hot', className: 'bg-red-100 text-red-800' },
  warm: { label: 'Warm', className: 'bg-amber-100 text-amber-800' },
  cold: { label: 'Cold', className: 'bg-blue-100 text-blue-800' },
}

// Calendar dates parse as UTC midnight, so format in UTC to show the same day everywhere.
const formatDate = (date: string) =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date))

function parsePage(value: string | string[] | undefined) {
  const page = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : 1
  return page >= 1 && Number.isSafeInteger(page) ? page : 1
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>
}) {
  const session = await getServerSession(serverComponentAuthOptions)
  if (!session || session.error) redirect('/login')

  const page = parsePage((await searchParams).page)
  const result = await callApi<ContactList>('GET', `/api/contacts?page=${page}`)
  if (result.status !== 'ok') throw new Error(`Could not load contacts: ${result.status}`)
  const { data: contacts, pagination } = result.data
  if (pagination.total_pages > 0 && page > pagination.total_pages) {
    redirect(`/dashboard?page=${pagination.total_pages}`)
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">Contacts</h1>
          <p className="break-words text-sm text-gray-500 dark:text-gray-400">Signed in as {session.user.email}</p>
        </div>
        <div className="flex items-start gap-2">
          <Link
            href="/dashboard/contacts/new"
            className="whitespace-nowrap rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Add contact
          </Link>
          <LogoutButton />
        </div>
      </header>

      {contacts.length === 0 ? (
        <p className="rounded border p-8 text-center text-sm">
          No contacts yet. Add the first person you meet.
        </p>
      ) : (
        <ul className="divide-y rounded border">
          {contacts.map((contact) => (
            <li key={contact.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
              <div className="min-w-0 max-w-full">
                <Link
                  href={`/dashboard/contacts/${contact.id}`}
                  className="break-words font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {contact.name}
                </Link>
                {(contact.role || contact.company) && (
                  <p className="break-words text-sm text-gray-500 dark:text-gray-400">
                    {[contact.role, contact.company].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 text-sm">
                {contact.follow_up_date && <span>Follow up {formatDate(contact.follow_up_date)}</span>}
                {contact.priority && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${PRIORITY[contact.priority].className}`}
                  >
                    {PRIORITY[contact.priority].label}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {pagination.total_pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={`/dashboard?page=${page - 1}`} className="text-blue-600 dark:text-blue-400 hover:underline">
              ← Previous
            </Link>
          ) : (
            <span />
          )}
          <span>
            Page {page} of {pagination.total_pages}
          </span>
          {page < pagination.total_pages ? (
            <Link href={`/dashboard?page=${page + 1}`} className="text-blue-600 dark:text-blue-400 hover:underline">
              Next →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </main>
  )
}
