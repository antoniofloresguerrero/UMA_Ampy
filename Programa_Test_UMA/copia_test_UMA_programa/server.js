const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// CONFIGURACIÓN DE CONEXIÓN CON TUS CREDENCIALES COMPROBADAS
const db = mysql.createPool({
    host: '127.0.0.1', 
    port: 3306,
    user: 'fantasy_user',
    password: 'fantasy123',
    database: 'uma_oposiciones_db',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// TEST DE CONEXIÓN INMEDIATO AL ARRANCAR (SIN NAVEGADOR)
db.query('SELECT * FROM temas ORDER BY id ASC', (err, results) => {
    console.log("\n🔍 ==================== DIAGNÓSTICO EN TIEMPO REAL ====================");
    if (err) {
        console.log("❌ ERROR ENCONTRADO EN MYSQL:");
        console.log("-> Código del Fallo:", err.code);
        console.log("-> Mensaje Completo:", err.message);
    } else {
        console.log("⚡ ¡CONEXIÓN PERFECTA! Se han leído " + results.length + " temas con éxito.");
    }
    console.log("=======================================================================\n");
});

// --- RUTA CRUD 1: LEER TEMAS ---
app.get('/api/temas', (req, res) => {
    db.query('SELECT * FROM temas ORDER BY id ASC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// --- RUTA CRUD 2: GENERAR EXAMEN ---
app.post('/api/test/generar', (req, res) => {
    const { temasIds, limite, filtro } = req.body;
    let query = 'SELECT p.*, t.nombre as nombre_tema FROM preguntas p JOIN temas t ON p.tema_id = t.id WHERE 1=1';
    let queryParams = [];
    if (temasIds && temasIds.length > 0) {
        query += ` AND p.tema_id IN (${temasIds.map(() => '?').join(',')})`;
        queryParams = queryParams.concat(temasIds);
    }
    db.query(query, queryParams, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        let poolFiltrado = results;
        if (filtro && filtro.trim() !== "") {
            let keywords = filtro.replace(/,/g, " ").toLowerCase().split(/\s+/).filter(w => w.length > 0);
            poolFiltrado = poolFiltrado.filter(item => {
                let txtQuestion = (item.enunciado || "").toLowerCase();
                let txtOptions = (item.opcion_a + " " + item.opcion_b + " " + item.opcion_c + " " + item.opcion_d).toLowerCase();
                return keywords.every(kw => txtQuestion.includes(kw) || txtOptions.includes(kw));
            });
        }
        poolFiltrado.sort(() => Math.random() - 0.5);
        res.json(poolFiltrado.slice(0, parseInt(limite) || 10));
    });
});

// --- RUTA CRUD 3: GUARDAR TEST ---
app.post('/api/test/guardar', (req, res) => {
    const { total_preguntas, aciertos, fallos, no_contestadas, nota_final, tiempo_empleado_segundos, detalles } = req.body;
    db.query(
        'INSERT INTO historial_tests (total_preguntas, aciertos, fallos, no_contestadas, nota_final, tiempo_empleado_segundos) VALUES (?, ?, ?, ?, ?, ?)',
        [total_preguntas, aciertos, fallos, no_contestadas, nota_final, tiempo_empleado_segundos],
        (err, result) => {
            if (err) return res.status(500).json({ error: err.message });
            const insertId = result.insertId;
            if (detalles && detalles.length > 0) {
                let valuesDetails = detalles.map(d => [insertId, d.pregunta_id, d.respuesta_usuario, d.es_correcta]);
                db.query('INSERT INTO detalle_test_preguntas (test_id, pregunta_id, respuesta_usuario, es_correcta) VALUES ?', [valuesDetails], (errDet) => {
                    if (errDet) return res.status(500).json({ error: errDet.message });
                    res.json({ success: true, test_id: insertId });
                });
            } else {
                res.json({ success: true, test_id: insertId });
            }
        }
    );
});
// --- RUTA CRUD 4 REPARADA: RECOGER PREGUNTAS SÓLO FALLOS COMO TIPO GET ---
app.get('/api/test/fallos', (req, res) => {
    let query = `
        SELECT DISTINCT p.*, t.nombre as nombre_tema 
        FROM preguntas p 
        JOIN temas t ON p.tema_id = t.id
        JOIN detalle_test_preguntas d ON p.id = d.pregunta_id
        WHERE d.es_correcta = 0 OR d.respuesta_usuario = 'N'`;
    
    db.query(query, (err, results) => {
        if (err) {
            console.error('Error al recuperar fallos:', err);
            return res.status(500).json({ error: err.message });
        }
        res.json(results);
    });
});

// --- RUTA CRUD COMPLEMENTARIA: LEER EL HISTORIAL DESDE LA BASE DE DATOS ---
app.get('/api/historial', (req, res) => {
    db.query('SELECT * FROM historial_tests ORDER BY fecha_realizacion DESC', (err, results) => {
        if (err) {
            console.error('Error al leer historial:', err);
            return res.status(500).json({ error: err.message });
        }
        res.json(results);
    });
});

// --- RUTA CRUD COMPLEMENTARIA: LEER DETALLES DE UN TEST ESPECÍFICO POR ID ---
app.get('/api/historial/:id', (req, res) => {
    const testId = req.params.id;
    // Buscamos las preguntas del test donde el usuario falló ('B','C','D') o no contestó ('N')
    let query = `
        SELECT p.*, t.nombre as nombre_tema 
        FROM preguntas p
        JOIN temas t ON p.tema_id = t.id
        JOIN detalle_test_preguntas d ON p.id = d.pregunta_id
        WHERE d.test_id = ? AND d.es_correcta = 0`;
    
    db.query(query, [testId], (err, results) => {
        if (err) {
            console.error('Error al recuperar detalles del test:', err);
            return res.status(500).json({ error: err.message });
        }
        res.json(results);
    });
});
// cambios

app.listen(3000, () => console.log('🚀 Servidor CRUD corriendo en http://localhost:3000'));
