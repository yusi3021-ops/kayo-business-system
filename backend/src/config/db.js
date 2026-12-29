const mongoose = require('mongoose');
const env = require('./env');

let gridFsBucket = null;
let supportsTransactions = false;

function isPlaceholderUri(uri) {
  return !uri || uri.includes('<username>') || uri.includes('<password>') || uri.includes('<cluster>');
}

async function connectDB() {
  if (isPlaceholderUri(env.mongodbUri)) {
    throw new Error(
      'MONGODB_URI is not configured yet. Please set your MongoDB Atlas connection string in backend/.env ' +
      '(format: mongodb+srv://<user>:<password>@<cluster>.mongodb.net/kayo_business?retryWrites=true&w=majority).'
    );
  }

  mongoose.set('strictQuery', true);

  const maxAttempts = 3;
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await mongoose.connect(env.mongodbUri, {
        maxPoolSize: 20,
        serverSelectionTimeoutMS: 45000,
        connectTimeoutMS: 30000,
        socketTimeoutMS: 60000,
        family: 4,
      });
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      console.warn(`[DB] Atlas connection attempt ${attempt}/${maxAttempts} failed (${err.message}). Retrying...`);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }
  if (lastErr) throw lastErr;

  const db = mongoose.connection.db;
  gridFsBucket = new mongoose.mongo.GridFSBucket(db, {
    bucketName: 'kayo_uploads',
  });

  // Detect replica set (MongoDB Atlas always supports multi-document ACID transactions)
  try {
    const admin = db.admin();
    const status = await admin.command({ hello: 1 });
    supportsTransactions = Boolean(status.setName || status.msg === 'isdbgrid');
  } catch {
    supportsTransactions = false;
  }

  console.log(
    `[DB] Connected to MongoDB Atlas database "${db.databaseName}" ` +
    `(transactions: ${supportsTransactions ? 'enabled' : 'atomic single-doc fallback'})`
  );

  return mongoose.connection;
}

function getGridFSBucket() {
  if (!gridFsBucket) {
    throw new Error('GridFS bucket is not initialized. Call connectDB() first.');
  }
  return gridFsBucket;
}

function canUseTransactions() {
  return supportsTransactions;
}

/**
 * Runs a function inside a MongoDB ACID transaction when supported (always true on Atlas).
 * Falls back cleanly to running without a session on standalone dev instances, while
 * critical stock updates ALWAYS remain atomic via conditional $gte filters.
 */
async function runInTransaction(fn) {
  if (!supportsTransactions) {
    return fn(null);
  }
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  connectDB,
  getGridFSBucket,
  canUseTransactions,
  runInTransaction,
};
