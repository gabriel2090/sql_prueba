// server/scripts/load_all.js
import { spawn } from "child_process";
import path from "path";

const loaders = [
    "load_plataformas.js",
    "load_estados.js",
    "load_tipos.js",
    "load_clientes.js",
    "load_facturas.js",
    "load_transacciones.js",
];

const runLoader = (file) => {
    return new Promise((resolve, reject) => {
        console.log(`\n🚀 Ejecutando ${file} ...`);
        const child = spawn("node", [path.join("server", "scripts", file)], {
            stdio: "inherit",
        });
        child.on("close", (code) => {
            if (code === 0) {
                console.log(`✅ ${file} completado.`);
                resolve();
            } else {
                reject(new Error(`${file} terminó con código ${code}`));
            }
        });
    });
};

(async () => {
    const start = Date.now();
    try {
        for (const loader of loaders) {
            await runLoader(loader);
        }
        const elapsed = ((Date.now() - start) / 1000).toFixed(2);
        console.log(`\n🎉 Carga completa en ${elapsed} segundos.`);
    } catch (err) {
        console.error(`❌ Error: ${err.message}`);
        process.exit(1);
    }
})();
