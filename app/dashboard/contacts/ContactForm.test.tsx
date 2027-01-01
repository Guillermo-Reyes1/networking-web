/**
 * @jest-environment jsdom
 */
import { Component, type ReactNode } from 'react'
import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { redirect } from 'next/navigation'
import { ContactForm } from './ContactForm'

const action = jest.fn()

// Stands in for Next's redirect handling, which receives redirects as thrown errors.
class Boundary extends Component<{ children: ReactNode; onError: (digest: string) => void }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  componentDidCatch(error: Error & { digest?: string }) {
    this.props.onError(error.digest ?? '')
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save contact' }))

const typed = { Company: 'Acme', 'Follow-up date': '2026-02-21', Priority: 'hot', Notes: 'Likes Go' }
function type() {
  for (const [label, value] of Object.entries(typed)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  }
}
function expectTyped() {
  for (const [label, value] of Object.entries(typed)) expect(screen.getByLabelText(label)).toHaveValue(value)
}

beforeEach(() => action.mockReset())

it('API rejects a field — shows and focuses the error, and keeps everything typed', async () => {
  action.mockResolvedValue({ values: {}, fields: { name: 'Name is required.' } })
  render(<ContactForm action={action} />)
  type()
  save()

  expect(await screen.findByText('Name is required.')).toBeInTheDocument()
  expect(screen.getByLabelText(/^Name/)).toHaveAccessibleDescription('Name is required.')
  expect(screen.getByLabelText(/^Name/)).toHaveFocus()
  expectTyped()
  expect(Object.fromEntries(action.mock.calls[0][1])).toMatchObject({ company: 'Acme', priority: 'hot' })
})

it('request fails — shows a message and keeps everything typed', async () => {
  action.mockRejectedValue(new TypeError('Failed to fetch'))
  render(<ContactForm action={action} />)
  type()
  save()
  expect(await screen.findByRole('alert')).toHaveTextContent(/Could not reach the server/)
  expectTyped()
})

it('successful save — lets the redirect through instead of reporting a failure', async () => {
  action.mockImplementation(async () => redirect('/dashboard'))
  const caught = jest.fn()
  render(
    <Boundary onError={caught}>
      <ContactForm action={action} />
    </Boundary>
  )
  save()
  await waitFor(() => expect(caught).toHaveBeenCalledWith(expect.stringContaining('NEXT_REDIRECT')))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('fills in an existing contact', async () => {
  action.mockResolvedValue({ values: {}, message: 'This contact no longer exists.' })
  const contact = {
    name: 'Jane', company: null, role: 'CTO', where_met: 'HackNYU', date_met: '2026-02-14',
    follow_up_date: '2026-03-01', priority: 'warm', notes: 'Likes Go',
  }
  render(<ContactForm action={action} contact={contact} />)
  expect(screen.getByLabelText(/^Name/)).toHaveValue('Jane')
  expect(screen.getByLabelText('Priority')).toHaveValue('warm')
  expect(screen.getByLabelText('Date met')).toHaveValue('2026-02-14')
  expect(screen.getByLabelText('Company')).toHaveValue('')
  expect(screen.getByLabelText('Role')).toHaveValue('CTO')
  expect(screen.getByLabelText('Where you met')).toHaveValue('HackNYU')
  expect(screen.getByLabelText('Follow-up date')).toHaveValue('2026-03-01')
  expect(screen.getByLabelText('Notes')).toHaveValue('Likes Go')
  save()
  expect(await screen.findByRole('alert')).toHaveTextContent('This contact no longer exists.')
})

it('disables saving while a save is in progress', async () => {
  let finish: (state: unknown) => void
  action.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  render(<ContactForm action={action} />)
  save()
  expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
  finish!({ values: {} })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save contact' })).toBeEnabled())
})
