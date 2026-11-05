import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const categories = [
  { name: 'Burgers', slug: 'burgers', displayOrder: 1 },
  { name: 'Pizza', slug: 'pizza', displayOrder: 2 },
  { name: 'Shawarma', slug: 'shawarma', displayOrder: 3 },
  { name: 'Sides', slug: 'sides', displayOrder: 4 },
  { name: 'Biriyani', slug: 'biriyani', displayOrder: 5 },
  { name: 'Desserts', slug: 'desserts', displayOrder: 6 },
  { name: 'Beverages', slug: 'beverages', displayOrder: 7 },
]

const products = [
  { name: 'Blaze Chicken Burger', slug: 'blaze-chicken-burger', description: 'Crispy chicken, lettuce and signature Blaze sauce.', price: '149.00', imageUrl: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=900', categorySlug: 'burgers', isVeg: false, isBestseller: true, preparationTime: 15 },
  { name: 'Classic Veg Burger', slug: 'classic-veg-burger', description: 'Crispy vegetable patty with fresh lettuce.', price: '119.00', imageUrl: 'https://images.unsplash.com/photo-1520072959219-c595dc870360?w=900', categorySlug: 'burgers', isVeg: true, isBestseller: false, preparationTime: 12 },
  { name: 'Loaded Cheese Pizza', slug: 'loaded-cheese-pizza', description: 'Golden crust, rich cheese and delicious toppings.', price: '249.00', imageUrl: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=900', categorySlug: 'pizza', isVeg: true, isBestseller: true, preparationTime: 20 },
  { name: 'Chicken Shawarma', slug: 'chicken-shawarma', description: 'Tender spiced chicken wrapped with fresh vegetables.', price: '129.00', imageUrl: 'https://images.unsplash.com/photo-1529006557810-274b9b2fc783?w=900', categorySlug: 'shawarma', isVeg: false, isBestseller: true, preparationTime: 12 },
  { name: 'Peri Peri Fries', slug: 'peri-peri-fries', description: 'Golden fries tossed in peri peri seasoning.', price: '99.00', imageUrl: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=900', categorySlug: 'sides', isVeg: true, isBestseller: false, preparationTime: 8 },
  { name: 'Chicken Biriyani', slug: 'chicken-biriyani', description: 'Aromatic rice with flavourful chicken and spices.', price: '199.00', imageUrl: 'https://images.unsplash.com/photo-1563379091339-03246963d96c?w=900', categorySlug: 'biriyani', isVeg: false, isBestseller: true, preparationTime: 20 },
  { name: 'Chocolate Brownie', slug: 'chocolate-brownie', description: 'Rich chocolate brownie for a sweet finish.', price: '119.00', imageUrl: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=900', categorySlug: 'desserts', isVeg: true, isBestseller: false, preparationTime: 5 },
  { name: 'Fresh Lime Soda', slug: 'fresh-lime-soda', description: 'Refreshing lime soda, sweet or salted.', price: '59.00', imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765edfd4?w=900', categorySlug: 'beverages', isVeg: true, isBestseller: false, preparationTime: 3 },
]

async function main() {
  for (const category of categories) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      update: { name: category.name, displayOrder: category.displayOrder },
      create: category,
    })
  }

  for (const item of products) {
    const category = await prisma.category.findUniqueOrThrow({
      where: { slug: item.categorySlug },
    })
    const { categorySlug, ...data } = item
    await prisma.product.upsert({
      where: { slug: item.slug },
      update: { ...data, categoryId: category.id },
      create: { ...data, categoryId: category.id },
    })
  }

  const settingsId = '00000000-0000-4000-8000-000000000001'
  await prisma.restaurantSetting.upsert({
    where: { id: settingsId },
    update: {},
    create: {
      id: settingsId,
      restaurantName: 'BLAZE CAFE',
      openingTime: '10:00',
      closingTime: '22:00',
      deliveryRadius: 5,
      deliveryFee: '30.00',
      minimumOrder: '0.00',
      isOpen: true,
    },
  })

  console.log('BLAZE CAFE sample categories and products are ready.')
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => prisma.$disconnect())
