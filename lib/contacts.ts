import type { Contact as ContactRow } from '@prisma/client'
import { z } from 'zod'

// PostgreSQL text cannot store NUL characters or unpaired surrogates.
const text = (error: string | z.core.$ZodErrorMap<z.core.$ZodIssueInvalidType>) =>
  z
    .string({ error })
    .refine((value) => !value.includes('\0') && value.isWellFormed(), 'Contains an invalid character.')
    .trim()

const name = text((issue) => (issue.input == null ? 'Name is required.' : 'Must be text.'))
  .min(1, 'Name is required.')
  .max(255, 'Must be at most 255 characters.')

const optionalText = (max?: number) =>
  (max ? text('Must be text.').max(max, `Must be at most ${max} characters.`) : text('Must be text.'))
    .transform((value) => value || null)
    .nullable()
    .optional()

const DATE_ERROR = 'Must be a valid date in YYYY-MM-DD format.'
const optionalDate = z.iso
  .date(DATE_ERROR)
  .refine((value) => value >= '0001-01-01', DATE_ERROR) // PostgreSQL has no year 0
  .nullable()
  .optional()

export const createContactSchema = z.object({
  name,
  company: optionalText(255),
  role: optionalText(255),
  where_met: optionalText(500),
  date_met: optionalDate,
  follow_up_date: optionalDate,
  notes: optionalText(),
  priority: z.enum(['hot', 'warm', 'cold'], 'Must be one of: hot, warm, cold.').nullable().optional(),
})

export const updateContactSchema = createContactSchema.partial()

const integer = (min: number, max: number, message: string) =>
  z
    .string()
    .regex(/^\d+$/, message)
    .transform(Number)
    .refine((value) => value >= min && value <= max, message)

export const listContactsSchema = z.object({
  page: integer(1, Number.MAX_SAFE_INTEGER, 'Must be 1 or greater.').default(1),
  page_size: integer(1, 100, 'Must be between 1 and 100.').default(20),
})

// Maps API fields to columns. Undefined (key not sent) means "leave unchanged"; null clears.
export function toContactData<T extends z.output<typeof updateContactSchema>>(input: T) {
  const { where_met, date_met, follow_up_date, ...rest } = input
  return {
    ...rest,
    whereMet: where_met,
    dateMet: date_met && new Date(date_met),
    followUpDate: follow_up_date && new Date(follow_up_date),
  }
}

// Date columns are read as UTC midnight, so the UTC date is the stored date in any timezone.
const toDateString = (date: Date | null) => date && date.toISOString().slice(0, 10)

export function serializeContact(row: ContactRow) {
  return {
    id: row.id,
    name: row.name,
    company: row.company,
    role: row.role,
    where_met: row.whereMet,
    date_met: toDateString(row.dateMet),
    follow_up_date: toDateString(row.followUpDate),
    notes: row.notes,
    priority: row.priority,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  }
}

export type Contact = ReturnType<typeof serializeContact>
