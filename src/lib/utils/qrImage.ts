import QRCode from 'qrcode';

/** Genera el código QR como PNG en data URL (sin datos personales). */
export async function generateQrPngDataUrl(text: string, size: number = 512): Promise<string> {
    return QRCode.toDataURL(text, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: size,
    });
}

let detector: any = null;

async function hasNativeQrDetector(): Promise<boolean> {
    const BarcodeDetectorCtor = (globalThis as any).BarcodeDetector;
    if (!BarcodeDetectorCtor) return false;
    try {
        const formats: string[] = await BarcodeDetectorCtor.getSupportedFormats();
        return formats.includes('qr_code');
    } catch {
        return false;
    }
}

/**
 * Intenta decodificar un QR a partir del frame actual del video.
 * Usa BarcodeDetector nativo cuando está disponible y cae a jsQR.
 */
export async function decodeQrFromVideo(video: HTMLVideoElement): Promise<string | null> {
    if (!video || video.readyState < 2 || video.videoWidth === 0) return null;

    if (await hasNativeQrDetector()) {
        try {
            if (!detector) {
                const BarcodeDetectorCtor = (globalThis as any).BarcodeDetector;
                detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
            }
            const codes = await detector.detect(video);
            if (codes && codes.length > 0 && codes[0].rawValue) {
                return String(codes[0].rawValue);
            }
            return null;
        } catch {
            // Si falla el detector nativo, continuar con jsQR.
        }
    }

    const canvas = document.createElement('canvas');
    const width = Math.min(video.videoWidth, 640);
    const height = Math.round((video.videoHeight / video.videoWidth) * width);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const { default: jsQR } = await import('jsqr');
    const result = jsQR(imageData.data, imageData.width, imageData.height);
    return result?.data ?? null;
}

export function dataUrlToBlob(dataUrl: string): Blob {
    const [header, base64] = dataUrl.split(',');
    const mime = header.match(/data:([^;]+)/)?.[1] ?? 'application/octet-stream';
    const binary = atob(base64 ?? '');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
}
