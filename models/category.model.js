export default function getCategoryModel() {
  const { db } = require('../config/db.js');
  return db.collection('categories');
}
