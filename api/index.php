<?php
// Trippy API: passwordless login + per-user trip storage in MySQL.
// TODO: move credentials to an ignored config file.
const DB_HOST = 'localhost';
const DB_NAME = 'trippy';
const DB_USER = 'trippy';
const DB_PASS = 'trippy';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function out($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data);
    exit;
}

try {
    $db = new PDO('mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4', DB_USER, DB_PASS,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $db->exec('CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(64) NOT NULL UNIQUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) DEFAULT CHARSET=utf8mb4');
    $db->exec('CREATE TABLE IF NOT EXISTS trips (
        user_id INT NOT NULL,
        trip_id VARCHAR(64) NOT NULL,
        position INT NOT NULL DEFAULT 0,
        data LONGTEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, trip_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) DEFAULT CHARSET=utf8mb4');
} catch (Exception $e) {
    out(['error' => 'database unavailable'], 500);
}

// Passwordless: the client remembers the user name in the "trippy_user" cookie
// and the server trusts it. Logging out is just the client deleting that cookie.
function currentUser(PDO $db, $create = false) {
    $name = trim((string)($_COOKIE['trippy_user'] ?? ''));
    if ($name === '' || mb_strlen($name) > 64) return null;
    if ($create) $db->prepare('INSERT IGNORE INTO users (name) VALUES (?)')->execute([$name]);
    $st = $db->prepare('SELECT id FROM users WHERE name = ?');
    $st->execute([$name]);
    $id = $st->fetchColumn();
    return $id === false ? null : (int)$id;
}

$action = $_GET['action'] ?? '';
$body = json_decode(file_get_contents('php://input'), true) ?: [];
$uid = currentUser($db, $action === 'login');

switch ($action) {
    case 'login':
        if (!$uid) out(['error' => 'invalid username'], 400);
        out(['ok' => true]);

    case 'trips':
        if (!$uid) out(['error' => 'not logged in'], 401);
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            if (!isset($body['trips']) || !is_array($body['trips'])) out(['error' => 'invalid trips'], 400);
            $db->beginTransaction();
            $ids = [];
            $up = $db->prepare('INSERT INTO trips (user_id, trip_id, position, data) VALUES (?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE position = VALUES(position), data = VALUES(data)');
            foreach (array_values($body['trips']) as $i => $trip) {
                $tid = (string)($trip['id'] ?? '');
                if ($tid === '' || strlen($tid) > 64) { $db->rollBack(); out(['error' => 'invalid trip id'], 400); }
                $ids[] = $tid;
                $up->execute([$uid, $tid, $i, json_encode($trip)]);
            }
            $sql = 'DELETE FROM trips WHERE user_id = ?';
            if ($ids) $sql .= ' AND trip_id NOT IN (' . implode(',', array_fill(0, count($ids), '?')) . ')';
            $db->prepare($sql)->execute(array_merge([$uid], $ids));
            $db->commit();
            out(['ok' => true]);
        }
        $st = $db->prepare('SELECT data FROM trips WHERE user_id = ? ORDER BY position');
        $st->execute([$uid]);
        out(['trips' => array_map(fn($d) => json_decode($d, true), $st->fetchAll(PDO::FETCH_COLUMN))]);

    default:
        out(['error' => 'unknown action'], 404);
}
