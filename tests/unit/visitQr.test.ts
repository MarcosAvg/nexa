import { describe, it, expect } from 'vitest';
import { parseVisitQr, mapVisitVerificationResponse } from '../../src/lib/utils/visitQr';

const ACCEPTED_URL = 'https://mioficina.nl.gob.mx/web/RegistroVisitas/VerificarVisita/171226T213600000071';
const REJECTED_URL = 'https://mioficina.nl.gob.mx/web/RegistroVisitas/VerificarVisita/151226T200000000241';

describe('utils/visitQr / parser', () => {
    it('extrae el folio de una URL de verificación de Mi Oficina', () => {
        expect(parseVisitQr(ACCEPTED_URL)).toBe('171226T213600000071');
        expect(parseVisitQr(REJECTED_URL)).toBe('151226T200000000241');
    });

    it('ignora espacios alrededor de la URL', () => {
        expect(parseVisitQr(`  ${ACCEPTED_URL}  `)).toBe('171226T213600000071');
    });

    it('rechaza URLs de otros dominios, rutas o protocolos', () => {
        expect(
            parseVisitQr('https://example.com/web/RegistroVisitas/VerificarVisita/171226T213600000071'),
        ).toBeNull();
        expect(parseVisitQr('https://mioficina.nl.gob.mx/web/OtraRuta/171226T213600000071')).toBeNull();
        expect(parseVisitQr('http://mioficina.nl.gob.mx/web/RegistroVisitas/VerificarVisita/123')).toBeNull();
        expect(parseVisitQr('no es una url')).toBeNull();
    });

    it('no confunde el QR interno de acceso temporal con el externo', () => {
        expect(parseVisitQr('https://nexa.example/#/registro-sin-tarjeta?qr=' + 'A'.repeat(43))).toBeNull();
    });
});

describe('utils/visitQr / mapeo de respuesta', () => {
    it('mapea una visita aceptada', () => {
        const result = mapVisitVerificationResponse(
            [
                {
                    nombre: 'EMPRESAS',
                    nombreUsuario: 'HECTOR SILVERIO BARRIENTOS MATAMOROS',
                    motivoVisita: 'ENTREGA DE DOCUMENTOS',
                    ubicacion: 'Torre Administrativa',
                    piso: 12,
                    fecha: '2026-12-17T00:00:00',
                    hora: '21:36:00',
                    folio: '171226T213600000071',
                    acompanantes: 0,
                    registra: 'BRAYAN SEBASTIAN RICO VARGAS',
                    valido: 1,
                },
            ],
            '171226T213600000071',
        );
        expect(result.status).toBe('accepted');
        expect(result.fields).toMatchObject({
            visitorName: 'HECTOR SILVERIO BARRIENTOS MATAMOROS',
            entity: 'EMPRESAS',
            reason: 'ENTREGA DE DOCUMENTOS',
            location: 'Torre Administrativa',
            floor: '12',
            date: '2026-12-17',
            time: '21:36',
            folio: '171226T213600000071',
            companions: 0,
            registeredBy: 'BRAYAN SEBASTIAN RICO VARGAS',
        });
    });

    it('mapea una visita rechazada', () => {
        const result = mapVisitVerificationResponse(
            [
                {
                    nombre: 'SECRETARIA DE ECONOMIA',
                    nombreUsuario: 'Eugenio Medina Platas',
                    motivoVisita: 'Personal sin acceso',
                    ubicacion: 'Torre Administrativa',
                    piso: 13,
                    fecha: '2026-12-16T00:00:00',
                    hora: '20:00:00',
                    folio: '151226T200000000241',
                    acompanantes: 2,
                    registra: 'MARIA DEL ROSARIO GUZMAN LIMON',
                    valido: 0,
                },
            ],
            '151226T200000000241',
        );
        expect(result.status).toBe('rejected');
        expect(result.fields.folio).toBe('151226T200000000241');
        expect(result.fields.companions).toBe(2);
    });

    it('marca no encontrada cuando el arreglo está vacío', () => {
        const result = mapVisitVerificationResponse([], 'FOLIO-1');
        expect(result.status).toBe('not_found');
        expect(result.fields.folio).toBe('FOLIO-1');
    });

    it('marca respuesta inválida si el payload no es un arreglo', () => {
        const result = mapVisitVerificationResponse({ error: 'nope' }, 'FOLIO-1');
        expect(result.status).toBe('invalid_response');
    });
});
