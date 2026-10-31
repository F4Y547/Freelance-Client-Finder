import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

async function main() {
  const plans = [
    { name: 'FREE', description: 'Get started with basic features', price: 0, features: '["50 leads/month","Basic scoring","Email templates","CSV export"]' },
    { name: 'PRO', description: 'Advanced features for growing freelancers', price: 29, features: '["Unlimited leads","Advanced scoring","A/B testing","Priority support","API access","Custom templates"]' },
    { name: 'BUSINESS', description: 'Full platform access for teams', price: 79, features: '["Everything in Pro","Team collaboration","Custom integrations","Dedicated support","SLA guarantee","White-label options"]' },
  ]

  for (const plan of plans) {
    await db.billingPlan.upsert({
      where: { name: plan.name },
      update: { price: plan.price, description: plan.description, features: plan.features },
      create: plan,
    })
    console.log(`Upserted plan: ${plan.name}`)
  }

  console.log('Billing plans seeded!')
}

main()
  .catch((e) => {
    console.error('Seeding failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
