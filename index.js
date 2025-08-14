// --- CRUD de CLIENTES ----------------------------------------------------
// Requiere tabla clientes con los campos mencionados arriba.

import express from 'express';
import { pool } from './server/scripts/conexion_db.js';

const app = express();
app.use(express.json());

// Salud
app.get('/', (_req, res) => res.send('API OK'));

/* =========================================================================
   GET /clientes
   Lista todos los clientes (últimos primero)
   =======================================================================*/
app.get('/clientes', async (_req, res) => {
    try {
        const sql = `
      SELECT
        id_cliente,
        nombre_completo,
        numero_identificacion,
        direccion,
        telefono,
        correo,
        creado_en,
        actualizado_en
      FROM clientes
      ORDER BY id_cliente DESC
    `;
        const [rows] = await pool.query(sql);
        res.json(rows);
    } catch (err) {
        console.error('GET /clientes:', err.message);
        res.status(500).json({ error: 'Error interno' });
    }
});

/* =========================================================================
   GET /clientes/:id
   Un cliente por id
   =======================================================================*/
app.get('/clientes/:id', async (req, res) => {
    try {
        const sql = `
      SELECT
        id_cliente,
        nombre_completo,
        numero_identificacion,
        direccion,
        telefono,
        correo,
        creado_en,
        actualizado_en
      FROM clientes
      WHERE id_cliente = ?
      LIMIT 1
    `;
        const [rows] = await pool.query(sql, [req.params.id]);
        if (rows.length === 0) return res.status(404).json({ error: 'No encontrado' });
        res.json(rows[0]);
    } catch (err) {
        console.error('GET /clientes/:id:', err.message);
        res.status(500).json({ error: 'Error interno' });
    }
});

/* =========================================================================
   POST /clientes
   Crea un cliente.
   Requiere: nombre_completo, numero_identificacion
   Opcional: direccion, telefono, correo
   =======================================================================*/
app.post('/clientes', async (req, res) => {
    try {
        const { nombre_completo, numero_identificacion, direccion, telefono, correo } = req.body;

        if (!nombre_completo || !numero_identificacion) {
            return res.status(400).json({
                error: 'nombre_completo y numero_identificacion son obligatorios'
            });
        }

        const sql = `
      INSERT INTO clientes (nombre_completo, numero_identificacion, direccion, telefono, correo)
      VALUES (?, ?, ?, ?, ?)
    `;
        const vals = [
            String(nombre_completo).trim(),
            String(numero_identificacion).trim(),
            direccion ?? null,
            telefono ?? null,
            correo ?? null
        ];

        const [r] = await pool.query(sql, vals);
        return res.status(201).json({ id_cliente: r.insertId });
    } catch (err) {
        // 1062 -> UNIQUE (numero_identificacion o correo)
        if (err?.errno === 1062) {
            const msg =
                err.message.includes('numero_identificacion') ? 'Número de identificación ya registrado' :
                    err.message.includes('correo') ? 'Correo ya registrado' :
                        'Dato duplicado';
            return res.status(409).json({ error: msg });
        }
        if (err?.errno === 1406) return res.status(400).json({ error: 'Algún campo excede la longitud permitida' });
        if (err?.errno === 1048) return res.status(400).json({ error: 'Falta un campo requerido (NOT NULL)' });
        console.error('POST /clientes:', err.message);
        return res.status(500).json({ error: 'Error interno' });
    }
});

/* =========================================================================
   PUT /clientes/:id
   Actualiza parcialmente. COALESCE conserva lo existente si envías null.
   =======================================================================*/
app.put('/clientes/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { nombre_completo, numero_identificacion, direccion, telefono, correo } = req.body;

        if (
            nombre_completo === undefined &&
            numero_identificacion === undefined &&
            direccion === undefined &&
            telefono === undefined &&
            correo === undefined
        ) {
            return res.status(400).json({ error: 'No se recibió ningún campo para actualizar' });
        }

        const sql = `
      UPDATE clientes SET
        nombre_completo       = COALESCE(?, nombre_completo),
        numero_identificacion = COALESCE(?, numero_identificacion),
        direccion             = COALESCE(?, direccion),
        telefono              = COALESCE(?, telefono),
        correo                = COALESCE(?, correo)
      WHERE id_cliente = ?
    `;
        const vals = [
            nombre_completo ?? null,
            numero_identificacion ?? null,
            direccion ?? null,
            telefono ?? null,
            correo ?? null,
            id
        ];

        const [r] = await pool.query(sql, vals);
        if (r.affectedRows === 0) return res.status(404).json({ error: 'No encontrado' });
        res.json({ affected: r.affectedRows });
    } catch (err) {
        if (err?.errno === 1062) {
            const msg =
                err.message.includes('numero_identificacion') ? 'Número de identificación ya registrado' :
                    err.message.includes('correo') ? 'Correo ya registrado' :
                        'Dato duplicado';
            return res.status(409).json({ error: msg });
        }
        if (err?.errno === 1406) return res.status(400).json({ error: 'Algún campo excede la longitud permitida' });
        console.error('PUT /clientes/:id:', err.message);
        return res.status(500).json({ error: 'Error interno' });
    }
});

/* =========================================================================
   DELETE /clientes/:id
   Elimina un cliente por id (puede fallar si está referenciado: errno 1451)
   =======================================================================*/
app.delete('/clientes/:id', async (req, res) => {
    try {
        const [r] = await pool.query('DELETE FROM clientes WHERE id_cliente = ?', [req.params.id]);
        if (r.affectedRows === 0) return res.status(404).json({ error: 'No encontrado' });
        res.json({ affected: r.affectedRows });
    } catch (err) {
        if (err?.errno === 1451) {
            return res.status(400).json({ error: 'No se puede eliminar: registro referenciado por otra tabla' });
        }
        console.error('DELETE /clientes/:id:', err.message);
        res.status(500).json({ error: 'Error interno' });
    }
});

/* =========================================================================
   Arranque del servidor
   =======================================================================*/
app.listen(3000, () => {
    console.log('Servidor corriendo en http://localhost:3000');
});