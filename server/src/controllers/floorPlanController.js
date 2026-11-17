
import { db } from "../config/firebaseAdmin.js";
import fs from "node:fs/promises";
import path from "node:path";
import { fileTypeFromFile } from "file-type";

const uploadDirectory = path.resolve(process.cwd(), "uploads/floor-plans");

const allowedMimeTypes = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg"};

// Basic SVG validation.
// SVG is XML text, so file-type cannot reliably identify it.
async function validateSvg(filePath) {
  const content = await fs.readFile(filePath, "utf8");

  // Require an SVG root element.
  const hasSvgRoot =
    /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg(?:\s|>)/i.test(
      content
    );

  if (!hasSvgRoot) {
    throw new Error("Invalid SVG file.");
  }

  // Reject XML declarations that could enable external entity attacks.
  if (/<!DOCTYPE|<!ENTITY/i.test(content)) {
    throw new Error("SVG document types and entities are not allowed.");
  }

  // Reject common active or embedded content.
  const unsafePatterns = [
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

  // Reject external references in href attributes.
  // Internal references such as href="#room1" remain permitted.
  const hrefAttributes = content.matchAll(
    /\b(?:href|xlink:href)\s*=\s*["']([^"']*)["']/gi
  );

  for (const match of hrefAttributes) {
    const value = match[1].trim();

    if (value && !value.startsWith("#")) {
      throw new Error("External SVG references are not allowed.");
    }
  }

  // Reject CSS URL references.
  if (/url\s*\(\s*["']?(?!#)/i.test(content)) {
    throw new Error("External SVG resources are not allowed.");
  }

  return true;
}

async function validateUploadedImage(file) {
  const mimeType = file.detectedMimeType;

  if (!allowedMimeTypes[mimeType]) {
    throw new Error("Unsupported image format.");
  }

  if (mimeType === "image/svg+xml") {
    await validateSvg(file.path);
    return;
  }

  const detected = await fileTypeFromFile(file.path);

  if (!detected || detected.mime !== mimeType) {
    throw new Error("Uploaded image content does not match its file type.");
  }
}

export async function uploadFloorPlan(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({
        message: "Please select a floor-plan image.",
      });
    }

    const { name, building, floor } = req.body;

    if (
      typeof name !== "string" ||
      typeof building !== "string" ||
      typeof floor !== "string" ||
      !name.trim() ||
      !building.trim() ||
      !floor.trim()
    ) {
      await fs.unlink(req.file.path);

      return res.status(400).json({
        message: "Name, building, and floor are required.",
      });
    }

    await validateUploadedImage(req.file);

    const document = {
      name: name.trim(),
      building: building.trim(),
      floor: floor.trim(),
      fileName: req.file.filename,
      fileUrl: `/uploads/floor-plans/${req.file.filename}`,
      mimeType: req.file.detectedMimeType,
      fileSize: req.file.size,
      createdBy: req.user.uid,
      createdAt: new Date().toISOString(),
    };

    const result = await db.collection("floorPlans").add({
      ...document,
      createdAt: new Date(),
    });

    return res.status(201).json({
      message: "Floor plan uploaded successfully.",
      id: result.id,
      floorPlan: document,
    });
  } catch (error) {
    if (req.file?.path) {
      await fs.unlink(req.file.path).catch(() => {});
    }

    console.error("Floor-plan upload error:", error);

    if (
      error.message === "Unsupported image format." ||
      error.message === "Invalid SVG file." ||
      error.message.includes("SVG") ||
      error.message.includes("External") ||
      error.message.includes("Uploaded image content")
    ) {
      return res.status(400).json({
        message: error.message,
      });
    }

    return res.status(500).json({
      message: "Unable to upload floor plan.",
    });
  }
}

export async function getFloorPlans(req, res) {
  try {
    const snapshot = await db
      .collection("floorPlans")
      .orderBy("createdAt", "desc")
      .get();

    const floorPlans = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return res.json(floorPlans);
  } catch (error) {
    console.error("Get floor plans error:", error);

    return res.status(500).json({
      message: "Unable to retrieve floor plans.",
    });
  }
}

export async function deleteFloorPlan(req, res) {
  try {
    const { id } = req.params;

    if (!/^[a-zA-Z0-9_-]{1,150}$/.test(id)) {
      return res.status(400).json({
        message: "Invalid floor-plan ID.",
      });
    }

    const documentRef = db.collection("floorPlans").doc(id);
    const document = await documentRef.get();

    if (!document.exists) {
      return res.status(404).json({
        message: "Floor plan not found.",
      });
    }

    const data = document.data();

    // Accept only server-generated UUID filenames.
    if (
      !/^[a-f0-9-]{36}\.(png|jpg|webp|svg)$/.test(
        data.fileName || ""
      )
    ) {
      return res.status(400).json({
        message: "Invalid stored file reference.",
      });
    }

    const filePath = path.join(uploadDirectory, data.fileName);

    await fs.unlink(filePath).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });

    await documentRef.delete();

    return res.json({
      message: "Floor plan deleted successfully.",
    });
  } catch (error) {
    console.error("Delete floor plan error:", error);

    return res.status(500).json({
      message: "Unable to delete floor plan.",
    });
  }
}