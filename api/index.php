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
    $db->exec('CREATE TABLE IF NOT EXISTS tokens (
        token_hash CHAR(64) PRIMARY KEY,
        user_id INT NOT NULL,
        expires_at DATETIME NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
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
    $db->exec('CREATE TABLE IF NOT EXISTS settings (
        user_id INT NOT NULL PRIMARY KEY,
        data TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) DEFAULT CHARSET=utf8mb4');
} catch (Exception $e) {
    out(['error' => 'database unavailable'], 500);
}

const TOKEN_TTL_DAYS = 365;
const MAX_TRIPS_PER_USER = 20;
const MAX_WAYPOINTS_PER_TRIP = 100;

function bearerToken() {
    if (preg_match('/^Bearer\s+(\S+)$/i', $_SERVER['HTTP_AUTHORIZATION'] ?? '', $m)) return $m[1];
    return null;
}

// Returns [user id, user name] for a valid token, or null.
function userFromToken(PDO $db, $token) {
    if (!$token) return null;
    $st = $db->prepare('SELECT u.id, u.name FROM tokens t JOIN users u ON u.id = t.user_id
        WHERE t.token_hash = ? AND t.expires_at > NOW()');
    $st->execute([hash('sha256', $token)]);
    return $st->fetch(PDO::FETCH_NUM) ?: null;
}

$action = $_GET['action'] ?? '';
$body = json_decode(file_get_contents('php://input'), true) ?: [];

if ($action === 'login') {
    // Passwordless for now: the user name alone is enough. Check the password here once added.
    $name = trim((string)($body['username'] ?? ''));
    if ($name === '' || mb_strlen($name) > 64) out(['error' => 'invalid username'], 400);
    $db->prepare('INSERT IGNORE INTO users (name) VALUES (?)')->execute([$name]);
    $st = $db->prepare('SELECT id FROM users WHERE name = ?');
    $st->execute([$name]);
    $token = bin2hex(random_bytes(32));
    $db->prepare('INSERT INTO tokens (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))')
       ->execute([hash('sha256', $token), $st->fetchColumn(), TOKEN_TTL_DAYS]);
    $db->exec('DELETE FROM tokens WHERE expires_at < NOW()');
    out(['token' => $token, 'user' => $name]);
}

if ($action === 'shared-trip') {
    // Public read by trip id (ids are unguessable); used by #trip=ID in-app sharing.
    $st = $db->prepare('SELECT data FROM trips WHERE trip_id = ? LIMIT 1');
    $st->execute([$_GET['id'] ?? '']);
    $data = $st->fetchColumn();
    if ($data === false) out(['error' => 'trip not found'], 404);
    out(['trip' => json_decode($data, true)]);
}

$auth = userFromToken($db, bearerToken());
if (!$auth) out(['error' => 'not logged in'], 401);
[$uid, $userName] = $auth;

switch ($action) {
    case 'me':
        out(['user' => $userName]);

    case 'settings':
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            $settings = $body['settings'] ?? null;
            if (!is_array($settings)) out(['error' => 'invalid settings'], 400);
            $json = json_encode($settings, JSON_FORCE_OBJECT);
            if (strlen($json) > 4096) out(['error' => 'settings too large'], 400);
            $db->prepare('INSERT INTO settings (user_id, data) VALUES (?, ?)
                ON DUPLICATE KEY UPDATE data = VALUES(data)')->execute([$uid, $json]);
            out(['ok' => true]);
        }
        $st = $db->prepare('SELECT data FROM settings WHERE user_id = ?');
        $st->execute([$uid]);
        $data = $st->fetchColumn();
        out(['settings' => $data === false ? new stdClass : json_decode($data, true)]);

    case 'trip-list':
        $st = $db->prepare("SELECT trip_id AS id,
            JSON_UNQUOTE(JSON_EXTRACT(data, '$.name')) AS name,
            JSON_LENGTH(JSON_EXTRACT(data, '$.waypoints')) AS waypointCount
            FROM trips WHERE user_id = ? ORDER BY position, trip_id");
        $st->execute([$uid]);
        out(['trips' => $st->fetchAll(PDO::FETCH_ASSOC)]);

    case 'trip':
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            $trip = $body['trip'] ?? null;
            $tid = is_array($trip) ? ($trip['id'] ?? null) : null;
            if (!is_string($tid) || $tid === '' || strlen($tid) > 64 ||
                !isset($trip['name']) || !is_string($trip['name']) ||
                !isset($trip['waypoints']) || !is_array($trip['waypoints'])) {
                out(['error' => 'invalid trip'], 400);
            }
            if (count($trip['waypoints']) > MAX_WAYPOINTS_PER_TRIP) {
                out(['error' => 'a route can have up to ' . MAX_WAYPOINTS_PER_TRIP . ' waypoints'], 409);
            }
            $db->beginTransaction();
            $db->prepare('SELECT id FROM users WHERE id = ? FOR UPDATE')->execute([$uid]);
            $exists = $db->prepare('SELECT 1 FROM trips WHERE user_id = ? AND trip_id = ?');
            $exists->execute([$uid, $tid]);
            if (!$exists->fetchColumn()) {
                $count = $db->prepare('SELECT COUNT(*) FROM trips WHERE user_id = ?');
                $count->execute([$uid]);
                if ((int)$count->fetchColumn() >= MAX_TRIPS_PER_USER) {
                    $db->rollBack();
                    out(['error' => 'you can have up to ' . MAX_TRIPS_PER_USER . ' routes'], 409);
                }
            }
            $position = $db->prepare('SELECT COALESCE(MAX(position) + 1, 0) FROM trips WHERE user_id = ?');
            $position->execute([$uid]);
            $st = $db->prepare('INSERT INTO trips (user_id, trip_id, position, data)
                VALUES (?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE data = VALUES(data)');
            $st->execute([$uid, $tid, $position->fetchColumn(), json_encode($trip)]);
            $db->commit();
            out(['ok' => true]);
        }
        $tid = $_GET['id'] ?? '';
        $st = $db->prepare('SELECT data FROM trips WHERE user_id = ? AND trip_id = ?');
        $st->execute([$uid, $tid]);
        $data = $st->fetchColumn();
        if ($data === false) out(['error' => 'trip not found'], 404);
        out(['trip' => json_decode($data, true)]);

    case 'delete-trip':
        $tid = $body['id'] ?? null;
        if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !is_string($tid) || $tid === '') {
            out(['error' => 'invalid trip id'], 400);
        }
        $db->beginTransaction();
        $db->prepare('SELECT id FROM users WHERE id = ? FOR UPDATE')->execute([$uid]);
        $db->prepare('DELETE FROM trips WHERE user_id = ? AND trip_id = ?')->execute([$uid, $tid]);
        $db->commit();
        out(['ok' => true]);

    case 'trips':
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            if (!isset($body['trips']) || !is_array($body['trips'])) out(['error' => 'invalid trips'], 400);
            if (count($body['trips']) > MAX_TRIPS_PER_USER) {
                out(['error' => 'you can have up to ' . MAX_TRIPS_PER_USER . ' routes'], 409);
            }
            foreach ($body['trips'] as $trip) {
                if (!is_array($trip) || !isset($trip['waypoints']) || !is_array($trip['waypoints'])) {
                    out(['error' => 'invalid trip'], 400);
                }
                if (count($trip['waypoints']) > MAX_WAYPOINTS_PER_TRIP) {
                    out(['error' => 'a route can have up to ' . MAX_WAYPOINTS_PER_TRIP . ' waypoints'], 409);
                }
            }
            $db->beginTransaction();
            $db->prepare('SELECT id FROM users WHERE id = ? FOR UPDATE')->execute([$uid]);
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
