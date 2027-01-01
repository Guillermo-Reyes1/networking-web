/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ContactForm } from './ContactForm'

const action = jest.fn()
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

it('fills in an existing contact', async () => {
  action.mockResolvedValue({ values: {}, message: 'This contact no longer exists.' })
  render(<ContactForm action={action} contact={{ name: 'Jane', priority: 'warm', date_met: '2026-02-14', company: null }} />)
  expect(screen.getByLabelText(/^Name/)).toHaveValue('Jane')
  expect(screen.getByLabelText('Priority')).toHaveValue('warm')
  expect(screen.getByLabelText('Date met')).toHaveValue('2026-02-14')
  expect(screen.getByLabelText('Company')).toHaveValue('')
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
