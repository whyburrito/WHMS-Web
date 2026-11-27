import dotenv from "dotenv";
import { auth } from "../src/config/firebaseAdmin.js";

dotenv.config();

const uid = process.argv[2];

if (!uid) {
  console.error("Please provide a Firebase user UID.");
  process.exit(1);
}

try {
  const user = await auth.getUser(uid);

  await auth.setCustomUserClaims(uid, {
    ...user.customClaims,
    admin: true,
  });

  console.log(`Admin permission assigned to ${user.email || uid}.`);
} catch (error) {
  console.error("Unable to assign admin permission:", error.message);
  process.exitCode = 1;
}