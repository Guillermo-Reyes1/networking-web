import Link from 'next/link'
import { notFound } from 'next/navigation'
import { callApi, contactPath } from '@/lib/api'
import type { Contact } from '@/lib/contacts'
import { saveContact } from '../actions'
import { ContactForm } from '../ContactForm'
import { DeleteContactButton } from './DeleteContactButton'

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const result = await callApi<Contact>('GET', contactPath(id))
  if (result.status !== 'ok') notFound()
  const contact = result.data

  return (
    <main className="mx-auto max-w-xl space-y-6 p-4 sm:p-8">
      <Link href="/dashboard" className="text-sm text-blue-600 dark:text-blue-400 hover:underline">
        ← Back to contacts
      </Link>
      <h1 className="break-words text-2xl font-semibold">{contact.name}</h1>
      <ContactForm action={saveContact.bind(null, contact.id)} contact={contact} />
      <DeleteContactButton id={contact.id} name={contact.name} />
    </main>
  )
}
