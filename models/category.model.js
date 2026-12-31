import { getDb } from '../config/db.js';

export default async function getCategoryModel() {
  const db = await getDb();
  return db.collection('categories');
}
