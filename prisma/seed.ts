import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const skills = [
  { name: 'Web Development', category: 'Development', synonyms: JSON.stringify(['website', 'web dev', 'frontend']) },
  { name: 'WordPress', category: 'Development', synonyms: JSON.stringify(['wp', 'cms']) },
  { name: 'React', category: 'Development', synonyms: JSON.stringify(['reactjs', 'react.js']) },
  { name: 'Next.js', category: 'Development', synonyms: JSON.stringify(['nextjs', 'next']) },
  { name: 'Node.js', category: 'Development', synonyms: JSON.stringify(['node', 'nodejs']) },
  { name: 'PHP', category: 'Development', synonyms: JSON.stringify(['php']) },
  { name: 'Laravel', category: 'Development', synonyms: JSON.stringify(['laravel']) },
  { name: 'Shopify', category: 'Development', synonyms: JSON.stringify(['ecommerce']) },
  { name: 'WooCommerce', category: 'Development', synonyms: JSON.stringify(['woo']) },
  { name: 'Python', category: 'Development', synonyms: JSON.stringify(['python']) },
  { name: 'UI Design', category: 'Design', synonyms: JSON.stringify(['user interface', 'ui']) },
  { name: 'UX Design', category: 'Design', synonyms: JSON.stringify(['user experience', 'ux']) },
  { name: 'Figma', category: 'Design', synonyms: JSON.stringify(['figma']) },
  { name: 'Adobe XD', category: 'Design', synonyms: JSON.stringify(['xd']) },
  { name: 'Logo Design', category: 'Design', synonyms: JSON.stringify(['brandmark', 'logotype']) },
  { name: 'Brand Identity', category: 'Design', synonyms: JSON.stringify(['branding', 'corporate identity']) },
  { name: 'SEO', category: 'Marketing', synonyms: JSON.stringify(['search engine optimization']) },
  { name: 'Local SEO', category: 'Marketing', synonyms: JSON.stringify(['local search']) },
  { name: 'Google Ads', category: 'Marketing', synonyms: JSON.stringify(['ppc', 'adwords']) },
  { name: 'Facebook Ads', category: 'Marketing', synonyms: JSON.stringify(['fb ads', 'meta ads']) },
  { name: 'Social Media Marketing', category: 'Marketing', synonyms: JSON.stringify(['smm', 'social media']) },
  { name: 'Email Marketing', category: 'Marketing', synonyms: JSON.stringify(['newsletter', 'email campaigns']) },
  { name: 'Content Writing', category: 'Writing', synonyms: JSON.stringify(['copywriting', 'content creation']) },
  { name: 'Technical Writing', category: 'Writing', synonyms: JSON.stringify(['documentation']) },
  { name: 'Photography', category: 'Media', synonyms: JSON.stringify(['photos', 'photo']) },
  { name: 'Video Editing', category: 'Media', synonyms: JSON.stringify(['video', 'film editing']) },
  { name: 'Motion Graphics', category: 'Media', synonyms: JSON.stringify(['animation', 'motion']) },
  { name: 'Graphic Design', category: 'Design', synonyms: JSON.stringify(['graphics', 'visual design']) },
]

const services = [
  { name: 'New WordPress Website', category: 'Website Development', description: 'Build a new WordPress site' },
  { name: 'WordPress Redesign', category: 'Website Development', description: 'Redesign existing WordPress site' },
  { name: 'WooCommerce Setup', category: 'Website Development', description: 'Set up online store with WooCommerce' },
  { name: 'WordPress Maintenance', category: 'Website Development', description: 'Ongoing WordPress support' },
  { name: 'WordPress Speed Optimization', category: 'Website Development', description: 'Improve site performance' },
  { name: 'WordPress Security', category: 'Website Development', description: 'Security hardening' },
  { name: 'React Web Application', category: 'Website Development', description: 'Build SPA with React' },
  { name: 'Next.js Website', category: 'Website Development', description: 'Build with Next.js' },
  { name: 'Custom Web Application', category: 'Website Development', description: 'Full-stack custom app' },
  { name: 'E-commerce Website', category: 'Website Development', description: 'Online store development' },
  { name: 'Website Redesign', category: 'Web Design', description: 'Modern website redesign' },
  { name: 'Mobile-First Design', category: 'Web Design', description: 'Responsive mobile-first design' },
  { name: 'Landing Page Design', category: 'Web Design', description: 'High-converting landing pages' },
  { name: 'UI/UX Design', category: 'Web Design', description: 'User interface and experience design' },
  { name: 'Local SEO', category: 'SEO', description: 'Optimize for local search' },
  { name: 'Technical SEO', category: 'SEO', description: 'Site structure and performance SEO' },
  { name: 'SEO Audit', category: 'SEO', description: 'Comprehensive SEO analysis' },
  { name: 'Google Ads Management', category: 'Marketing', description: 'PPC campaign management' },
  { name: 'Facebook/Instagram Ads', category: 'Marketing', description: 'Social media advertising' },
  { name: 'Social Media Management', category: 'Marketing', description: 'Content scheduling and management' },
  { name: 'Content Marketing', category: 'Marketing', description: 'Blog and content strategy' },
  { name: 'Email Newsletter Design', category: 'Marketing', description: 'Email campaign design' },
  { name: 'Brand Identity Package', category: 'Branding', description: 'Complete brand identity' },
  { name: 'Logo Design', category: 'Branding', description: 'Custom logo creation' },
  { name: 'Business Card Design', category: 'Branding', description: 'Print material design' },
  { name: 'Menu Design', category: 'Design', description: 'Restaurant menu design' },
  { name: 'Social Media Graphics', category: 'Design', description: 'Visual content for social' },
  { name: 'Product Photography', category: 'Media', description: 'Professional product photos' },
  { name: 'Corporate Photography', category: 'Media', description: 'Business headshots and events' },
  { name: 'Video Production', category: 'Media', description: 'Professional video creation' },
  { name: 'Short-Form Content', category: 'Media', description: 'TikTok/Reels/Shorts content' },
]

const businessCategories = [
  { name: 'Restaurant', slug: 'restaurant' },
  { name: 'Hotel', slug: 'hotel' },
  { name: 'Retail Store', slug: 'retail-store' },
  { name: 'Healthcare Clinic', slug: 'healthcare-clinic' },
  { name: 'Dental Clinic', slug: 'dental-clinic' },
  { name: 'Gym & Fitness', slug: 'gym-fitness' },
  { name: 'Beauty Salon', slug: 'beauty-salon' },
  { name: 'Real Estate Agency', slug: 'real-estate-agency' },
  { name: 'Law Firm', slug: 'law-firm' },
  { name: 'Accounting Firm', slug: 'accounting-firm' },
  { name: 'Automotive Shop', slug: 'automotive-shop' },
  { name: 'Education Center', slug: 'education-center' },
  { name: 'Technology Company', slug: 'technology-company' },
  { name: 'Manufacturing', slug: 'manufacturing' },
  { name: 'Non-Profit', slug: 'non-profit' },
  { name: 'Coffee Shop', slug: 'coffee-shop' },
  { name: 'Bakery', slug: 'bakery' },
  { name: 'Travel Agency', slug: 'travel-agency' },
  { name: 'Photography Studio', slug: 'photography-studio' },
  { name: 'Co-Working Space', slug: 'co-working-space' },
]

const skillServiceMappings: Record<string, string[]> = {
  'Web Development': ['New WordPress Website', 'React Web Application', 'Next.js Website', 'Custom Web Application', 'E-commerce Website'],
  'WordPress': ['New WordPress Website', 'WordPress Redesign', 'WooCommerce Setup', 'WordPress Maintenance', 'WordPress Speed Optimization', 'WordPress Security'],
  'React': ['React Web Application', 'Next.js Website', 'Custom Web Application'],
  'Next.js': ['Next.js Website', 'React Web Application'],
  'PHP': ['New WordPress Website', 'Custom Web Application', 'WooCommerce Setup'],
  'Laravel': ['Custom Web Application', 'E-commerce Website'],
  'Shopify': ['E-commerce Website'],
  'WooCommerce': ['WooCommerce Setup', 'E-commerce Website'],
  'Python': ['Custom Web Application'],
  'UI Design': ['UI/UX Design', 'Landing Page Design', 'Website Redesign'],
  'UX Design': ['UI/UX Design', 'Landing Page Design'],
  'Figma': ['UI/UX Design', 'Website Redesign'],
  'Adobe XD': ['UI/UX Design'],
  'Logo Design': ['Logo Design', 'Brand Identity Package'],
  'Brand Identity': ['Brand Identity Package', 'Logo Design', 'Business Card Design'],
  'SEO': ['Local SEO', 'Technical SEO', 'SEO Audit'],
  'Local SEO': ['Local SEO', 'SEO Audit'],
  'Google Ads': ['Google Ads Management'],
  'Facebook Ads': ['Facebook/Instagram Ads'],
  'Social Media Marketing': ['Social Media Management', 'Facebook/Instagram Ads', 'Content Marketing'],
  'Email Marketing': ['Email Newsletter Design', 'Content Marketing'],
  'Content Writing': ['Content Marketing', 'Email Newsletter Design'],
  'Technical Writing': ['Technical SEO'],
  'Photography': ['Product Photography', 'Corporate Photography'],
  'Video Editing': ['Video Production', 'Short-Form Content'],
  'Motion Graphics': ['Video Production', 'Short-Form Content'],
  'Graphic Design': ['Social Media Graphics', 'Menu Design', 'Business Card Design'],
}

async function main() {
  console.log('Seeding database...')

  console.log('Seeding skills...')
  for (const skill of skills) {
    await prisma.skill.upsert({
      where: { name: skill.name },
      update: { category: skill.category, synonyms: skill.synonyms },
      create: { name: skill.name, category: skill.category, synonyms: skill.synonyms },
    })
    console.log(`  Upserted skill: ${skill.name}`)
  }

  console.log('Seeding services...')
  for (const service of services) {
    await prisma.service.upsert({
      where: { name: service.name },
      update: { category: service.category, description: service.description },
      create: { name: service.name, category: service.category, description: service.description },
    })
    console.log(`  Upserted service: ${service.name}`)
  }

  console.log('Seeding business categories...')
  for (const category of businessCategories) {
    await prisma.businessCategory.upsert({
      where: { slug: category.slug },
      update: { name: category.name },
      create: { name: category.name, slug: category.slug },
    })
    console.log(`  Upserted business category: ${category.name}`)
  }

  console.log('Seeding skill-service mappings...')
  for (const [skillName, serviceNames] of Object.entries(skillServiceMappings)) {
    const skill = await prisma.skill.findUnique({ where: { name: skillName } })
    if (!skill) {
      console.warn(`  Skill not found: ${skillName}, skipping mapping`)
      continue
    }
    for (const serviceName of serviceNames) {
      const service = await prisma.service.findUnique({ where: { name: serviceName } })
      if (!service) {
        console.warn(`  Service not found: ${serviceName}, skipping mapping`)
        continue
      }
      await prisma.skillService.upsert({
        where: { skillId_serviceId: { skillId: skill.id, serviceId: service.id } },
        update: {},
        create: { skillId: skill.id, serviceId: service.id },
      })
    }
    console.log(`  Upserted mappings for skill: ${skillName}`)
  }

  console.log('Seeding email templates...')
  const adminUser = await prisma.user.findFirst({ where: { email: 'admin@example.com' } })
  if (!adminUser) {
    // Templates are owned by a user. A fresh database has no users yet, so
    // skipping here keeps the seed runnable before the first registration.
    console.log('  No admin@example.com user found; skipping email templates.')
    console.log('Seeding complete!')
    return
  }
  const templateUserId = adminUser.id

  const emailTemplates = [
    {
      name: 'Initial Cold Email',
      type: 'INITIAL',
      subject: 'Website services for {{businessName}}',
      body: 'Hi there,\n\nI\'m {{freelancerName}}, a {{freelancerHeadline}}. I came across {{businessName}} and believe I can help you with {{recommendedService}}.\n\n{{suggestedPitch}}\n\nI\'d love to learn more about your needs. Would you be open to a brief conversation?\n\nBest regards,\n{{freelancerName}}',
    },
    {
      name: 'Follow-Up #1',
      type: 'FOLLOWUP_1',
      subject: 'Re: Website services for {{businessName}}',
      body: 'Hi,\n\nI wanted to follow up on my previous email about {{recommendedService}} for {{businessName}}.\n\nI understand you\'re busy, so I\'ll keep this brief. I\'ve helped businesses like yours improve their online presence and attract more customers.\n\nWould next week work for a quick 10-minute call?\n\nBest,\n{{freelancerName}}',
    },
    {
      name: 'Follow-Up #2',
      type: 'FOLLOWUP_2',
      subject: 'Last follow-up - {{recommendedService}} for {{businessName}}',
      body: 'Hi,\n\nI know you\'re busy running {{businessName}}, so I\'ll make this my last follow-up.\n\nI genuinely believe I can help you with {{recommendedService}}. If the timing isn\'t right, no worries at all.\n\nFeel free to reach out whenever you\'re ready.\n\nAll the best,\n{{freelancerName}}',
    },
    {
      name: 'Meeting Request',
      type: 'MEETING',
      subject: 'Quick call about {{businessName}}\'s online presence',
      body: 'Hi there,\n\nI\'d love to schedule a quick 15-minute call to discuss how I can help {{businessName}} with {{recommendedService}}.\n\nI have availability this week. Would any of these times work?\n\n- Tuesday 10:00 AM\n- Wednesday 2:00 PM\n- Thursday 11:00 AM\n\nLooking forward to connecting!\n\n{{freelancerName}}',
    },
    {
      name: 'Portfolio Introduction',
      type: 'PORTFOLIO',
      subject: 'See how I helped businesses like {{businessName}}',
      body: 'Hi,\n\nI wanted to share some examples of my work that might be relevant to {{businessName}}.\n\nI\'ve helped similar businesses with {{recommendedService}}, and I\'d love to discuss how I can do the same for you.\n\nWould you be interested in seeing my portfolio?\n\nBest,\n{{freelancerName}}',
    },
    {
      name: 'Website Audit Offer',
      type: 'AUDIT',
      subject: 'Free website audit for {{businessName}}',
      body: 'Hi there,\n\nI noticed {{businessName}}\'s website and wanted to offer a free website audit.\n\nI can provide insights on:\n- Mobile responsiveness\n- Page speed\n- SEO fundamentals\n- User experience\n\nNo strings attached — just a quick report to help you improve your online presence.\n\nInterested?\n\n{{freelancerName}}',
    },
    {
      name: 'Redesign Proposal',
      type: 'REDESIGN',
      subject: 'Modern redesign ideas for {{businessName}}',
      body: 'Hi,\n\nI was looking at {{businessName}}\'s website and had some ideas for a modern redesign that could help attract more customers.\n\nA few quick improvements:\n- Mobile-first responsive design\n- Faster loading times\n- Clearer call-to-action\n- Professional visual update\n\nI\'d love to share some concepts. Would you be open to a brief chat?\n\nBest,\n{{freelancerName}}',
    },
    {
      name: 'SEO Opportunity',
      type: 'SEO',
      subject: 'SEO improvements for {{businessName}}',
      body: 'Hi there,\n\nI was researching businesses in your area and noticed {{businessName}} could benefit from some SEO improvements to rank higher in local search results.\n\nI specialize in local SEO and have helped similar businesses increase their visibility and attract more customers.\n\nWould you be interested in a free SEO audit?\n\nBest regards,\n{{freelancerName}}',
    },
  ]

  for (const template of emailTemplates) {
    const existing = await prisma.emailTemplate.findFirst({
      where: { userId: templateUserId, name: template.name },
    })
    if (!existing) {
      await prisma.emailTemplate.create({
        data: {
          userId: templateUserId,
          name: template.name,
          type: template.type,
          subject: template.subject,
          body: template.body,
          isActive: true,
        },
      })
      console.log(`  Created template: ${template.name}`)
    }
  }

  console.log('Seeding complete!')
}

main()
  .catch((e) => {
    console.error('Seeding failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
