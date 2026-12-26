import { PrismaClient } from '@prisma/client'

const prismaClientSingleton = () => {
  return new PrismaClient()
}

declare global {
  var prismaGlobal: undefined | ReturnType<typeof prismaClientSingleton>
}

const prisma: ReturnType<typeof prismaClientSingleton> = globalThis.prismaGlobal ?? prismaClientSingleton()

export default prisma

// Re-export PrismaClient and types for use in other packages
export { PrismaClient, Prisma } from '@prisma/client'
export type {
  Merchant,
  PaymentIntent,
  PaymentEvent,
  LedgerAccount,
  LedgerJournal,
  LedgerEntry,
  IdempotencyKey,
  InboundWebhookEvent,
  WebhookDelivery,
  RateLimitEntry,
} from '@prisma/client'
export {
  PaymentStatus,
  PaymentMethod,
  LedgerAccountType,
  JournalType,
  EntryDirection,
} from '@prisma/client'

if (process.env.NODE_ENV !== 'production') globalThis.prismaGlobal = prisma
