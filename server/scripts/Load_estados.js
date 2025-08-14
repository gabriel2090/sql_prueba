// server/scripts/load_estados.js
import { pool } from "./conexion_db.js";
import fs from "fs";
import path from "path";
import csv from "csv-parser";

const detectarSeparador = (ruta) => {
    const fd = fs.openSync(ruta, "r");
    const buf = Buffer.alloc(1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const first = buf.slice(0, n).toString("utf8").split(/\r?\n/, 1)[0] || "";
    return first.includes(";") ? ";" : ",";
};
const norm = (v) =>
    v == null ? null : (v = String(v).trim()) === "" ? null : v;
const sanitizeHeader = (h) =>
    h
        .trim()
        .toLowerCase()
        .replace(/[áàä]/g, "a")
        .replace(/[éèë]/g, "e")
        .replace(/[íìï]/g, "i")
        .replace(/[óòö]/g, "o")
        .replace(/[úùü]/g, "u")
        .replace(/ñ/g, "n")
        .replace(/\s+|-/g, "_");

const CSV = path.resolve(
    process.cwd(),
    process.argv.includes("--file")
        ? process.argv[process.argv.indexOf("--file") + 1]
        : path.join("server", "data", "03_estados.csv")
);

(async () => {
    try {
        await pool.query("DESCRIBE estados_transaccion");
        if (!fs.existsSync(CSV)) throw new Error(`No se encontró: ${CSV}`);

        const sep = detectarSeparador(CSV);
        let total = 0;
        const batch = [];

        const flush = async () => {
            if (!batch.length) return;
            const sql = `
        INSERT INTO estados_transaccion (nombre_estado)
        VALUES ?
        ON DUPLICATE KEY UPDATE nombre_estado = VALUES(nombre_estado)
      `;
            await pool.query(sql, [batch]);
            total += batch.length;
            batch.length = 0;
        };

        await new Promise((resolve, reject) => {
            fs.createReadStream(CSV)
                .pipe(
                    csv({
                        separator: sep,
                        mapHeaders: ({ header }) => sanitizeHeader(header),
                    })
                )
                .on("data", (row) => {
                    const nombre = norm(
                        row.nombre_estado ?? row.estado_de_la_transaccion
                    );
                    if (!nombre) return;
                    batch.push([nombre]);
                    if (batch.length >= 1000)
                        (async () => {
                            await flush();
                        })().catch(reject);
                })
                .on("end", async () => {
                    await flush();
                    resolve();
                })
                .on("error", reject);
        });

        console.log(`✅ Estados procesados: ${total}`);
    } catch (e) {
        console.error("❌", e.message);
    } finally {
        await pool.end();
    }
})();
