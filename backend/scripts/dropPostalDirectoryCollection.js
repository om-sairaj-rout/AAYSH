/**
 * Drops only the PostalDirectory MongoDB collection (safe cleanup after removing postal integration).
 *   node scripts/dropPostalDirectoryCollection.js
 */
require("dotenv").config();
const mongoose = require("mongoose");

const run = async () => {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) throw new Error("MONGODB_URI or MONGO_URI is required.");
  await mongoose.connect(mongoUri);
  const existing = await mongoose.connection.db.listCollections({ name: "postaldirectories" }).toArray();
  if (!existing.length) {
    console.log("PostalDirectory collection not found — nothing to drop.");
  } else {
    await mongoose.connection.db.dropCollection("postaldirectories");
    console.log("Dropped collection: postaldirectories");
  }
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});