/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ContactForm } from './ContactForm'

jest.mock('./actions', () => ({ saveContact: jest.fn() }))

import { saveContact } from './actions'

const mockSave = saveContact as jest.Mock
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save contact' }))

beforeEach(() => jest.resetAllMocks())

it('keeps everything typed when the API rejects a field', async () => {
  mockSave.mockImplementation(async (_id, _previous, data: FormData) => ({
    values: Object.fromEntries(data),
    fields: { name: 'Name is required.' },
  }))
  render(<ContactForm />)
  const typed = { Company: 'Acme', 'Follow-up date': '2026-02-21', Priority: 'hot', Notes: 'Likes Go' }
  for (const [label, value] of Object.entries(typed)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  }
  save()

  expect(await screen.findByText('Name is required.')).toBeInTheDocument()
  expect(screen.getByLabelText(/^Name/)).toHaveAccessibleDescription('Name is required.')
  for (const [label, value] of Object.entries(typed)) expect(screen.getByLabelText(label)).toHaveValue(value)
  expect(mockSave.mock.calls[0][0]).toBeNull()
})

it('fills in an existing contact and saves it by ID', async () => {
  mockSave.mockResolvedValue({ values: { name: 'Jane' }, message: 'This contact no longer exists.' })
  render(<ContactForm id="c1" contact={{ name: 'Jane', priority: 'warm', date_met: '2026-02-14', company: null }} />)
  expect(screen.getByLabelText(/^Name/)).toHaveValue('Jane')
  expect(screen.getByLabelText('Priority')).toHaveValue('warm')
  expect(screen.getByLabelText('Date met')).toHaveValue('2026-02-14')
  expect(screen.getByLabelText('Company')).toHaveValue('')
  save()
  expect(await screen.findByRole('alert')).toHaveTextContent('This contact no longer exists.')
  expect(mockSave.mock.calls[0][0]).toBe('c1')
})

it('disables saving while a save is in progress', async () => {
  let finish: (state: unknown) => void
  mockSave.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  render(<ContactForm />)
  save()
  expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
  finish!({ values: {} })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save contact' })).toBeEnabled())
})
