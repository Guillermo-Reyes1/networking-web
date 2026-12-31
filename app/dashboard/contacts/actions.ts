'use server'

import { revalidatePath } from 'next/cache'
import { redirect, unstable_rethrow } from 'next/navigation'
import { callApi, contactPath, type FieldErrors } from '@/lib/api'

const FIELDS = [
  'name',
  'company',
  'role',
  'where_met',
  'date_met',
  'follow_up_date',
  'priority',
  'notes',
] as const

export type ContactFormValues = Partial<Record<(typeof FIELDS)[number], string | null>>
export type ContactFormState = { values: ContactFormValues; fields?: FieldErrors; message?: string }

const FAILED = 'Something went wrong. Nothing was saved. Please try again.'

function backToList(): never {
  revalidatePath('/dashboard', 'layout')
  redirect('/dashboard')
}

// Creates a contact when id is null, otherwise updates it. On failure, returns what was typed.
export async function saveContact(
  id: string | null,
  _previous: ContactFormState,
  formData: FormData
): Promise<ContactFormState> {
  const values: ContactFormValues = {}
  for (const field of FIELDS) {
    // Browsers submit line breaks as CRLF; store LF so web and iOS notes match.
    values[field] = String(formData.get(field) ?? '').replace(/\r\n/g, '\n') || null
  }

  let result
  try {
    result = id
      ? await callApi('PATCH', contactPath(id), values)
      : await callApi('POST', '/api/contacts', values)
  } catch (error) {
    unstable_rethrow(error) // redirect() to login works by throwing
    console.error(error)
    return { values, message: FAILED }
  }

  if (result.status === 'invalid') return { values, fields: result.fields }
  if (result.status === 'not-found') return { values, message: 'This contact no longer exists.' }
  backToList()
}

// Returns an error message, or redirects to the list. An already deleted contact counts as done.
export async function deleteContact(id: string): Promise<string> {
  try {
    await callApi('DELETE', contactPath(id))
  } catch (error) {
    unstable_rethrow(error)
    console.error(error)
    return 'Something went wrong. The contact was not deleted.'
  }
  backToList()
}
