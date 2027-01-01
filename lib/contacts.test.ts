import { createContactSchema, serializeContact, toContactData, updateContactSchema } from './contacts'

const errorsFor = (input: unknown) => {
  const result = createContactSchema.safeParse(input)
  return result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [i.path[0], i.message]))
}

describe('contact validation', () => {
  it('trims text and stores blank optional text as null', () => {
    expect(createContactSchema.parse({ name: '  Jane ', company: '  ', role: ' Dev ' })).toEqual({
      name: 'Jane',
      company: null,
      role: 'Dev',
    })
  })

  it.each([undefined, null, '', '   '])('name %j — is required', (name) => {
    expect(errorsFor({ name })).toEqual({ name: 'Name is required.' })
  })

  it('checks length after trimming', () => {
    expect(errorsFor({ name: ` ${'a'.repeat(255)} `, where_met: 'a'.repeat(500) })).toEqual({})
    expect(
      Object.keys(
        errorsFor({
          name: 'a'.repeat(256),
          company: 'a'.repeat(256),
          role: 'a'.repeat(256),
          where_met: 'a'.repeat(501),
        })
      )
    ).toEqual(['name', 'company', 'role', 'where_met'])
  })

  it.each(['2026-02-30', '2026-2-3', '02/03/2026', '2026-02-03T00:00:00Z', '0000-01-01', '', 5])(
    'date %j — is rejected',
    (date) => {
      const message = 'Must be a valid date in YYYY-MM-DD format.'
      expect(errorsFor({ name: 'Jane', date_met: date, follow_up_date: date })).toEqual({
        date_met: message,
        follow_up_date: message,
      })
    }
  )

  it.each(['HOT', '', 1])('priority %j — is rejected', (priority) => {
    expect(errorsFor({ name: 'Jane', priority })).toEqual({
      priority: 'Must be one of: hot, warm, cold.',
    })
  })

  it.each(['a\0b', 'a\ud800b'])('text PostgreSQL cannot store (%j) — is rejected', (notes) => {
    expect(errorsFor({ name: 'Jane', notes })).toEqual({ notes: 'Contains an invalid character.' })
  })
})

describe('partial updates', () => {
  it('keeps missing keys apart from null', () => {
    const data = toContactData(updateContactSchema.parse({ follow_up_date: null, unknown: 1 }))
    expect(data.followUpDate).toBeNull()
    expect(data.dateMet).toBeUndefined()
    expect(data).not.toHaveProperty('unknown')
  })

  it('maps each field to its own column', () => {
    const input = { where_met: 'HackNYU', date_met: '2026-02-14', follow_up_date: '2026-03-01' }
    expect(toContactData(updateContactSchema.parse(input))).toEqual({
      whereMet: 'HackNYU',
      dateMet: new Date('2026-02-14'),
      followUpDate: new Date('2026-03-01'),
    })
  })

  it('does not allow clearing the name', () => {
    expect(updateContactSchema.safeParse({ name: null }).success).toBe(false)
  })
})

it('serializes a row to the contract shape', () => {
  expect(
    serializeContact({
      id: 'c1',
      userId: 'u1',
      name: 'Jane',
      company: null,
      role: null,
      whereMet: 'HackNYU',
      dateMet: new Date('2026-02-14T00:00:00Z'),
      followUpDate: null,
      notes: null,
      priority: 'hot',
      createdAt: new Date('2026-02-14T18:30:00Z'),
      updatedAt: new Date('2026-02-15T18:30:00Z'),
    })
  ).toEqual({
    id: 'c1',
    name: 'Jane',
    company: null,
    role: null,
    where_met: 'HackNYU',
    date_met: '2026-02-14',
    follow_up_date: null,
    notes: null,
    priority: 'hot',
    created_at: '2026-02-14T18:30:00.000Z',
    updated_at: '2026-02-15T18:30:00.000Z',
  })
})
