/**
 * Change password for a single existing admin user (default: admin@gmail.com).
 * Uses MONGODB_URI / MONGO_URI from .env — does not touch other collections.
 *
 * Usage (run in a real terminal for hidden input):
 *   node changeAdminPassword.js
 *   node changeAdminPassword.js --email admin@gmail.com --execute
 */
require("dotenv").config();
const readline = require("readline");
const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const User = require("./models/user.model");

const DEFAULT_EMAIL = "admin@gmail.com";
const MIN_PASSWORD_LENGTH = 6;

const maskMongoUri = (uri) =>
  String(uri || "").replace(/\/\/([^:]+):([^@]+)@/, "//$1:***@");

const parseArgs = () => {
  const args = process.argv.slice(2);
  const emailIdx = args.indexOf("--email");
  const email =
    emailIdx >= 0 && args[emailIdx + 1]
      ? String(args[emailIdx + 1]).trim().toLowerCase()
      : DEFAULT_EMAIL;
  const execute = args.includes("--execute");
  return { email, execute };
};

const askLine = (question) => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(String(answer || "").trim());
    });
  });
};

const readHidden = (prompt) =>
  new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;

    if (!stdin.isTTY) {
      reject(
        new Error(
          "stdin is not a TTY. Run this script in a terminal for secure password entry."
        )
      );
      return;
    }

    let password = "";
    stdout.write(prompt);

    const onData = (chunk) => {
      const ch = chunk.toString("utf8");
      if (ch === "\n" || ch === "\r" || ch === "\u0004") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        stdout.write("\n");
        resolve(password);
        return;
      }
      if (ch === "\u0003") {
        stdin.setRawMode(false);
        process.exit(130);
      }
      if (ch === "\u007f" || ch === "\b") {
        password = password.slice(0, -1);
        return;
      }
      if (ch === "\u001b") return;
      password += ch;
    };

    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    stdin.on("data", onData);
  });

const run = async () => {
  const { email, execute } = parseArgs();
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;

  if (!mongoUri) {
    throw new Error("MONGODB_URI or MONGO_URI must be set in .env");
  }

  if (!execute) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          message:
            "Add --execute to change the password after confirming the database in the prompts below.",
          targetEmail: email,
          database: maskMongoUri(mongoUri),
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  console.log("Target admin email:", email);
  console.log("Database (credentials masked):", maskMongoUri(mongoUri));

  const confirmDb = await askLine(
    'Type CONFIRM to use this database and continue, or anything else to abort: '
  );
  if (confirmDb !== "CONFIRM") {
    console.log("Aborted. No changes made.");
    process.exit(0);
  }

  let newPassword;
  let confirmPassword;
  try {
    newPassword = await readHidden("New password (hidden): ");
    confirmPassword = await readHidden("Confirm new password (hidden): ");
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    console.error(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters (user model minimum).`
    );
    process.exit(1);
  }

  if (newPassword !== confirmPassword) {
    console.error("Passwords do not match. No changes made.");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);

  const admin = await User.findOne({ email, role: "admin" }).select(
    "_id email role companyName"
  );

  if (!admin) {
    await mongoose.disconnect();
    console.error(
      `No admin user found with email "${email}" and role "admin". No account created.`
    );
    process.exit(1);
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(newPassword, salt);

  const updateResult = await User.updateOne(
    { _id: admin._id, email, role: "admin" },
    { $set: { password: hashedPassword } }
  );

  if (updateResult.matchedCount !== 1 || updateResult.modifiedCount !== 1) {
    newPassword = "";
    confirmPassword = "";
    await mongoose.disconnect();
    console.error(
      "Password was not updated (matched or modified count unexpected).",
      {
        matchedCount: updateResult.matchedCount,
        modifiedCount: updateResult.modifiedCount,
      }
    );
    process.exit(1);
  }

  const verified = await User.findById(admin._id).select("password email role");
  const passwordOk = await bcrypt.compare(newPassword, verified.password);
  newPassword = "";
  confirmPassword = "";

  if (!passwordOk) {
    await mongoose.disconnect();
    console.error("Verification failed: stored hash does not match the new password.");
    process.exit(1);
  }

  await mongoose.disconnect();

  console.log(
    JSON.stringify(
      {
        success: true,
        email: verified.email,
        role: verified.role,
        userId: String(admin._id),
        passwordUpdated: true,
        jwtSessions: {
          existingTokensRemainValidUntilExpiry: true,
          reason:
            "checkAuth only verifies JWT signature/expiry and that the user exists; password is not re-checked per request.",
          newLoginRequiredForNewPassword: true,
          fiberiseExternalApi:
            "Unchanged. Bearer tokens issued before this change keep working until JWT_EXPIRATION; login with new password issues a new token.",
        },
      },
      null,
      2
    )
  );
};

run().catch(async (err) => {
  console.error(err.message || err);
  try {
    await mongoose.disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});