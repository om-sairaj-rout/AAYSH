/**
 * Idempotent migration: soft-delete fields + partial unique indexes for re-add safety.
 *
 * - Sets isDeleted=false on documents missing the field.
 * - Replaces full compound unique index with partial unique (isDeleted: false).
 * - Updates companyID_one_active_bank partial filter to include isDeleted: false.
 *
 * Usage:
 *   node scripts/migrate-company-bank-accounts-soft-delete.js --dry-run
 *   node scripts/migrate-company-bank-accounts-soft-delete.js
 */
require("dotenv").config();
const mongoose = require("mongoose");

const dryRun =
  process.argv.includes("--dry-run") ||
  String(process.env.MIGRATION_DRY_RUN || "").toLowerCase() === "1" ||
  String(process.env.MIGRATION_DRY_RUN || "").toLowerCase() === "true";

const EXPECTED_COMPOUND_INDEX = {
  name: "companyID_1_accountNumber_1_ifscCode_1",
  key: { companyID: 1, accountNumber: 1, ifscCode: 1 },
  unique: true,
  partialFilterExpression: { isDeleted: false },
};

const EXPECTED_ONE_ACTIVE_INDEX = {
  name: "companyID_one_active_bank",
  key: { companyID: 1 },
  unique: true,
  partialFilterExpression: { isActive: true, isDeleted: false },
};

const keysEqual = (a, b) => {
  const ka = Object.keys(a || {}).sort();
  const kb = Object.keys(b || {}).sort();
  if (ka.length !== kb.length) return false;
  return ka.every((k) => a[k] === b[k]);
};

const partialFilterEqual = (a, b) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const indexMatchesExpected = (idx, expected) => {
  if (!keysEqual(idx.key, expected.key)) return false;
  if (Boolean(idx.unique) !== Boolean(expected.unique)) return false;
  if (!partialFilterEqual(idx.partialFilterExpression, expected.partialFilterExpression)) {
    return false;
  }
  return true;
};

const summarizeIndex = (idx) => ({
  name: idx.name,
  key: idx.key,
  unique: Boolean(idx.unique),
  partialFilterExpression: idx.partialFilterExpression ?? null,
});

const refreshIndexes = async (col) => col.indexes();

const reconcileExpectedIndex = async (col, expected) => {
  let indexes = await refreshIndexes(col);
  const conflicts = [];

  const byName = indexes.find((i) => i.name === expected.name);
  if (byName && indexMatchesExpected(byName, expected)) {
    console.log(`Index OK (preserved): ${expected.name}`);
    return conflicts;
  }
  if (byName && !indexMatchesExpected(byName, expected)) {
    const conflict = {
      kind: "name_definition_mismatch",
      index: summarizeIndex(byName),
      expected: summarizeIndex({ ...expected, name: expected.name }),
    };
    conflicts.push(conflict);
    console.error(
      `CONFLICT: index "${expected.name}" exists with unexpected definition (will replace on migrate).`,
      conflict
    );
  }

  const sameKeyIndexes = indexes.filter(
    (i) => i.name !== "_id_" && keysEqual(i.key, expected.key)
  );
  for (const idx of sameKeyIndexes) {
    if (indexMatchesExpected(idx, expected) && idx.name === expected.name) {
      console.log(`Index OK (preserved): ${expected.name}`);
      return conflicts;
    }
    if (indexMatchesExpected(idx, expected) && idx.name !== expected.name) {
      console.log(
        `Index OK (preserved as "${idx.name}"): equivalent to ${expected.name}`
      );
      return conflicts;
    }
    const blocksExpectedIndex = Boolean(idx.unique) || idx.name === expected.name;
    if (!blocksExpectedIndex) {
      continue;
    }
    if (!indexMatchesExpected(idx, expected)) {
      if (dryRun) {
        console.log(
          `[dry-run] Would drop conflicting unique index: ${idx.name}`,
          summarizeIndex(idx)
        );
      } else {
        await col.dropIndex(idx.name);
        console.log(`Dropped conflicting index: ${idx.name}`);
      }
    }
  }

  indexes = await refreshIndexes(col);
  const afterDrop = indexes.find((i) => i.name === expected.name);
  if (afterDrop && indexMatchesExpected(afterDrop, expected)) {
    console.log(`Index OK (preserved): ${expected.name}`);
    return conflicts;
  }

  if (dryRun) {
    console.log(`[dry-run] Would create index: ${expected.name}`, expected.partialFilterExpression);
    return conflicts;
  }

  try {
    await col.createIndex(expected.key, {
      unique: expected.unique,
      name: expected.name,
      ...(expected.partialFilterExpression
        ? { partialFilterExpression: expected.partialFilterExpression }
        : {}),
    });
    console.log(`Created index: ${expected.name}`);
  } catch (error) {
    if (error.code !== 85 && error.code !== 86) throw error;
    console.log(`Index already present: ${expected.name}`);
  }

  return conflicts;
};

const run = async () => {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    console.error("MONGODB_URI not set");
    process.exit(1);
  }

  if (dryRun) {
    console.log("[dry-run] Strictly read-only: no indexes or documents will be modified.");
  }

  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  const col = mongoose.connection.collection("companybankaccounts");

  console.log("Step 1/2: backfill isDeleted on legacy bank account documents (does not change isActive).");

  const missingDeleted = await col.countDocuments({ isDeleted: { $exists: false } });
  if (missingDeleted > 0) {
    if (dryRun) {
      console.log(
        `[dry-run] Would set isDeleted=false on ${missingDeleted} document(s) before index reconciliation`
      );
    } else {
      await col.updateMany(
        { isDeleted: { $exists: false } },
        { $set: { isDeleted: false } }
      );
      console.log(`Set isDeleted=false on ${missingDeleted} document(s)`);
    }
  } else {
    console.log("All documents already have isDeleted field.");
  }

  const activeCount = await col.countDocuments({ isActive: true, isDeleted: { $ne: true } });
  console.log(
    dryRun
      ? `[dry-run] Active non-deleted accounts (unchanged by this migration): ${activeCount}`
      : `Active non-deleted accounts preserved: ${activeCount}`
  );

  console.log("Step 2/2: reconcile partial unique indexes for soft-delete and re-add safety.");

  let conflicts = [];
  try {
    conflicts = conflicts.concat(await reconcileExpectedIndex(col, EXPECTED_COMPOUND_INDEX));
    conflicts = conflicts.concat(await reconcileExpectedIndex(col, EXPECTED_ONE_ACTIVE_INDEX));
  } catch (error) {
    console.error("Index reconciliation failed:", error.message);
    await mongoose.disconnect();
    process.exit(1);
  }

  const replaceableConflicts = conflicts.filter((c) => c.kind === "name_definition_mismatch");
  console.log(dryRun ? "[dry-run] Soft-delete migration review complete." : "Migration complete.", {
    indexConflicts: conflicts.length,
    indexesWillBeReplaced: replaceableConflicts.length,
  });
  await mongoose.disconnect();
  if (replaceableConflicts.length) {
    console.log(
      "Obsolete index definitions were detected; a full migrate run will replace them (retry-safe)."
    );
  }
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});