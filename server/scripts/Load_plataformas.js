import { pool } from "./conexion_db.js";
import fs from "fs";
import path from "path";
import csv from "csv-parser";

const CSV = path.resolve(process.cwd(), "server", "data", "02_plataformas.csv");

(async () => {
    let totalRowsRead = 0;
    let totalRowsQueued = 0;
    try {
        if (!fs.existsSync(CSV)) throw new Error(`File not found: ${ CSV }`);

        // Deduplicación por nombre_plataforma dentro del batch:
        // si llega el mismo nombre varias veces, nos quedamos con el último id (ajústalo si prefieres el primero)
        const mapByNombre = new Map();

        const BATCH_SIZE = 1000;

        const flush = async () => {
            if (mapByNombre.size === 0) return;

            // Construir el batch único por nombre
            const batch = Array.from(mapByNombre.values()); // [[id, nombre], ...]
            mapByNombre.clear();

            const sql = `
        INSERT INTO plataformas (id_plataforma, nombre_plataforma)
        VALUES ?
        ON DUPLICATE KEY UPDATE
          nombre_plataforma = VALUES(nombre_plataforma)
      `;

            try {
                console.log(`Flushing ${ batch.length } items}`);
                // mysql2/promise: devuelve [result] y [fields]
                const [result] = await pool.query(sql, [batch]);
                // result.affectedRows incluye inserts + updates*2 en ON DUPLICATE (propio de MySQL)
            } catch (e) {
                console.error("❌ Error executing batch flush:", e.message);
            }

            totalRowsQueued += batch.length;
        };

        await new Promise((resolve, reject) => {
            const stream = fs.createReadStream(CSV)
                .pipe(csv());

            stream
                .on("data", async (row) => {
                    totalRowsRead++;
                    const id = Number.parseInt(row.id_plataforma, 10);
                    const nombre = (row.nombre_plataforma || "").trim();

                    if (!nombre || Number.isNaN(id)) {
                        console.warn(`Skipping invalid row: ${ JSON.stringify(row) }`);
                        return;
                    }

                    // Guardamos por nombre; esto evita duplicados dentro del mismo INSERT
                    mapByNombre.set(nombre, [id, nombre]);

                    // Cuando el map crece, hacemos flush
                    if (mapByNombre.size >= BATCH_SIZE) {
                        stream.pause();
                        try {
                            await flush();
                        } catch (e) {
                            return reject(e);
                        } finally {
                            stream.resume();
                        }
                    }
                })
                .on("end", async () => {
                    try {
                        await flush();
                        resolve();
                    } catch (e) {
                        reject(e);
                    }
                })
                .on("error", (err) => {
                    console.error("Error reading CSV file:", err.message);
                    reject(err);
                });
        });

    } catch (e) {
        console.error("❌ An error occurred:", e.message);
    } finally {
        await pool.end();
    }
})();