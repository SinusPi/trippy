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
    $db->exec('CREATE TABLE IF NOT EXISTS user_trips (
        user_id INT PRIMARY KEY,
        trips LONGTEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) DEFAULT CHARSET=utf8mb4');
} catch (Exception $e) {
    out(['error' => 'database unavailable'], 500);
}

session_set_cookie_params(['lifetime' => 60 * 60 * 24 * 365, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
session_start();

$action = $_GET['action'] ?? '';
$body = json_decode(file_get_contents('php://input'), true) ?: [];
$uid = $_SESSION['uid'] ?? null;

switch ($action) {
    case 'login':
        $name = trim((string)($body['username'] ?? ''));
        if ($name === '' || mb_strlen($name) > 64) out(['error' => 'invalid username'], 400);
        $db->prepare('INSERT IGNORE INTO users (name) VALUES (?)')->execute([$name]);
        $st = $db->prepare('SELECT id, name FROM users WHERE name = ?');
        $st->execute([$name]);
        $u = $st->fetch(PDO::FETCH_ASSOC);
        session_regenerate_id(true);
        $_SESSION['uid'] = (int)$u['id'];
        out(['user' => $u['name']]);

    case 'logout':
        session_destroy();
        out(['ok' => true]);

    case 'me':
        if (!$uid) out(['user' => null]);
        $st = $db->prepare('SELECT name FROM users WHERE id = ?');
        $st->execute([$uid]);
        out(['user' => $st->fetchColumn() ?: null]);

    case 'trips':
        if (!$uid) out(['error' => 'not logged in'], 401);
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            if (!isset($body['trips']) || !is_array($body['trips'])) out(['error' => 'invalid trips'], 400);
            $db->prepare('INSERT INTO user_trips (user_id, trips) VALUES (?, ?)
                ON DUPLICATE KEY UPDATE trips = VALUES(trips)')
               ->execute([$uid, json_encode($body['trips'])]);
            out(['ok' => true]);
        }
        $st = $db->prepare('SELECT trips FROM user_trips WHERE user_id = ?');
        $st->execute([$uid]);
        out(['trips' => json_decode($st->fetchColumn() ?: '[]', true)]);

    default:
        out(['error' => 'unknown action'], 404);
}
