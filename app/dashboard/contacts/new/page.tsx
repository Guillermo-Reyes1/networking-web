import Link from 'next/link'
import { saveContact } from '../actions'
import { ContactForm } from '../ContactForm'

export default function NewContactPage() {
  return (
    <main className="mx-auto max-w-xl space-y-6 p-4 sm:p-8">
      <Link href="/dashboard" className="text-sm text-blue-600 dark:text-blue-400 hover:underline">
        ← Back to contacts
      </Link>
      <h1 className="text-2xl font-semibold">Add contact</h1>
      <ContactForm action={saveContact.bind(null, null)} />
    </main>
  )
}
