// Images are stored in Firestore as data URLs (the free Spark plan has no Cloud Storage), so they are shrunk in the
// browser first: scaled so the longest side is at most maxSide, re-encoded as JPEG at falling quality, and scaled
// down further until the data URL is shorter than maxChars.

const QUALITIES = [0.8, 0.7, 0.6, 0.5, 0.4];

const MAX_SHRINK_STEPS = 6;

// Bigger files are almost certainly not a screenshot or QR code and could exhaust memory on a phone while decoding.
const MAX_INPUT_BYTES = 20 * 1024 * 1024;

const loadImage = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("unreadable image")); };
    img.src = url;
});

/**
 * Returns a JPEG data URL shorter than maxChars, or throws an Error whose message can be shown to the user.
 */
export async function compressImage(file, { maxSide, maxChars }) {
    if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
    if (file.size > MAX_INPUT_BYTES) throw new Error("This image is too large. Please choose an image smaller than 20 MB.");
    let img;
    try {
        img = await loadImage(file);
    } catch {
        throw new Error("This image could not be read. Please choose a JPEG or PNG image.");
    }
    const width = img.naturalWidth, height = img.naturalHeight;
    if (!width || !height) throw new Error("This image could not be read. Please choose a JPEG or PNG image.");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    let scale = Math.min(1, maxSide / Math.max(width, height));
    for (let step = 0; step < MAX_SHRINK_STEPS; step++) {
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        ctx.fillStyle = "#ffffff"; // JPEG has no transparency; without this, transparent areas turn black
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        for (const quality of QUALITIES) {
            const dataUrl = canvas.toDataURL("image/jpeg", quality);
            if (dataUrl.length < maxChars) return dataUrl;
        }
        scale *= 0.75;
    }
    throw new Error("This image could not be made small enough. Please choose a smaller or simpler image.");
}
