const MAX_SIDE = 2000;
const MAX_BYTES = 8 * 1024 * 1024;

export type DocumentPayload = { mimeType: string; data: string };

async function toBase64(blob: Blob): Promise<string> {
    const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
    return url.slice(url.indexOf(',') + 1);
}

/** Prepara una foto o PDF para que lo lea la IA. Las fotos se achican: viajan más rápido y se leen igual. */
export async function readDocument(file: File): Promise<DocumentPayload | { error: string }> {
    try {
        if (file.type === 'application/pdf') {
            if (file.size > MAX_BYTES) return { error: 'El PDF supera los 8 MB.' };
            return { mimeType: file.type, data: await toBase64(file) };
        }
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
        if (!blob) return { error: 'No pudimos leer la foto.' };
        return { mimeType: 'image/jpeg', data: await toBase64(blob) };
    } catch {
        return { error: 'No pudimos leer ese archivo. Usa una foto JPG o PNG, o un PDF.' };
    }
}
