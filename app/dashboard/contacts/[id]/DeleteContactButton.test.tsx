/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom'
import { fireEvent, render, screen } from '@testing-library/react'
import { DeleteContactButton } from './DeleteContactButton'

jest.mock('../actions', () => ({ deleteContact: jest.fn() }))

import { deleteContact } from '../actions'

const mockDelete = deleteContact as jest.Mock

function clickDelete(confirmed: boolean) {
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(confirmed)
  render(<DeleteContactButton id="c1" name="Jane" />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete contact' }))
  return confirm
}

beforeEach(() => jest.resetAllMocks())

it('cancel — does not delete', () => {
  expect(clickDelete(false)).toHaveBeenCalledWith('Delete Jane? This cannot be undone.')
  expect(mockDelete).not.toHaveBeenCalled()
})

it('confirm — deletes, and shows a message if that fails', async () => {
  mockDelete.mockResolvedValue('The contact was not deleted.')
  clickDelete(true)
  expect(mockDelete).toHaveBeenCalledWith('c1')
  expect(await screen.findByRole('alert')).toHaveTextContent('The contact was not deleted.')
})

it('request fails — shows a message instead of losing the page', async () => {
  mockDelete.mockRejectedValue(new TypeError('Failed to fetch'))
  clickDelete(true)
  expect(await screen.findByRole('alert')).toHaveTextContent(/Could not reach the server/)
})
