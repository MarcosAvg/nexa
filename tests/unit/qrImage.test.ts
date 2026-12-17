import { describe, it, expect } from 'vitest';
import { generateQrPngDataUrl, dataUrlToBlob } from '../../src/lib/utils/qrImage';

describe('utils/qrImage', () => {
    it('genera una imagen PNG en data URL', async () => {
        const url = await generateQrPngDataUrl('https://nexa.example/#/registro-sin-tarjeta?qr=abc');
        expect(url.startsWith('data:image/png;base64,')).toBe(true);
        expect(url.length).toBeGreaterThan(100);
    });

    it('convierte una data URL en Blob con el tipo correcto', async () => {
        const blob = dataUrlToBlob('data:text/plain;base64,aG9sYQ==');
        expect(blob.type).toBe('text/plain');
        expect(await blob.text()).toBe('hola');
    });
});
