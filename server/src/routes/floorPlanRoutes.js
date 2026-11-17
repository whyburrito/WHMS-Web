
import express from "express";
import multer from "multer";
import path from "node:path";
import crypto from "node:crypto";
import fs from "node:fs";
import { fileTypeFromFile } from "file-type";

import {uploadFloorPlan, getFloorPlans, deleteFloorPlan} from "../controllers/floorPlanController.js";

import {verifyFirebaseToken, requireAdmin} from "../middleware/verifyFirebaseToken.js";

const router = express.Router();

const uploadDirectory = path.resolve(process.cwd(), "uploads/floor-plans");

fs.mkdirSync(uploadDirectory, { recursive: true });

const allowedTypes = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/svg+xml": ".svg"};

const storage = multer.diskStorage({
  destination: (req, file, callback) => {
    callback(null, uploadDirectory);
  },

  filename: (req, file, callback) => {
    const extension = allowedTypes[file.mimetype];

    if (!extension) {
      return callback(new Error("Unsupported image format."));
    }

    callback(null, `${crypto.randomUUID()}${extension}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (req, file, callback) => {
    if (!allowedTypes[file.mimetype]) {
      return callback(
        new Error("Only PNG, JPG, WebP, and SVG images are allowed.")
      );
    }

    callback(null, true);
  },
});

// Basic SVG content validation.
// SVG is XML text, so file-type cannot reliably detect it.
async function validateSvg(filePath) {
  const content = await fs.promises.readFile(filePath, "utf8");

  const hasSvgRoot =
    /^\uFEFF?\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg(?:\s|>)/i.test(
      content
    );

  if (!hasSvgRoot) {
    throw new Error("Invalid SVG file.");
  }

  const unsafePatterns = [
    /<!DOCTYPE|<!ENTITY/i,
    /<script\b/i,
    /<foreignObject\b/i,
    /\bon[a-z]+\s*=/i,
    /javascript\s*:/i,
    /<iframe\b/i,
    /<object\b/i,
    /<embed\b/i,
    /<audio\b/i,
    /<video\b/i,
    /@import\b/i,
    /expression\s*\(/i,
  ];

  if (unsafePatterns.some((pattern) => pattern.test(content))) {
    throw new Error("SVG contains potentially unsafe content.");
  }

  // Permit internal references such as href="#room1",
  // but reject external file and URL references.
  const hrefAttributes = content.matchAll(
    /\b(?:href|xlink:href)\s*=\s*["']([^"']*)["']/gi
  );

  for (const match of hrefAttributes) {
    const value = match[1].trim();

    if (value && !value.startsWith("#")) {
      throw new Error("External SVG references are not allowed.");
    }
  }

  // Reject external CSS URL references.
  const cssUrls = content.matchAll(
    /url\(\s*(['"]?)(.*?)\1\s*\)/gi
  );

  for (const match of cssUrls) {
    const value = match[2].trim();

    if (value && !value.startsWith("#")) {
      throw new Error("External SVG resources are not allowed.");
    }
  }
}

// Verify the actual contents of the uploaded file.
async function validateImageContents(req, res, next) {
  if (!req.file) {
    return res.status(400).json({
      message: "Please select a floor-plan image.",
    });
  }

  try {
    const declaredMimeType = req.file.mimetype;

    if (!Object.hasOwn(allowedTypes, declaredMimeType)) {
      throw new Error("Unsupported image format.");
    }

    if (declaredMimeType === "image/svg+xml") {
      await validateSvg(req.file.path);

      req.file.detectedMimeType = "image/svg+xml";
    } else {
      const detectedType = await fileTypeFromFile(req.file.path);

      if (
        !detectedType ||
        detectedType.mime !== declaredMimeType
      ) {
        throw new Error(
          "The uploaded file is not a valid supported image."
        );
      }

      req.file.detectedMimeType = detectedType.mime;
    }

    next();
  } catch (error) {
    await fs.promises.unlink(req.file.path).catch(() => {});

    return res.status(400).json({
      message: error.message || "Invalid uploaded image.",
    });
  }
}

// Retrieve floor plans (authenticated users).
router.get("/", verifyFirebaseToken, getFloorPlans);

// Upload floor plans (administrators only).
router.post(
  "/",
  verifyFirebaseToken,
  requireAdmin,
  upload.single("floorPlan"),
  validateImageContents,
  uploadFloorPlan
);

// Delete floor plans (administrators only).
router.delete(
  "/:id",
  verifyFirebaseToken,
  requireAdmin,
  deleteFloorPlan
);

export default router;