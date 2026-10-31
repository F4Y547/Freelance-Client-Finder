import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const sampleBusinesses = [
  { name: "Spice Garden Restaurant", category: "restaurant", address: "123 Gulshan Avenue", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8712345", website: "https://spicegarden.com", email: "info@spicegarden.com", rating: 4.5, reviewCount: 128, latitude: 23.7925, longitude: 90.4078 },
  { name: "Bloom Beauty Salon", category: "beauty-salon", address: "45 Banani Road 11", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8723456", website: null, email: "bloom@gmail.com", rating: 4.2, reviewCount: 67, latitude: 23.7937, longitude: 90.4024 },
  { name: "TechFlow Solutions", category: "technology-company", address: "78 Uttara Sector 3", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8734567", website: "https://techflow.io", email: "hello@techflow.io", rating: 4.7, reviewCount: 203, latitude: 23.8759, longitude: 90.4013 },
  { name: "Green Valley Gym", category: "gym-fitness", address: "56 Dhanmondi Road 27", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8745678", website: "https://greenvalleygym.com", email: "contact@greenvalleygym.com", rating: 4.0, reviewCount: 89, latitude: 23.7461, longitude: 90.3742 },
  { name: "Sunrise Hotel", category: "hotel", address: "90 Motijheel C/A", city: "Dhaka", country: "Bangladesh", phone: "+880-2-9556789", website: "https://sunrisehotel.com", email: "reservations@sunrisehotel.com", rating: 4.3, reviewCount: 312, latitude: 23.7339, longitude: 90.4218 },
  { name: "Gulshan Dental Clinic", category: "dental-clinic", address: "34 Gulshan 2", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8717890", website: "https://gulshandental.com", email: "info@gulshandental.com", rating: 4.8, reviewCount: 156, latitude: 23.7925, longitude: 90.4117 },
  { name: "Fresh Bites Cafe", category: "coffee-shop", address: "12 Banani 11", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8718901", website: null, email: "freshbites@gmail.com", rating: 4.1, reviewCount: 45, latitude: 23.7937, longitude: 90.4034 },
  { name: "Urban Style Salon", category: "beauty-salon", address: "67 Bairampur", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8719012", website: "https://urbanstyle.com", email: "hello@urbanstyle.com", rating: 4.4, reviewCount: 98, latitude: 23.7509, longitude: 90.3589 },
  { name: "Quick Fix Auto", category: "automotive-shop", address: "89 Tejgaon", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8720123", website: null, email: "quickfix@gmail.com", rating: 3.9, reviewCount: 72, latitude: 23.7589, longitude: 90.3987 },
  { name: "Prestige Law Firm", category: "law-firm", address: "23 Kawran Bazar", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8721234", website: "https://prestigelaw.com", email: "info@prestigelaw.com", rating: 4.6, reviewCount: 134, latitude: 23.7581, longitude: 90.3944 },
  { name: "Bright Education Center", category: "education-center", address: "45 Mirpur Road", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8722345", website: "https://brightedu.com", email: "contact@brightedu.com", rating: 4.3, reviewCount: 211, latitude: 23.7370, longitude: 90.3715 },
  { name: "Harmony Real Estate", category: "real-estate-agency", address: "78 Lalmatia", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8723456", website: "https://harmonyre.com", email: "info@harmonyre.com", rating: 4.1, reviewCount: 87, latitude: 23.7445, longitude: 90.3742 },
  { name: "Metro Healthcare", category: "healthcare-clinic", address: "90 Farmgate", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8724567", website: "https://metrohealth.com", email: "info@metrohealth.com", rating: 4.5, reviewCount: 189, latitude: 23.7578, longitude: 90.3864 },
  { name: "Global Mart", category: "retail-store", address: "34 Elephant Road", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8725678", website: null, email: "globalmart@gmail.com", rating: 3.8, reviewCount: 56, latitude: 23.7345, longitude: 90.3812 },
  { name: "Digital Dreams Agency", category: "technology-company", address: "56 Mohakhali", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8726789", website: "https://digitaldreams.io", email: "hello@digitaldreams.io", rating: 4.9, reviewCount: 267, latitude: 23.7709, longitude: 90.4078 },
  { name: "Riverside Hotel", category: "hotel", address: "12 Sadarghat", city: "Dhaka", country: "Bangladesh", phone: "+880-2-9527890", website: "https://riversidehotel.com", email: "booking@riversidehotel.com", rating: 3.7, reviewCount: 143, latitude: 23.7085, longitude: 90.3873 },
  { name: "Snip & Style", category: "beauty-salon", address: "78 Mohammadpur", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8728901", website: null, email: "snipstyle@gmail.com", rating: 4.0, reviewCount: 34, latitude: 23.7631, longitude: 90.3612 },
  { name: "NexGen IT", category: "technology-company", address: "90 Bashundhara R/A", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8729012", website: "https://nexgenit.com", email: "info@nexgenit.com", rating: 4.6, reviewCount: 178, latitude: 23.8156, longitude: 90.4428 },
  { name: "Prime Accounting", category: "accounting-firm", address: "45 Motijheel", city: "Dhaka", country: "Bangladesh", phone: "+880-2-9530123", website: "https://primeaccounting.com", email: "info@primeaccounting.com", rating: 4.4, reviewCount: 95, latitude: 23.7339, longitude: 90.4200 },
  { name: "Healthy Life Clinic", category: "healthcare-clinic", address: "67 Uttara", city: "Dhaka", country: "Bangladesh", phone: "+880-2-8731234", website: "https://healthylife.com", email: "info@healthylife.com", rating: 4.7, reviewCount: 234, latitude: 23.8759, longitude: 90.3994 },
]

async function main() {
  console.log('Seeding businesses...')

  const provider = await prisma.businessProvider.upsert({
    where: { id: 'demo-provider' },
    update: {},
    create: { id: 'demo-provider', name: 'Demo Data', type: 'CUSTOM' },
  })

  const categories = await prisma.businessCategory.findMany()
  const categoryMap = new Map(categories.map((c) => [c.slug, c.id]))

  for (const biz of sampleBusinesses) {
    const categoryId = categoryMap.get(biz.category)
    if (!categoryId) {
      console.warn(`  Category not found: ${biz.category}, skipping ${biz.name}`)
      continue
    }

    const existing = await prisma.business.findFirst({
      where: { name: biz.name, providerId: provider.id },
    })

    if (existing) {
      console.log(`  Already exists: ${biz.name}`)
      continue
    }

    await prisma.business.create({
      data: {
        providerId: provider.id,
        providerBusinessId: `demo-${biz.name.toLowerCase().replace(/\s+/g, '-')}`,
        name: biz.name,
        categoryId,
        address: biz.address,
        city: biz.city,
        country: biz.country,
        phone: biz.phone,
        website: biz.website,
        email: biz.email,
        rating: biz.rating,
        reviewCount: biz.reviewCount,
        latitude: biz.latitude,
        longitude: biz.longitude,
        retrievedAt: new Date(),
      },
    })
    console.log(`  Created: ${biz.name}`)
  }

  console.log('Business seeding complete!')
}

main()
  .catch((e) => {
    console.error('Seeding failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
