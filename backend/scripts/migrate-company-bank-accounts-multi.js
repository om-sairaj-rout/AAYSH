/**
 * Idempotent migration: support multiple bank accounts per company.
 *
 * - Drops obsolete single-field unique index on companyID (no partial filter).
 * - Ensures compound unique (companyID, accountNumber, ifscCode).
 * - Ensures partial unique one active account per company.
 * - Sets isActive=true only when no active account exists and a RazorpayX-eligible
 *   account exists for the current mode (see eligibility service).
 *
 * Does not delete bank accounts or payout/remittance records.
 * Does not modify verification or RazorpayX validation fields.
 *
 * Usage:
 *   node scripts/migrate-company-bank-accounts-multi.js --dry-run
 *   node scripts/migrate-company-bank-accounts-multi.js
 *
 * Env: MIGRATION_DRY_RUN=1 is equivalent to --dry-run.
 */
require("dotenv").config();
const mongoose = require("mongoose");
const {
  isBankEligibleForActivation,
} = require("../services/codRemittance/bankAccountPayoutEligibility");

const dryRun =
  process.argv.includes("--dry-run") ||
  String(process.env.MIGRATION_DRY_RUN || "").toLowerCase() === "1" ||
  String(process.env.MIGRATION_DRY_RUN || "").toLowerCase() === "true";

const EXPECTED_COMPOUND_INDEX = {
  name: "companyID_1_accountNumber_1_ifscCode_1",
  key: { companyID: 1, accountNumber: 1, ifscCode: 1 },
  unique: true,
};

const EXPECTED_ONE_ACTIVE_INDEX = {
  name: "companyID_one_active_bank",
  key: { companyID: 1 },
  unique: true,
  partialFilterExpression: { isActive: true },
};

const keysEqual = (a, b) => {
  const ka = Object.keys(a || {}).sort();
  const kb = Object.keys(b || {}).sort();
  if (ka.length !== kb.length) return false;
  return ka.every((k) => a[k] === b[k]);
};

const partialFilterEqual = (a, b) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const summarizeIndex = (idx) => ({
  name: idx.name,
  key: idx.key,
  unique: Boolean(idx.unique),
  partialFilterExpression: idx.partialFilterExpression ?? null,
});

const indexMatchesExpected = (idx, expected) => {
  if (!keysEqual(idx.key, expected.key)) return false;
  if (Boolean(idx.unique) !== Boolean(expected.unique)) return false;
  if (!partialFilterEqual(idx.partialFilterExpression, expected.partialFilterExpression)) {
    return false;
  }
  return true;
};

const isLegacyCompanyOnlyUniqueIndex = (idx) =>
  Boolean(
    idx.unique &&
      keysEqual(idx.key, { companyID: 1 }) &&
      !idx.partialFilterExpression
  );

const pickInitialActiveAccount = (rows) => {
  const eligible = rows.filter((row) => isBankEligibleForActivation(row));
  if (!eligible.length) return null;
  if (eligible.length === 1) return eligible[0];
  eligible.sort((a, b) => {
    const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    if (tb !== ta) return tb - ta;
    return String(a._id).localeCompare(String(b._id));
  });
  return eligible[0];
};

const refreshIndexes = async (col) => col.indexes();

const reconcileIndexes = async (col) => {
  let indexes = await refreshIndexes(col);
  const conflicts = [];

  for (const idx of indexes) {
    if (idx.name === "_id_") continue;
    if (isLegacyCompanyOnlyUniqueIndex(idx)) {
      if (dryRun) {
        console.log(
          `[dry-run] Would drop obsolete unique index (companyID only, no partial): ${idx.name}`
        );
      } else {
        await col.dropIndex(idx.name);
        console.log(`Dropped obsolete unique index: ${idx.name}`);
        indexes = await refreshIndexes(col);
      }
      continue;
    }
    if (
      keysEqual(idx.key, { companyID: 1 }) &&
      idx.unique &&
      idx.partialFilterExpression &&
      !indexMatchesExpected(idx, EXPECTED_ONE_ACTIVE_INDEX)
    ) {
      conflicts.push({
        kind: "unexpected_partial_companyID",
        index: summarizeIndex(idx),
        expected: summarizeIndex({ ...EXPECTED_ONE_ACTIVE_INDEX, name: EXPECTED_ONE_ACTIVE_INDEX.name }),
      });
    }
  }

  const reportExpectedIndex = async (expected) => {
    indexes = await refreshIndexes(col);
    const byName = indexes.find((i) => i.name === expected.name);
    if (byName) {
      if (indexMatchesExpected(byName, expected)) {
        console.log(`Index OK (preserved): ${expected.name}`);
        return;
      }
      conflicts.push({
        kind: "name_mismatch_definition",
        index: summarizeIndex(byName),
        expected: summarizeIndex({ ...expected, name: expected.name }),
      });
      console.error(
        `CONFLICT: index "${expected.name}" exists with unexpected definition.`,
        { existing: summarizeIndex(byName), expected: summarizeIndex(expected) }
      );
      return;
    }

    const equivalent = indexes.find(
      (i) =>
        i.name !== "_id_" &&
        indexMatchesExpected(i, expected) &&
        i.name !== expected.name
    );
    if (equivalent) {
      console.log(
        `Index OK (preserved as "${equivalent.name}"): equivalent to ${expected.name}`
      );
      return;
    }

    const sameKeyWrong = indexes.filter(
      (i) =>
        i.name !== "_id_" &&
        keysEqual(i.key, expected.key) &&
        !indexMatchesExpected(i, expected)
    );
    for (const bad of sameKeyWrong) {
      conflicts.push({
        kind: "same_key_wrong_definition",
        index: summarizeIndex(bad),
        expected: summarizeIndex(expected),
      });
      console.error(
        `CONFLICT: index "${bad.name}" shares key with expected "${expected.name}" but definition differs.`,
        { existing: summarizeIndex(bad), expected: summarizeIndex(expected) }
      );
    }

    if (sameKeyWrong.length) return;

    if (dryRun) {
      console.log(`[dry-run] Would create index: ${expected.name}`);
      return;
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
      if (error.code === 85 || error.code === 86) {
        console.log(`Index already present (concurrent create): ${expected.name}`);
      } else {
        throw error;
      }
    }
  };

  await reportExpectedIndex(EXPECTED_COMPOUND_INDEX);
  await reportExpectedIndex(EXPECTED_ONE_ACTIVE_INDEX);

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
  const conflicts = await reconcileIndexes(col);

  const companies = await col.distinct("companyID");
  let activatedCount = 0;
  let skippedHasActive = 0;
  let skippedNoEligible = 0;

  for (const companyID of companies) {
    const rows = await col.find({ companyID }).sort({ updatedAt: -1 }).toArray();
    const active = rows.filter((r) => r.isActive === true);
    if (active.length > 1) {
      console.warn(
        `Company ${companyID} has ${active.length} active accounts; manual review required.`
      );
      continue;
    }
    if (active.length === 1) {
      skippedHasActive += 1;
      continue;
    }
    if (!rows.length) continue;

    const pick = pickInitialActiveAccount(rows);
    if (!pick) {
      skippedNoEligible += 1;
      console.log(
        `Company ${companyID}: no RazorpayX-eligible account for current mode; leaving all inactive.`
      );
      continue;
    }

    if (dryRun) {
      console.log(
        `[dry-run] Would set isActive=true on ${pick._id} for company ${companyID} (eligible under current mode)`
      );
    } else {
      await col.updateOne({ _id: pick._id }, { $set: { isActive: true } });
      console.log(`Set isActive on ${pick._id} for company ${companyID}`);
    }
    activatedCount += 1;
  }

  const missingIsActive = await col.countDocuments({ isActive: { $exists: false } });
  if (missingIsActive > 0) {
    if (dryRun) {
      console.log(
        `[dry-run] Would set isActive=false on ${missingIsActive} document(s) missing the field`
      );
    } else {
      await col.updateMany({ isActive: { $exists: false } }, { $set: { isActive: false } });
      console.log(`Set isActive=false on ${missingIsActive} legacy document(s)`);
    }
  }

  const summary = {
    companies: companies.length,
    activated: activatedCount,
    skippedAlreadyActive: skippedHasActive,
    skippedNoEligible: skippedNoEligible,
    indexConflicts: conflicts.length,
  };

  console.log(dryRun ? "[dry-run] Migration review complete." : "Migration complete.", summary);
  if (conflicts.length) {
    console.error("Index conflicts require manual review before running migration:", conflicts);
    await mongoose.disconnect();
    process.exit(2);
  }
  await mongoose.disconnect();
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});