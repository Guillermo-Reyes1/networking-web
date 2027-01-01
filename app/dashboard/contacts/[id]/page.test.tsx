/**
 * @jest-environment jsdom
 */
import { render } from '@testing-library/react'
import ContactPage from './page'

jest.mock('@/lib/api', () => ({ callApi: jest.fn(), contactPath: (id: string) => `/api/contacts/${id}` }))
jest.mock('../actions', () => ({ saveContact: jest.fn(), deleteContact: jest.fn() }))
jest.mock('../ContactForm', () => ({ ContactForm: jest.fn(() => null) }))

import { callApi } from '@/lib/api'
import { saveContact } from '../actions'
import { ContactForm } from '../ContactForm'

const mockCall = callApi as jest.Mock
const open = () => ContactPage({ params: Promise.resolve({ id: 'c1' }) })

it('edits the contact it loaded, instead of creating another', async () => {
  const contact = { id: 'c1', name: 'Jane' }
  mockCall.mockResolvedValue({ status: 'ok', data: contact })
  render(await open())
  const props = (ContactForm as jest.Mock).mock.calls[0][0]
  expect(props.contact).toBe(contact)
  props.action('state', 'form')
  expect(saveContact).toHaveBeenCalledWith('c1', 'state', 'form')
})

it('unknown contact — shows the not-found page', async () => {
  mockCall.mockResolvedValue({ status: 'not-found' })
  await expect(open()).rejects.toMatchObject({ digest: expect.stringContaining('404') })
})
