require('dotenv').config();
const { MongoClient } = require('mongodb');

const DB_NAME = process.env.MONGODB_DB_NAME || 'batcomputer_2027';

async function main() {
  const uri = (process.env.MONGODB_URI || '').trim().replace(/^["']|["']$/g, '');
  if (!uri) {
    console.error('ERROR: MONGODB_URI missing in .env');
    process.exit(1);
  }

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const db = client.db(DB_NAME);
    await db.command({ ping: 1 });
    console.log(`CONNECTED: MongoDB Atlas ping OK (db=${DB_NAME})`);
    const cols = await db.listCollections().toArray();
    console.log('COLLECTIONS:', cols.map((c) => c.name).join(', ') || '(empty)');
  } catch (err) {
    const safe = (err && err.message || 'Unknown error').replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb://***@');
    console.error('FAILED:', safe);
    process.exit(1);
  } finally {
    await client.close();
  }
}

main();
