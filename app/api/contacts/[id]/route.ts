import { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { authenticate, readJson, validate } from '@/lib/api-request'
import { serializeContact, toContactData, updateContactSchema } from '@/lib/contacts'
import { prisma } from '@/lib/prisma'

type Context = { params: Promise<{ id: string }> }

// Undefined if malformed. IDs are stored in lowercase, but some clients (Swift) send uppercase.
async function contactId({ params }: Context) {
  const { id } = await params
  return z.guid().safeParse(id).success ? id.toLowerCase() : undefined
}

const notFound = () =>
  NextResponse.json({ error: 'NOT_FOUND', message: 'Contact not found.' }, { status: 404 })

export async function GET(request: NextRequest, context: Context) {
  const userId = authenticate(request)
  if (typeof userId !== 'string') return userId
  const id = await contactId(context)
  if (!id) return notFound()

  const contact = await prisma.contact.findUnique({ where: { id, userId } })
  return contact ? NextResponse.json(serializeContact(contact)) : notFound()
}

export async function PATCH(request: NextRequest, context: Context) {
  const userId = authenticate(request)
  if (typeof userId !== 'string') return userId
  const id = await contactId(context)
  if (!id) return notFound()

  const existing = await prisma.contact.findUnique({ where: { id, userId } })
  if (!existing) return notFound()

  const body = validate(updateContactSchema, await readJson(request))
  if ('response' in body) return body.response
  // Nothing to change: skip the write so updated_at stays the same.
  if (Object.values(body.data).every((value) => value === undefined)) {
    return NextResponse.json(serializeContact(existing))
  }

  try {
    const contact = await prisma.contact.update({
      where: { id, userId },
      data: toContactData(body.data),
    })
    return NextResponse.json(serializeContact(contact))
  } catch (error) {
    // Deleted between the lookup and the update.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return notFound()
    }
    throw error
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  const userId = authenticate(request)
  if (typeof userId !== 'string') return userId
  const id = await contactId(context)
  if (!id) return notFound()

  const { count } = await prisma.contact.deleteMany({ where: { id, userId } })
  return count > 0 ? new NextResponse(null, { status: 204 }) : notFound()
}
