CREATE DATABASE IF NOT EXISTS strathmore_events;
USE strathmore_events;

-- ==========================================
-- 1. LOOKUP TABLES (Strict Full Normalization)
-- ==========================================
CREATE TABLE roles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    role_name VARCHAR(50) UNIQUE NOT NULL
);

CREATE TABLE statuses (
    id INT AUTO_INCREMENT PRIMARY KEY,
    status_name VARCHAR(50) UNIQUE NOT NULL
);

CREATE TABLE categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    category_name VARCHAR(100) UNIQUE NOT NULL
);

-- ==========================================
-- 2. CORE ENTITY TABLES
-- ==========================================
CREATE TABLE users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    role_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE venues (
    id INT AUTO_INCREMENT PRIMARY KEY,
    room_number VARCHAR(100) NOT NULL,
    building_name VARCHAR(255) NOT NULL,
    max_capacity INT NOT NULL
);

-- ==========================================
-- 3. TRANSACTIONAL RELATIONSHIP TABLES
-- ==========================================
CREATE TABLE events (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    category_id INT NOT NULL,
    status_id INT NOT NULL,
    event_date DATETIME NOT NULL,
    leader_id INT NOT NULL,
    venue_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (status_id) REFERENCES statuses(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (leader_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE registrations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    event_id INT NOT NULL,
    status_id INT NOT NULL,
    qr_code LONGTEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (status_id) REFERENCES statuses(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    UNIQUE KEY unique_user_event (user_id, event_id)
);

-- ==========================================
-- 4. SYSTEM INITIAL SEED DATA (Demo-Ready)
-- ==========================================
INSERT INTO roles (role_name) VALUES ('Admin'), ('Club Leader'), ('Student');

INSERT INTO categories (category_name) VALUES ('Tech'), ('Sports'), ('Arts'), ('Social');

-- Status list matching your document state-machine specifications
INSERT INTO statuses (status_name) VALUES 
('Draft'), ('Pending Approval'), ('Active/Published'), ('Full'), ('Completed'), ('Cancelled'), ('Checked In'), ('Waitlisted');

INSERT INTO venues (room_number, building_name, max_capacity) VALUES 
('Auditorium 1', 'Strathmore Student Center (STC)', 200),
('Lab 4', 'School of Computing and Engineering Sciences (SCES)', 3); -- Small capacity to demo waitlisting!

-- Pre-seed system developers as Administrators
INSERT INTO users (email, name, role_id) VALUES 
('benedict.muhoro@strathmore.edu', 'Muhoro Benedict Kuria', 1),
('louis.wario@strathmore.edu', 'Wario Louis Maina', 1);

-- NEW: Seed Visual Events so the Home Page is NOT blank during the demo!
INSERT INTO events (title, description, category_id, status_id, event_date, leader_id, venue_id) VALUES 
('Strathmore Annual Tech Hackathon', 'Join the ultimate 24-hour coding challenge at SCES. Build solutions for local community problems and win grand cash prizes.', 1, 3, '2026-07-15 09:00:00', 1, 2),
('Dean of Students Sports Tournament', 'Inter-faculty football and basketball championships at the Strathmore sports complex. Come support your teams!', 2, 3, '2026-07-20 14:00:00', 2, 1),
('SUDC Drama & Poetry Night', 'An evening of artistic expression, spoken word, music, and cultural dances hosted by the Strathmore Drama Club.', 3, 3, '2026-08-02 18:00:00', 1, 1);