// server/scripts/conexion_db.js
import mysql from 'mysql2/promise';
import { pathToFileURL } from 'url';

export const pool = mysql.createPool({
    host: '127.0.0.1',     // o localhost            // cambia si usas otro puerto
    user: 'admin1',
    password: 'Qwe.123*',
    database: 'pagos_fintech', // <- tu schema
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: 'utf8mb4'
});

// Ejecuta una prueba si corres este archivo directamente
const isMain = process.argv[1] && (import.meta.url === pathToFileURL(process.argv[1]).href);
if (isMain) {
    (async () => {
        try {
            const conn = await pool.getConnection();
            console.log('✅ Conexión a la base de datos exitosa');
            conn.release();
        } catch (e) {
            console.error('❌ Error al conectar con la base de datos:', e.message);
        } finally {
            await pool.end();
        }
    })();
}