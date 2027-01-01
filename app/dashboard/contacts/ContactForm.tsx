'use client'
// "use client" — shows field errors and the pending state, and keeps typed data if a save fails

import { startTransition, useActionState, useEffect, useRef, useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import type { ContactFormState, ContactFormValues } from './actions'

const inputClass = 
  'w-full rounded border border-gray-400 bg-background px-3 py-2 text-sm aria-[invalid=true]:border-red-600 dark:border-gray-500 dark:aria-[invalid=true]:border-red-400'

type FieldProps = {
  name: keyof ContactFormValues
  label: string
  error?: string
  children: (props: { id: string; name: string; className: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => React.ReactNode
}

function Field({ name, label, error, children }: FieldProps) {
  const errorId = `${name}-error`
  return (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      {children({
        id: name,
        name,
        className: inputClass,
        'aria-invalid': Boolean(error),
        'aria-describedby': error && errorId,
      })}
      {error && (
        <p id={errorId} className="mt-1 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  )
}

const UNREACHABLE =
  'Could not reach the server, so this may not have been saved. Check your connection, or sign in again in another tab, then try again.'
const CHECK_LIST = ' Check your contact list first, so you do not add the same person twice.'

type Props = {
  // Bind the contact ID in the page, not here: binding during render makes React re-render
  // forever on the server when the form is submitted without JavaScript.
  action: (previous: ContactFormState, formData: FormData) => Promise<ContactFormState>
  contact?: ContactFormValues
}

export function ContactForm({ action, contact }: Props) {
  // formAction handles submits made before, or without, JavaScript.
  const [serverState, formAction] = useActionState(action, { values: contact ?? {} })
  const [clientState, setClientState] = useState<ContactFormState>()
  const [pending, startSaving] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)
  const { fields = {}, message } = clientState ?? serverState
  const { values } = serverState

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [clientState, serverState])

  // With JavaScript, call the action directly: a failed request can then be caught, and the
  // inputs are never reset, so nothing typed is lost.
  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    startSaving(async () => {
      let next: ContactFormState
      try {
        next = await action({ values: {} }, formData)
      } catch (error) {
        unstable_rethrow(error) // redirect() after a save works by throwing
        next = { values: {}, message: contact ? UNREACHABLE : UNREACHABLE + CHECK_LIST }
      }
      startTransition(() => setClientState(next))
    })
  }

  const text = (name: keyof ContactFormValues) => values[name] ?? ''

  // No `required` or `noValidate`: the API reports a missing name, while the browser still
  // stops half-typed dates, which would otherwise be submitted as empty.
  return (
    <form ref={formRef} action={formAction} onSubmit={handleSubmit} className="space-y-4">
      <Field name="name" label="Name (required)" error={fields.name}>
        {(props) => (
          <input {...props} defaultValue={text('name')} maxLength={255} aria-required autoFocus={!contact} autoComplete="off" />
        )}
      </Field>
      <Field name="company" label="Company" error={fields.company}>
        {(props) => <input {...props} defaultValue={text('company')} maxLength={255} autoComplete="off" />}
      </Field>
      <Field name="role" label="Role" error={fields.role}>
        {(props) => <input {...props} defaultValue={text('role')} maxLength={255} autoComplete="off" />}
      </Field>
      <Field name="where_met" label="Where you met" error={fields.where_met}>
        {(props) => <input {...props} defaultValue={text('where_met')} maxLength={500} autoComplete="off" />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="date_met" label="Date met" error={fields.date_met}>
          {(props) => <input {...props} type="date" defaultValue={text('date_met')} />}
        </Field>
        <Field name="follow_up_date" label="Follow-up date" error={fields.follow_up_date}>
          {(props) => <input {...props} type="date" defaultValue={text('follow_up_date')} />}
        </Field>
      </div>
      <Field name="priority" label="Priority" error={fields.priority}>
        {(props) => (
          <select {...props} defaultValue={text('priority')}>
            <option value="">None</option>
            <option value="hot">Hot</option>
            <option value="warm">Warm</option>
            <option value="cold">Cold</option>
          </select>
        )}
      </Field>
      <Field name="notes" label="Notes" error={fields.notes}>
        {(props) => <textarea {...props} rows={5} defaultValue={text('notes')} />}
      </Field>

      {message && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {pending ? 'Saving…' : 'Save contact'}
      </button>
    </form>
  )
}
