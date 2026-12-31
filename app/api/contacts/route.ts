import { NextRequest, NextResponse } from 'next/server'
import { authenticate, readJson, validate } from '@/lib/api-request'
import {
  createContactSchema,
  listContactsSchema,
  serializeContact,
  toContactData,
} from '@/lib/contacts'
import { prisma } from '@/lib/prisma'

export async function GET(request: NextRequest) {
  const userId = authenticate(request)
  if (typeof userId !== 'string') return userId

  const query = validate(listContactsSchema, Object.fromEntries(request.nextUrl.searchParams))
  if ('response' in query) return query.response
  const { page, page_size } = query.data

  const where = { userId }
  const total = await prisma.contact.count({ where })
  const skip = (page - 1) * page_size
  // Skipping the query past the end also keeps huge page numbers out of the database.
  const rows =
    skip < total
      ? await prisma.contact.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: page_size,
        })
      : []

  return NextResponse.json({
    data: rows.map(serializeContact),
    pagination: { page, page_size, total, total_pages: Math.ceil(total / page_size) },
  })
}

export async function POST(request: NextRequest) {
  const userId = authenticate(request)
  if (typeof userId !== 'string') return userId

  const body = validate(createContactSchema, await readJson(request))
  if ('response' in body) return body.response

  const contact = await prisma.contact.create({
    data: { ...toContactData(body.data), name: body.data.name, userId },
  })
  return NextResponse.json(serializeContact(contact), { status: 201 })
}
