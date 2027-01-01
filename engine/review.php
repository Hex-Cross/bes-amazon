<?php

declare(strict_types=1);

const MAX_FILE_BYTES = 1024 * 1024;
const MAX_BATCH_BYTES = 2 * 1024 * 1024;
const MAX_WIRE_BYTES = 3 * 1024 * 1024;

if (PHP_SAPI !== 'cli') {
    exit(1);
}

function respond(array $response): void
{
    echo json_encode($response, JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE), "\n";
}

if (PHP_VERSION_ID < 80300 || PHP_INT_SIZE !== 8 || ! extension_loaded('mbstring') || ! extension_loaded('fileinfo')) {
    respond(['ok' => false, 'error' => 'The desktop engine requires 64-bit PHP 8.3 or later with mbstring and fileinfo.']);
    exit(0);
}

ini_set('display_errors', '0');
ini_set('log_errors', '0');
ini_set('memory_limit', '128M');
mb_internal_encoding('UTF-8');

require __DIR__.'/src/GuestReview.php';

try {
    $wire = stream_get_contents(STDIN, MAX_WIRE_BYTES + 1);
    if ($wire === false || strlen($wire) > MAX_WIRE_BYTES) {
        throw new InvalidReport('Choose smaller files within the 2 MiB combined limit.');
    }
    $input = json_decode($wire, true, 8, JSON_THROW_ON_ERROR);
    if (! is_array($input)) {
        throw new InvalidReport('The report request is invalid.');
    }
    foreach (['marketplace', 'currency', 'from', 'to'] as $field) {
        if (! is_string($input[$field] ?? null) || strlen($input[$field]) > 80) {
            throw new InvalidReport('Check the marketplace, currency and reporting dates.');
        }
    }
    $review = new GuestReview(trim($input['marketplace']), $input['currency'], $input['from'], $input['to']);
    $files = $input['files'] ?? null;
    if (! is_array($files) || ! array_is_list($files) || ! $files || count($files) > 6) {
        throw new InvalidReport('Choose between one and six reports.');
    }

    $bytes = 0;
    foreach ($files as $file) {
        if (! is_array($file) || ! is_string($file['name'] ?? null) || strlen($file['name']) > 600
            || ! is_string($file['base64'] ?? null) || strlen($file['base64']) > 4 * intdiv(MAX_FILE_BYTES + 2, 3)) {
            throw new InvalidReport('Check the report filename and the 1 MiB per-file limit.');
        }
        $contents = base64_decode($file['base64'], true);
        if ($contents === false || $contents === '' || strlen($contents) > MAX_FILE_BYTES) {
            throw new InvalidReport('Select a readable report within the 1 MiB per-file limit.');
        }
        $bytes += strlen($contents);
        if ($bytes > MAX_BATCH_BYTES) {
            throw new InvalidReport('Choose smaller files within the 2 MiB combined limit.');
        }
        $review->import($file['name'], $contents);
    }

    respond(['ok' => true, 'analysis' => $review->result()]);
} catch (InvalidReport $error) {
    respond(['ok' => false, 'error' => $error->getMessage()]);
} catch (JsonException) {
    respond(['ok' => false, 'error' => 'The report request contains unreadable data.']);
} catch (Throwable) {
    respond(['ok' => false, 'error' => 'The analysis could not finish. Check the reports and try again.']);
}
