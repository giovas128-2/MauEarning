<?php

declare(strict_types=1);

use PHPMailer\PHPMailer\PHPMailer;

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');

function respond(int $status, array $body): never
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, ['error' => 'Método no permitido.']);
}

try {
    $autoload = dirname(__DIR__) . '/vendor/autoload.php';
    if (!is_file($autoload)) {
        throw new RuntimeException('Faltan dependencias. Ejecuta composer install en backend.');
    }

    require $autoload;

    $body = file_get_contents('php://input');
    if ($body === false || strlen($body) > 65536) {
        respond(413, ['error' => 'La solicitud es demasiado grande.']);
    }

    $input = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($input)) {
        respond(400, ['error' => 'El cuerpo JSON no es válido.']);
    }

    $databaseDirectory = dirname(__DIR__) . '/data';
    if (!is_dir($databaseDirectory) && !mkdir($databaseDirectory, 0700, true) && !is_dir($databaseDirectory)) {
        throw new RuntimeException('No se pudo crear el directorio de datos.');
    }

    $database = new PDO('sqlite:' . $databaseDirectory . '/users.sqlite');
    $database->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $database->exec('PRAGMA foreign_keys = ON');
    $database->exec(
        'CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            full_name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            created_at INTEGER NOT NULL
        )'
    );
    $database->exec(
        'CREATE TABLE IF NOT EXISTS password_reset_tokens (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL,
            used_at INTEGER
        )'
    );

    $action = $_GET['action'] ?? '';
    $email = strtolower(trim((string) ($input['email'] ?? '')));

    switch ($action) {
        case 'register':
            $fullName = trim((string) ($input['fullName'] ?? ''));
            $password = (string) ($input['password'] ?? '');

            if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $fullName === '' || strlen($fullName) > 160) {
                respond(422, ['error' => 'Revisa el nombre y el correo electrónico.']);
            }
            if (strlen($password) < 8) {
                respond(422, ['error' => 'La contraseña debe tener al menos 8 caracteres.']);
            }

            try {
                $statement = $database->prepare(
                    'INSERT INTO users (email, full_name, password_hash, created_at)
                     VALUES (:email, :full_name, :password_hash, :created_at)'
                );
                $statement->execute([
                    'email' => $email,
                    'full_name' => $fullName,
                    'password_hash' => password_hash($password, PASSWORD_DEFAULT),
                    'created_at' => time(),
                ]);
            } catch (PDOException $error) {
                if ($error->getCode() === '23000') {
                    respond(409, ['error' => 'Ya existe una cuenta con ese correo.']);
                }
                throw $error;
            }

            respond(201, ['message' => 'Cuenta creada.']);

        case 'login':
            $statement = $database->prepare(
                'SELECT password_hash FROM users WHERE email = :email'
            );
            $statement->execute(['email' => $email]);
            $passwordHash = $statement->fetchColumn();

            if (!is_string($passwordHash) || !password_verify((string) ($input['password'] ?? ''), $passwordHash)) {
                respond(401, ['error' => 'Correo o contraseña incorrectos.']);
            }

            respond(200, ['message' => 'Inicio de sesión correcto.']);

        case 'request-password-reset':
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                respond(422, ['error' => 'Ingresa un correo electrónico válido.']);
            }

            $statement = $database->prepare('SELECT id FROM users WHERE email = :email');
            $statement->execute(['email' => $email]);
            $userId = $statement->fetchColumn();

            if ($userId !== false) {
                $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
                $tokenHash = hash('sha256', $token);
                $expiresAt = time() + 1800;

                $statement = $database->prepare(
                    'INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
                     VALUES (:token_hash, :user_id, :expires_at)'
                );
                $statement->execute([
                    'token_hash' => $tokenHash,
                    'user_id' => (int) $userId,
                    'expires_at' => $expiresAt,
                ]);

                $configPath = dirname(__DIR__) . '/gmail_local.php';
                if (!is_file($configPath)) {
                    throw new RuntimeException('No se encontró backend/gmail_local.php.');
                }

                $mailConfig = require $configPath;
                if (
                    !is_array($mailConfig) ||
                    empty($mailConfig['usuario']) ||
                    empty($mailConfig['password_aplicacion'])
                ) {
                    throw new RuntimeException('Completa la configuración local de Gmail.');
                }

                $appUrl = rtrim(getenv('APP_WEB_URL') ?: 'http://localhost:8081/', '/');
                $resetUrl = $appUrl . '/#/restablecer?token=' . rawurlencode($token);
                $safeUrl = htmlspecialchars($resetUrl, ENT_QUOTES, 'UTF-8');

                $mailer = new PHPMailer(true);
                $mailer->isSMTP();
                $mailer->Host = 'smtp.gmail.com';
                $mailer->SMTPAuth = true;
                $mailer->Username = (string) $mailConfig['usuario'];
                $mailer->Password = (string) $mailConfig['password_aplicacion'];
                $mailer->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
                $mailer->Port = 587;
                $mailer->CharSet = 'UTF-8';
                $mailer->setFrom(
                    (string) $mailConfig['usuario'],
                    (string) ($mailConfig['nombre'] ?? 'MauEarning')
                );
                $mailer->addAddress($email);
                $mailer->isHTML(true);
                $mailer->Subject = 'Restablece tu contraseña de ' . ($mailConfig['nombre'] ?? 'MauEarning');
                $mailer->Body = '<p>Recibimos una solicitud para restablecer la contraseña de tu cuenta.</p>'
                    . '<p><a href="' . $safeUrl . '">Restablecer contraseña</a></p>'
                    . '<p>Este enlace vence en 30 minutos. Si no solicitaste el cambio, ignora este correo.</p>';
                $mailer->AltBody = "Restablece tu contraseña en este enlace (vence en 30 minutos):\n" . $resetUrl;
                $mailer->send();
            }

            respond(200, ['message' => 'Si el correo está registrado, recibirás instrucciones para restablecer la contraseña.']);

        case 'reset-password':
            $token = (string) ($input['token'] ?? '');
            $password = (string) ($input['password'] ?? '');
            if (strlen($password) < 8) {
                respond(422, ['error' => 'La contraseña debe tener al menos 8 caracteres.']);
            }

            $tokenHash = hash('sha256', $token);
            $database->beginTransaction();
            $statement = $database->prepare(
                'SELECT user_id FROM password_reset_tokens
                 WHERE token_hash = :token_hash AND used_at IS NULL AND expires_at > :now'
            );
            $statement->execute(['token_hash' => $tokenHash, 'now' => time()]);
            $userId = $statement->fetchColumn();

            if ($userId === false) {
                $database->rollBack();
                respond(400, ['error' => 'El enlace no es válido o ya venció. Solicita uno nuevo.']);
            }

            $statement = $database->prepare(
                'UPDATE users SET password_hash = :password_hash WHERE id = :user_id'
            );
            $statement->execute([
                'password_hash' => password_hash($password, PASSWORD_DEFAULT),
                'user_id' => (int) $userId,
            ]);
            $statement = $database->prepare(
                'DELETE FROM password_reset_tokens WHERE user_id = :user_id'
            );
            $statement->execute(['user_id' => (int) $userId]);
            $database->commit();

            respond(200, ['message' => 'La contraseña se actualizó correctamente.']);

        default:
            respond(404, ['error' => 'Acción desconocida.']);
    }
} catch (Throwable $error) {
    error_log('MauEarning backend error: ' . $error->getMessage());
    respond(500, ['error' => 'El servidor no pudo completar la solicitud. Revisa la consola del backend.']);
}
