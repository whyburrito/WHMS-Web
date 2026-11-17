import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./config/firebaseAdmin.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  })
);

app.use(express.json());

app.use(
  "/uploads",
  express.static(path.resolve(__dirname, "../uploads"))
);

app.get("/api/health", (req, res) => {
  res.json({
    status: "OK",
    message: "WHMS backend is running.",
  });
});

app.get("/api/health/firebase", async (req, res) => {
  try {
    await db.collection("floorPlans").limit(1).get();

    res.json({
      status: "OK",
      message: "Firebase Admin and Firestore are connected.",
    });
  } catch (error) {
    console.error("Firebase connection error:", error);

    res.status(500).json({
      status: "ERROR",
      message: "Firebase connection failed.",
    });
  }
});

import floorPlanRoutes from "./routes/floorPlanRoutes.js";

app.use("/api/floor-plans", floorPlanRoutes);

app.use((error, req, res, _next) => {
  console.error("Server error:", error.message);

  if (error instanceof Error && error.name === "MulterError") {
    return res.status(400).json({
      message: error.message,
    });
  }

  if (
    error.message?.includes("Unsupported image format") ||
    error.message?.includes("Only PNG")
  ) {
    return res.status(400).json({
      message: error.message,
    });
  }

  return res.status(500).json({
    message: "An unexpected server error occurred.",
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`WHMS backend running on port ${PORT}`);
});