'use client'
// "use client" — useActionState shows field errors and the pending state without a page reload

import { useActionState } from 'react'
import { saveContact, type ContactFormValues } from './actions'

const inputClass = 'w-full rounded border bg-background px-3 py-2 text-sm'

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

export function ContactForm({ id = null, contact = {} }: { id?: string | null; contact?: ContactFormValues }) {
  const [state, formAction, pending] = useActionState(saveContact.bind(null, id), { values: contact })
  const { values, fields = {}, message } = state
  const text = (name: keyof ContactFormValues) => values[name] ?? ''

  // No `required` or `noValidate`: the API reports a missing name, while the browser still
  // stops half-typed dates, which would otherwise be submitted as empty.
  return (
    <form action={formAction} className="space-y-4">
      <Field name="name" label="Name (required)" error={fields.name}>
        {(props) => (
          <input {...props} defaultValue={text('name')} maxLength={255} aria-required autoFocus={!id} autoComplete="off" />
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
          // React resets the form after an action; a new key makes the select keep its new default.
          <select {...props} key={text('priority')} defaultValue={text('priority')}>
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
