// server/scripts/load_transacciones.js
import { pool } from './conexion_db.js';
import fs from 'fs';
import path from 'path';
import csv from 'csv-parser';

const detectarSeparador = (ruta) => {
  const fd = fs.openSync(ruta, 'r');
  const buf = Buffer.alloc(2048);
  const n = fs.readSync(fd, buf, 0, buf.length, 0);
  fs.closeSync(fd);
  const first = buf.slice(0, n).toString('utf8').split(/\r?\n/, 1)[0] || '';
  return first.includes(';') ? ';' : ',';
};
const norm = (v) => (v == null ? null : (v = String(v).trim()) === '' ? null : v);
const sanitizeHeader = (h) =>
  h.trim().toLowerCase()
    .replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i')
    .replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u').replace(/ñ/g, 'n')
    .replace(/\s+|-/g, '_');
// soporta 'YYYY-MM-DD hh:mm:ss' y variantes razonables
const parseDateTime = (s) => {
  const v = norm(s);
  if (!v) return null;
  // ya en formato correcto
  if (/^\d{4}-\d{2}-\d{2}( |T)\d{2}:\d{2}:\d{2}$/.test(v)) return v.replace('T', ' ');
  // 'YYYY-MM-DD hh:mm' -> añade :00
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v)) return v + ':00';
  return null;
};

const CSV = path.resolve(process.cwd(),
  (process.argv.includes('--file')
    ? process.argv[process.argv.indexOf('--file') + 1]
    : path.join('server', 'data', '06_transacciones.csv'))
);

(async () => {
  try {
    await pool.query('DESCRIBE transacciones');

    if (!fs.existsSync(CSV)) throw new Error(`No se encontró: ${CSV}`);

    // caches: nombre -> id  /  numero_factura -> id  /  numero_identificacion -> id_cliente
    const [pRows] = await pool.query('SELECT id_plataforma, nombre_plataforma FROM plataformas');
    const [eRows] = await pool.query('SELECT id_estado, nombre_estado FROM estados_transaccion');
    const [tRows] = await pool.query('SELECT id_tipo, nombre_tipo FROM tipos_transaccion');
    const [fRows] = await pool.query('SELECT id_factura, numero_factura FROM facturas');
    const [cRows] = await pool.query('SELECT id_cliente, numero_identificacion FROM clientes');

    const plat2id = new Map(pRows.map(r => [String(r.nombre_plataforma).toLowerCase(), r.id_plataforma]));
    const est2id = new Map(eRows.map(r => [String(r.nombre_estado).toLowerCase(), r.id_estado]));
    const tipo2id = new Map(tRows.map(r => [String(r.nombre_tipo).toLowerCase(), r.id_tipo]));
    const nf2id = new Map(fRows.map(r => [String(r.numero_factura).toLowerCase(), r.id_factura]));
    const doc2id = new Map(cRows.map(r => [String(r.numero_identificacion), r.id_cliente]));

    const sep = detectarSeparador(CSV);
    let total = 0, omit = { fk: 0, formato: 0, faltantes: 0 };
    const batch = [];

    const flush = async () => {
      if (!batch.length) return;
      const sql = `
        INSERT INTO transacciones
        (codigo_transaccion, fecha_hora, monto_transaccion, id_estado, id_tipo, id_cliente, id_factura, id_plataforma)
        VALUES ?
        ON DUPLICATE KEY UPDATE
          fecha_hora=VALUES(fecha_hora),
          monto_transaccion=VALUES(monto_transaccion),
          id_estado=VALUES(id_estado),
          id_tipo=VALUES(id_tipo),
          id_cliente=VALUES(id_cliente),
          id_factura=VALUES(id_factura),
          id_plataforma=VALUES(id_plataforma)
      `;
      await pool.query(sql, [batch]);
      total += batch.length; batch.length = 0;
    };

    await new Promise((resolve, reject) => {
      fs.createReadStream(CSV).pipe(
        csv({ separator: sep, mapHeaders: ({ header }) => sanitizeHeader(header) })
      )
        .on('data', (row) => {
          // columnas del dataset original (con alias)
          const codigo = norm(row.id_de_la_transaccion ?? row.codigo_transaccion);
          const fecha = parseDateTime(row.fecha_y_hora_de_la_transaccion ?? row.fecha_hora);
          const monto = Number(norm(row.monto_de_la_transaccion ?? row.monto_transaccion));
          const estadoName = (norm(row.estado_de_la_transaccion ?? row.estado) || '').toLowerCase();
          const tipoName = (norm(row.tipo_de_transaccion ?? row.tipo) || '').toLowerCase();
          const platName = (norm(row.plataforma_utilizada ?? row.plataforma) || '').toLowerCase();
          const numFactura = (norm(row.numero_de_factura ?? row.numero_factura) || '').toLowerCase();
          const docCliente = norm(row.numero_de_identificacion ?? row.numero_identificacion);

          if (!codigo || !fecha || Number.isNaN(monto) || !estadoName || !tipoName || !platName || !numFactura || !docCliente) {
            omit.faltantes++; return;
          }

          const id_estado = est2id.get(estadoName);
          const id_tipo = tipo2id.get(tipoName);
          const id_plataforma = plat2id.get(platName);
          const id_factura = nf2id.get(numFactura);
          const id_cliente = doc2id.get(docCliente);

          if (!id_estado || !id_tipo || !id_plataforma || !id_factura || !id_cliente) {
            omit.fk++; return;
          }

          batch.push([codigo, fecha, monto, id_estado, id_tipo, id_cliente, id_factura, id_plataforma]);
          if (batch.length >= 800) (async () => { await flush(); })().catch(reject);
        })
        .on('end', async () => { await flush(); resolve(); })
        .on('error', reject);
    });

    console.log(`✅ Transacciones procesadas: ${total}  |  ⚠️ Omitidas — FK:${omit.fk} Formato:${omit.formato} Faltantes:${omit.faltantes}`);
  } catch (e) {
    console.error('❌', e.message);
  } finally {
    await pool.end();
  }
})();