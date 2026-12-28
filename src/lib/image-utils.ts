"use client";

import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "@/lib/firebase";

/**
 * Comprime una imagen seleccionada por el usuario (archivo o cámara)
 * a un Blob JPEG ligero con dimensiones controladas.
 */
async function compressImageToBlob(
  file: File,
  maxDimension = 1024,
  quality = 0.82
): Promise<Blob> {
  if (!file.type.startsWith("image/")) {
    throw new Error("El archivo seleccionado no es una imagen válida.");
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("No se pudo procesar la imagen."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("No se pudo inicializar el lienzo de compresión."));
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("No se pudo comprimir la imagen."));
              return;
            }
            resolve(blob);
          },
          "image/jpeg",
          quality
        );
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Comprime una imagen y la sube a Firebase Storage (lebaref-demo)
 * devolviendo su URL de descarga permanente.
 */
export async function uploadCompressedPhotoToStorage(
  file: File,
  folder: "inventario" | "solicitudes",
  maxDimension = 1024,
  quality = 0.82
): Promise<string> {
  const blob = await compressImageToBlob(file, maxDimension, quality);
  const safeBase = file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 32) || "foto";
  const uniqueName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeBase}.jpg`;
  const storageRef = ref(storage, `${folder}/${uniqueName}`);

  await uploadBytes(storageRef, blob, {
    contentType: "image/jpeg",
    cacheControl: "public,max-age=31536000",
  });

  return getDownloadURL(storageRef);
}

/**
 * Comprime una imagen a Data URL (fallback local).
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 640,
  quality = 0.78
): Promise<string> {
  const blob = await compressImageToBlob(file, maxDimension, quality);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo convertir la imagen."));
    reader.onload = () => resolve(String(reader.result || ""));
    reader.readAsDataURL(blob);
  });
}
