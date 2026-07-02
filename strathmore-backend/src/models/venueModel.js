import pool from '../config/db.js';

export async function getAllVenues() {
  const [rows] = await pool.query('SELECT * FROM venues ORDER BY building, room_name');
  return rows;
}

export async function getVenueById(venueId) {
  const [rows] = await pool.query('SELECT * FROM venues WHERE id = ? LIMIT 1', [venueId]);
  return rows[0] || null;
}

export async function createVenue({ roomName, building, venueType, onlineLink, maxCapacity }) {
  const [result] = await pool.query(
    `INSERT INTO venues (room_name, building, venue_type, online_link, max_capacity)
     VALUES (?, ?, ?, ?, ?)`,
    [roomName || null, building || null, venueType, onlineLink || null, maxCapacity]
  );
  return getVenueById(result.insertId);
}
