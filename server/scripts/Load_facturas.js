// server/scripts/Load_facturas.js
import { pool } from './conexion_db.js'; // cambia a '../conexion_db.js' si corresponde
import fs from 'fs';
import path from 'path';
import csv from 'csv-parser';

/* ---------- utilidades ---------- */
const detectarSeparador = (ruta) => {
    const fd = fs.openSync(ruta, 'r');
    const buf = Buffer.alloc(1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const first = buf.slice(0, n).toString('utf8').split(/\r?\n/, 1)[0] || '';
    return first.includes(';') ? ';' : ',';
};

const norm = (v) => (v == null ? null : (v = String(v).trim()) === '' ? null : v);

const parseMoney = (raw) => {
    if (raw == null) return null;
    let s = String(raw).trim();
    if (!s) return null;
    // deja solo dígitos, signos y separadores
    s = s.replace(/[^\d,.\-]/g, '');
    const hasComma = s.includes(',');
    const hasDot = s.includes('.');
    if (hasComma && hasDot) {
        const lastComma = s.lastIndexOf(',');
        const lastDot = s.lastIndexOf('.');
        if (lastComma > lastDot) { s = s.replace(/\./g, ''); s = s.replace(',', '.'); }
        else { s = s.replace(/,/g, ''); }
    } else if (hasComma) {
        s = s.replace(/\./g, '');
        s = s.replace(',', '.');
    } else {
        s = s.replace(/,/g, '');
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
};

const sanitizeHeader = (h) =>
    h.trim().toLowerCase()
        .replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i')
        .replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u').replace(/ñ/g, 'n')
        .replace(/\s+|-/g, '_');

const getCol = (row, ...cands) => {
    for (const c of cands) {
        if (row[c] != null && String(row[c]).trim() !== '') return row[c];
    }
    return null;
};

/* ---------- ruta CSV ---------- */
const CSV = path.resolve(
    process.cwd(),
    (process.argv.includes('--file')
        ? process.argv[process.argv.indexOf('--file') + 1]
        : path.join('server', 'data', '05_facturas.csv'))
);

(async () => {
    // contadores
    let createdPlat = 0;
    let insertedOrUpdated = 0;
    const omitReasons = { numero: 0, periodo: 0, fact: 0, plat: 0, rango: 0 };

    try {
        await pool.query('DESCRIBE facturas');
        await pool.query('DESCRIBE plataformas');
        if (!fs.existsSync(CSV)) throw new Error(No se encontró: ${ CSV });

        // 1) Leer TODO el CSV a memoria (para crear plataformas faltantes antes)
        const sep = detectarSeparador(CSV);
        const rows = await new Promise((resolve, reject) => {
            const acc = [];
            let loggedHeaders = false;
            fs.createReadStream(CSV)
                .pipe(csv({ separator: sep, mapHeaders: ({ header }) => sanitizeHeader(header) }))
                .on('data', (row) => {
                    if (!loggedHeaders) { console.log('Encabezados detectados:', Object.keys(row)); loggedHeaders = true; }
                    acc.push(row);
                })
                .on('end', () => resolve(acc))
                .on('error', reject);
        });

        // 2) Parsear/validar filas y recolectar ids de plataforma usados
        const parsed = [];
        const platIdsUsed = new Set(); // tinyint unsigned → 1..255
        const periodoRegex = /^\d{4}-\d{2}$/;

        for (const row of rows) {
            const numero = norm(getCol(row, 'numero_factura', 'numero'));
            const periodo = norm(getCol(row, 'periodo_facturacion', 'periodo'));
            const fact = parseMoney(getCol(row, 'monto_facturado', 'facturado', 'valor_facturado'));
            const pagIn = getCol(row, 'monto_pagado', 'pagado', 'valor_pagado');
            const pag = pagIn == null ? null : parseMoney(pagIn);
            const idRaw = getCol(row, 'id_plataforma', 'plataforma_id', 'idplat');
            const idPlat = idRaw == null ? null : Number(String(idRaw).trim());

            // validaciones
            if (!numero) { omitReasons.numero++; continue; }
            if (!periodo || !periodoRegex.test(periodo)) { omitReasons.periodo++; continue; }
            if (fact == null) { omitReasons.fact++; continue; }
            if (!Number.isFinite(idPlat)) { omitReasons.plat++; continue; }
            if (idPlat <= 0 || idPlat > 255) { omitReasons.rango++; continue; } // TINYINT UNSIGNED

            parsed.push([numero, periodo, fact, (pag == null ? null : pag), idPlat]);
            platIdsUsed.add(idPlat);
        }

        if (parsed.length === 0) {
            console.log('⚠️ No hay filas válidas para insertar después de validar encabezados/formatos.');
            console.log(Motivos de omisión => numero: ${ omitReasons.numero }, periodo: ${ omitReasons.periodo }, fact: ${ omitReasons.fact }, plataforma: ${ omitReasons.plat }, fuera_rango: ${ omitReasons.rango });
            return;
        }

        // 3) Averiguar cuáles plataformas ya existen y cuáles faltan
        const [existing] = await pool.query('SELECT id_plataforma FROM plataformas WHERE id_plataforma IN (?)', [Array.from(platIdsUsed)]);
        const existingSet = new Set(existing.map(r => Number(r.id_plataforma)));
        const missing = Array.from(platIdsUsed).filter(id => !existingSet.has(id));

        // 4) Crear plataformas faltantes (AUTO_<id>) ANTES de insertar facturas
        if (missing.length > 0) {
            const values = missing.map(id => [id, AUTO_${ id }]);
            // Nota: nombre_plataforma debe ser UNIQUE si tienes ese índice; AUTO_<id> evita colisiones
            await pool.query(
                `INSERT INTO plataformas (id_plataforma, nombre_plataforma)
         VALUES ?
         ON DUPLICATE KEY UPDATE nombre_plataforma = nombre_plataforma`,
                [values]
            );
            createdPlat = values.length;
            console.log('Plataformas creadas (AUTO):', missing.join(', '));
        }

        // 5) Insertar/actualizar facturas en lotes apoyándonos en UNIQUE(numero_factura)
        const BATCH = 800;
        for (let i = 0; i < parsed.length; i += BATCH) {
            const slice = parsed.slice(i, i + BATCH);
            await pool.query(
                `INSERT INTO facturas (numero_factura, periodo_facturacion, monto_facturado, monto_pagado, id_plataforma)
         VALUES ?
         ON DUPLICATE KEY UPDATE
           periodo_facturacion = VALUES(periodo_facturacion),
           monto_facturado     = VALUES(monto_facturado),
           monto_pagado        = VALUES(monto_pagado),
           id_plataforma       = VALUES(id_plataforma)`,
                [slice]
            );
            insertedOrUpdated += slice.length;
        }

        console.log('✅ Plataformas creadas automáticamente: ${ createdPlat }');
        console.log('✅ Facturas insertadas / actualizadas: ${ insertedOrUpdated }');
        if (Object.values(omitReasons).some(v => v > 0)) {
            console.log('
        ⚠️ Omitidas por validación => numero: ${ omitReasons.numero }, periodo: ${ omitReasons.periodo }, fact: ${ omitReasons.fact }, plataforma: ${ omitReasons.plat }, fuera_rango: ${ omitReasons.rango }
            ');
        }
    } catch (e) {
        console.error('❌ Error:', e.message);
    } finally {
        await pool.end();
    }
})();