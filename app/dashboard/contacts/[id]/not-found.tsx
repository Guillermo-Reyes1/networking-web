import Link from 'next/link'

export default function ContactNotFound() {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 sm:p-8">
      <h1 className="text-2xl font-semibold">Contact not found</h1>
      <p className="text-sm">It may have been deleted.</p>
      <Link href="/dashboard" className="text-sm text-blue-600 dark:text-blue-400 hover:underline">
        ← Back to contacts
      </Link>
    </main>
  )
}
