/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LogoutButton } from './LogoutButton'

jest.mock('next-auth/react', () => ({ signOut: jest.fn() }))
jest.mock('./actions', () => ({ logoutAction: jest.fn() }))

import { signOut } from 'next-auth/react'
import { logoutAction } from './actions'

const mockSignOut = signOut as jest.Mock
const mockLogout = logoutAction as jest.Mock

beforeEach(() => jest.resetAllMocks())

function click() {
  render(<LogoutButton />)
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
}

it('clears the cookie even if the session has already ended', async () => {
  mockLogout.mockRejectedValue(new Error('unexpected response'))
  click()
  await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith({ callbackUrl: '/login' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('offline — says so', async () => {
  mockLogout.mockRejectedValue(new TypeError('Failed to fetch'))
  mockSignOut.mockRejectedValue(new TypeError('Failed to fetch'))
  click()
  expect(await screen.findByRole('alert')).toHaveTextContent(/Could not sign out/)
})
