const mysql = require('mysql2/promise');
require('dotenv').config();

const config = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'eventsyncro'
};

const pool = mysql.createPool({
    host: config.host,
    user: config.user,
    password: config.password,
    database: config.database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

async function initDB() {
    try {
        console.log(`Checking connection to MySQL...`);

        // Check if database exists
        const connection = await mysql.createConnection({
            host: config.host,
            user: config.user,
            password: config.password
        });
        await connection.query(`CREATE DATABASE IF NOT EXISTS \`${config.database}\``);
        await connection.end();

        console.log(`Connected to MySQL database: ${config.database}`);

        // Create Tables
        const con = await pool.getConnection();
        try {
            await con.query(`
                CREATE TABLE IF NOT EXISTS users (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    username VARCHAR(255) UNIQUE NOT NULL,
                    email VARCHAR(255) UNIQUE NOT NULL,
                    password_hash VARCHAR(255) NOT NULL,
                    avatar_color VARCHAR(7) NOT NULL DEFAULT '#6c63ff',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            await con.query(`
                CREATE TABLE IF NOT EXISTS events (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    title VARCHAR(255) NOT NULL,
                    description TEXT,
                    date VARCHAR(20) NOT NULL,
                    time VARCHAR(20) NOT NULL,
                    location VARCHAR(255),
                    category VARCHAR(50) DEFAULT 'general',
                    created_by INT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
                )
            `);

            await con.query(`
                CREATE TABLE IF NOT EXISTS participants (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    event_id INT NOT NULL,
                    user_id INT NOT NULL,
                    status VARCHAR(20) DEFAULT 'pending',
                    invited_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    responded_at DATETIME,
                    UNIQUE(event_id, user_id),
                    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                )
            `);
            console.log('Database tables verified/created successfully.');
        } finally {
            con.release();
        }
    } catch (error) {
        console.error('MySQL connection/initialization error:', error.message);
    }
}

// Initial call
// Removed: initDB(); (it's now called in server.js)

// Export the "better-sqlite3" style wrapper
module.exports = {
    pool,
    initDB,
    prepare(sql) {
        // Convert SQLite ? to MySQL ? (already the same)
        // Convert TEXT to LONGTEXT or TEXT (already the same)
        // Convert SQLite specific things if needed
        return {
            async all(...params) {
                const [rows] = await pool.execute(sql, params);
                return rows;
            },
            async get(...params) {
                const [rows] = await pool.execute(sql, params);
                return rows[0];
            },
            async run(...params) {
                const [result] = await pool.execute(sql, params);
                return result || {};
            }
        };
    }
};
