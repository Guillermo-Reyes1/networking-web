import { redirect } from 'next/navigation'
import { deleteContact, saveContact } from './actions'

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/api', () => ({
  callApi: jest.fn(),
  contactPath: (id: string) => `/api/contacts/${id}`,
}))

import { revalidatePath } from 'next/cache'
import { callApi } from '@/lib/api'

const mockCall = callApi as jest.Mock
const redirectTo = (path: string) =>
  expect.objectContaining({ digest: expect.stringContaining(`;${path};`) })

const empty = {
  name: null, company: null, role: null, where_met: null,
  date_met: null, follow_up_date: null, priority: null, notes: null,
}
function form(values: Record<string, string>) {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

beforeEach(() => {
  jest.resetAllMocks()
  jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => jest.restoreAllMocks())

describe('saveContact', () => {
  it('creates with empty inputs as null and LF line breaks, then goes to a fresh list', async () => {
    mockCall.mockResolvedValue({ status: 'ok' })
    const data = form({ name: 'Jane', company: '', notes: 'a\r\nb', user_id: 'x' })
    await expect(saveContact(null, { values: {} }, data)).rejects.toEqual(redirectTo('/dashboard'))
    expect(mockCall).toHaveBeenCalledWith('POST', '/api/contacts', { ...empty, name: 'Jane', notes: 'a\nb' })
    expect(revalidatePath).toHaveBeenCalledWith('/dashboard', 'layout')
  })

  it('updates when given an ID', async () => {
    mockCall.mockResolvedValue({ status: 'ok' })
    await expect(saveContact('c1', { values: {} }, form({ name: 'Jane' }))).rejects.toEqual(redirectTo('/dashboard'))
    expect(mockCall).toHaveBeenCalledWith('PATCH', '/api/contacts/c1', { ...empty, name: 'Jane' })
  })

  it('validation error — returns field errors and what was typed', async () => {
    mockCall.mockResolvedValue({ status: 'invalid', fields: { name: 'Name is required.' } })
    expect(await saveContact(null, { values: {} }, form({ company: 'Acme' }))).toEqual({
      values: { ...empty, company: 'Acme' },
      fields: { name: 'Name is required.' },
    })
  })

  it.each([
    ['contact is gone', () => mockCall.mockResolvedValue({ status: 'not-found' }), /no longer exists/],
    ['API fails', () => mockCall.mockRejectedValue(new Error('down')), /Nothing was saved/],
  ])('%s — returns a message and what was typed', async (_name, arrange, message) => {
    arrange()
    const state = await saveContact('c1', { values: {} }, form({ name: 'Jane' }))
    expect(state).toEqual({ values: { ...empty, name: 'Jane' }, message: expect.stringMatching(message) })
  })
})

describe('deleteContact', () => {
  it.each(['ok', 'not-found'])('%s — goes to a fresh list', async (status) => {
    mockCall.mockResolvedValue({ status })
    await expect(deleteContact('c1')).rejects.toEqual(redirectTo('/dashboard'))
    expect(mockCall).toHaveBeenCalledWith('DELETE', '/api/contacts/c1')
    expect(revalidatePath).toHaveBeenCalledWith('/dashboard', 'layout')
  })

  it('API fails — returns a message', async () => {
    mockCall.mockRejectedValue(new Error('down'))
    expect(await deleteContact('c1')).toMatch(/not deleted/)
  })
})

it('passes the login redirect through instead of reporting a failure', async () => {
  mockCall.mockImplementation(async () => redirect('/login'))
  await expect(saveContact(null, { values: {} }, form({}))).rejects.toEqual(redirectTo('/login'))
  await expect(deleteContact('c1')).rejects.toEqual(redirectTo('/login'))
})
