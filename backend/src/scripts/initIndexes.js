/**
 * Syncs all Mongoose schema indexes on MongoDB Atlas.
 * Usage: npm run init-indexes
 */
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const models = require('../models');

async function main() {
  await connectDB();
  for (const [name, model] of Object.entries(models)) {
    await model.syncIndexes();
    console.log(`[INDEX] Synced indexes for ${name} (${model.collection.collectionName})`);
  }
  await mongoose.disconnect();
  console.log('[INDEX] All MongoDB Atlas indexes synced successfully.');
}

main().catch((err) => {
  console.error('[INDEX ERROR]', err);
  process.exit(1);
});
