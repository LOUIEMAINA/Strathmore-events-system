import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Runs schema.sql against the configured MySQL server.
 * Connects WITHOUT a default database (since schema.sql itself creates it),
 * then executes the full script as a multi-statement query.
 *
 * Usage: npm run db:init
 */
async function init() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true, // required to run the whole .sql file in one go
  });

  try {
    const schemaPath = path.join(__dirname, 'schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');

    console.log('[DB Init] Running schema.sql...');
    await connection.query(schemaSql);
    console.log('[DB Init] Schema created successfully.');

    // Seed one sample venue so event creation can be tested immediately.
    await connection.query(`USE strathmore_events`);

    // Backward-compatible schema hardening for existing databases.
    await connection.query(`
      ALTER TABLE events
      ADD COLUMN IF NOT EXISTS image_url VARCHAR(255) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS max_capacity INT NOT NULL DEFAULT 100,
      ADD COLUMN IF NOT EXISTS club_category VARCHAR(100) NOT NULL DEFAULT 'General'
    `);

    await connection.query(`
      ALTER TABLE registrations
      ADD COLUMN IF NOT EXISTS payment_status ENUM('Pending', 'Paid') NOT NULL DEFAULT 'Pending',
      ADD COLUMN IF NOT EXISTS attendance_status ENUM('Absent', 'Attended') NOT NULL DEFAULT 'Absent',
      ADD COLUMN IF NOT EXISTS phone_number VARCHAR(15) DEFAULT NULL
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS reviews (
        id INT AUTO_INCREMENT PRIMARY KEY,
        event_id INT NOT NULL,
        user_id INT NOT NULL,
        rating TINYINT NOT NULL,
        comment TEXT DEFAULT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_reviews_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
        CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5),
        CONSTRAINT uq_reviews_event_user UNIQUE (event_id, user_id)
      ) ENGINE=InnoDB
    `);

    await connection.query('CREATE INDEX IF NOT EXISTS idx_reviews_event ON reviews(event_id)');
    await connection.query('CREATE INDEX IF NOT EXISTS idx_reviews_user ON reviews(user_id)');

    await connection.query(`
      CREATE TABLE IF NOT EXISTS feedback (
        id INT AUTO_INCREMENT PRIMARY KEY,
        event_id INT NOT NULL,
        user_id INT NOT NULL,
        rating TINYINT NOT NULL,
        comment TEXT DEFAULT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_feedback_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
        CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT chk_feedback_rating CHECK (rating BETWEEN 1 AND 5),
        CONSTRAINT uq_feedback_event_user UNIQUE (event_id, user_id)
      ) ENGINE=InnoDB
    `);

    await connection.query('CREATE INDEX IF NOT EXISTS idx_feedback_event ON feedback(event_id)');
    await connection.query('CREATE INDEX IF NOT EXISTS idx_feedback_user ON feedback(user_id)');

    const [existing] = await connection.query('SELECT id FROM venues LIMIT 1');
    if (existing.length === 0) {
      await connection.query(
        `INSERT INTO venues (room_name, building, venue_type, max_capacity) VALUES (?, ?, ?, ?)`,
        ['Auditorium', 'Main Block', 'on-campus', 200]
      );
      console.log('[DB Init] Seeded a sample venue: Auditorium (capacity 200).');
    }

    console.log('[DB Init] Done.');
  } finally {
    await connection.end();
  }
}

init().catch((err) => {
  console.error('[DB Init] Failed:', err);
  process.exit(1);
});
