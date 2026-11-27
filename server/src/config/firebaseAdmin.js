import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config();

const serviceAccountPath = path.resolve(
    process.cwd(),
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH
);

if(!fs.existsSync(serviceAccountPath)) {
    throw new Error(`Service account file not found at path: ${serviceAccountPath}`);
}

const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"));

if (getApps().length === 0) {
    initializeApp({
        credential: cert(serviceAccount),
    });
}

export const auth = getAuth();
export const db = getFirestore();
export { Timestamp };
