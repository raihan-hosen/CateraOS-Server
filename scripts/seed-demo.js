import { getDb } from '../config/db.js';

/**
 * Idempotent demo seed: categories + public packages.
 * Inserts missing docs and refreshes images/descriptions for known categories.
 * Run: npm run seed:demo
 */
const CATEGORIES = [
  { name: 'Wedding', description: 'Elegant banquet spreads for your big day', image: '/figma/category-wedding.jpg' },
  { name: 'Corporate', description: 'Polished buffet lunches and event catering', image: '/figma/category-corporate.jpg' },
  { name: 'Birthday', description: 'Fun, shareable menus for joyful parties', image: '/figma/category-birthday.jpg' },
  { name: 'Outdoor', description: 'Garden and rooftop meals in fresh air', image: '/figma/category-outdoor.jpg' },
  { name: 'Family Gathering', description: 'Home-style favourites for everyone', image: '/figma/category-family.jpg' },
];

const menu = (main, starter, dessert, drink) => ([
  { category: 'Appetizer', items: [{ name: starter, description: 'Freshly prepared starter', price: 120 }] },
  { category: 'Main Course', items: [{ name: main, description: 'Signature main dish', price: 300 }] },
  { category: 'Dessert', items: [{ name: dessert, description: 'Traditional dessert', price: 100 }] },
  { category: 'Beverage', items: [{ name: drink, description: 'Chilled drink', price: 50 }] },
]);

const PACKAGES = [
  { name: 'Signature Biryani Feast', category: 'Wedding', description: 'Slow-cooked biryani with rich curries, raita and traditional sweets for celebrations.', pricePerPerson: 500, minimumGuests: 50, image: '/figma/featured-biryani.jpg', menuItems: menu('Chicken Biryani', 'Mixed Salad', 'Bengali Sweets', 'Borhani') },
  { name: 'Grilled Chicken Platter', category: 'Corporate', description: "Herb-grilled chicken, chef's rice, seasonal vegetables and house sauce.", pricePerPerson: 450, minimumGuests: 20, image: '/figma/featured-grilled.jpg', menuItems: menu('Grilled Chicken', 'Vegetable Soup', 'Seasonal Fruit', 'Soft Drink') },
  { name: 'Home-Style Curry & Rice', category: 'Family Gathering', description: 'Comforting curries, steamed rice, flatbread and fresh salad — made for sharing.', pricePerPerson: 350, minimumGuests: 10, image: '/figma/featured-curry.jpg', menuItems: menu('Beef Curry & Rice', 'Dal Vorta Platter', 'Firni', 'Lime Water') },
  { name: 'Birthday Bash Platter', category: 'Birthday', description: 'Crowd-pleasing fried rice, crispy chicken, noodles and sweets for a fun birthday spread.', pricePerPerson: 400, minimumGuests: 15, image: '/figma/category-birthday.jpg', menuItems: menu('Fried Rice & Crispy Chicken', 'Chicken Wonton', 'Chocolate Pastry', 'Fresh Lemonade') },
  { name: 'Garden BBQ Picnic', category: 'Outdoor', description: 'Smoky BBQ, fresh salads and chilled drinks — perfect for outdoor get-togethers.', pricePerPerson: 480, minimumGuests: 25, image: '/figma/category-outdoor.jpg', menuItems: menu('BBQ Chicken & Naan', 'Green Salad', 'Fruit Cup', 'Mint Lemonade') },
];

async function seed() {
  const db = await getDb();
  for (const cat of CATEGORIES) {
    const existing = await db.collection('categories').findOne({ name: cat.name });
    if (!existing) {
      await db.collection('categories').insertOne({ ...cat, createdAt: new Date(), updatedAt: new Date() });
    } else {
      await db.collection('categories').updateOne({ _id: existing._id }, { $set: { description: cat.description, image: cat.image, updatedAt: new Date() } });
    }
  }
  for (const pkg of PACKAGES) {
    const exists = await db.collection('packages').findOne({ name: pkg.name });
    if (!exists) {
      await db.collection('packages').insertOne({ ...pkg, availability: true, featured: true, managerId: null, createdAt: new Date(), updatedAt: new Date() });
    }
  }
  const [cCount, pCount] = await Promise.all([db.collection('categories').countDocuments(), db.collection('packages').countDocuments()]);
  console.log(`Seed complete. categories=${cCount} packages=${pCount}`);
}

seed().then(() => process.exit(0)).catch((e) => { console.error('Seed failed:', e.message); process.exit(1); });
