import { getDb } from '../config/db.js';

/**
 * Idempotent demo seed: categories + 3 public packages (only inserts
 * documents whose name is missing). Run once after deploying:
 *   npm run seed:demo
 * Real managers can later edit/hide these like any other package.
 */
const CATEGORIES = ['Wedding', 'Corporate', 'Birthday', 'Outdoor', 'Family Gathering'];

const menu = (main, starter, dessert, drink) => ([
  { category: 'Appetizer', items: [{ name: starter, description: 'Freshly prepared starter', price: 120 }] },
  { category: 'Main Course', items: [{ name: main, description: 'Signature main dish', price: 300 }] },
  { category: 'Dessert', items: [{ name: dessert, description: 'Traditional dessert', price: 100 }] },
  { category: 'Beverage', items: [{ name: drink, description: 'Chilled drink', price: 50 }] },
]);

const PACKAGES = [
  {
    name: 'Signature Biryani Feast', category: 'Wedding', description: 'Slow-cooked biryani with rich curries, raita and traditional sweets for celebrations.',
    pricePerPerson: 500, minimumGuests: 50, image: '/figma/featured-biryani.jpg',
    menuItems: menu('Chicken Biryani', 'Mixed Salad', 'Bengali Sweets', 'Borhani'),
  },
  {
    name: 'Grilled Chicken Platter', category: 'Corporate', description: 'Herb-grilled chicken, chef\'s rice, seasonal vegetables and house sauce.',
    pricePerPerson: 450, minimumGuests: 20, image: '/figma/featured-grilled.jpg',
    menuItems: menu('Grilled Chicken', 'Vegetable Soup', 'Seasonal Fruit', 'Soft Drink'),
  },
  {
    name: 'Home-Style Curry & Rice', category: 'Family Gathering', description: 'Comforting curries, steamed rice, flatbread and fresh salad — made for sharing.',
    pricePerPerson: 350, minimumGuests: 10, image: '/figma/featured-curry.jpg',
    menuItems: menu('Beef Curry & Rice', 'Dal Vorta Platter', 'Firni', 'Lime Water'),
  },
];

async function seed() {
  const db = await getDb();
  for (const name of CATEGORIES) {
    const exists = await db.collection('categories').findOne({ name });
    if (!exists) await db.collection('categories').insertOne({ name, description: '', image: '', createdAt: new Date(), updatedAt: new Date() });
  }
  for (const pkg of PACKAGES) {
    const exists = await db.collection('packages').findOne({ name: pkg.name });
    if (!exists) await db.collection('packages').insertOne({ ...pkg, availability: true, featured: true, managerId: null, createdAt: new Date(), updatedAt: new Date() });
  }
  console.log('Demo seed complete: categories and packages are present.');
}

seed()
  .then(() => process.exit(0))
  .catch((e) => { console.error('Seed failed:', e.message); process.exit(1); });
