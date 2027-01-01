<?php

declare(strict_types=1);

final class InvalidReport extends RuntimeException
{
}

final class GuestReview
{
    private const FORMATS = [
        'sales' => ['child asin', 'units ordered', 'ordered product sales'],
        'advertising' => ['advertised sku', 'advertised asin', 'campaign name', 'ad group name', 'spend'],
        'placement' => ['campaign name', 'placement', 'impressions', 'clicks', 'spend'],
        'targeting' => ['campaign name', 'ad group name', 'targeting', 'match type', 'spend'],
        'campaign' => ['campaign name', 'budget', 'impressions', 'clicks', 'spend'],
        'costs' => ['sku', 'asin', 'unit cost', 'currency'],
        'settlement' => ['settlement-id', 'currency', 'transaction-type', 'amount-type', 'amount-description', 'amount', 'posted-date'],
        'returns' => ['return-date', 'order-id', 'sku', 'asin', 'quantity', 'status'],
        'fee_preview' => ['sku', 'asin', 'currency', 'estimated-fee-total', 'amazon-store'],
    ];

    private array $products = [];
    private array $asinsBySku = [];
    private array $findings = [];
    private array $sources = [];
    private array $filesSeen = [];
    private array $totals = ['sales' => null, 'spend' => null, 'attributed' => null, 'fees' => null, 'refunds' => null];
    private int $rows = 0;

    public function __construct(
        private readonly string $marketplace,
        private readonly string $currency,
        private readonly string $from,
        private readonly string $to,
    ) {
        if ($marketplace === '' || ! in_array($currency, ['USD', 'IDR'], true)) {
            throw new InvalidReport('Check the marketplace and choose USD or IDR.');
        }
        $start = self::date($from);
        $end = self::date($to);
        if ($end < $start || $start->diff($end)->days > 366) {
            throw new InvalidReport('Choose a reporting period of up to 367 days.');
        }
    }

    private static function date(string $value): DateTimeImmutable
    {
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('UTC'));
        if (! $date || $date->format('Y-m-d') !== $value) {
            throw new InvalidReport('Use valid reporting dates in YYYY-MM-DD format.');
        }
        return $date;
    }

    private function checkRange(string $start, string $end): void
    {
        self::date($start);
        self::date($end);
        if ($start < $this->from || $end > $this->to || $end < $start) {
            throw new InvalidReport('A report date falls outside the review period or is out of order.');
        }
    }

    private function amount(string $raw, bool $nonnegative = false): int
    {
        $prefix = $this->currency === 'USD' ? '(?:USD\h*|\$\h*)?' : '(?:IDR\h*|Rp\h*)?';
        $fraction = $this->currency === 'USD' ? '(?:\.([0-9]{1,2}))?' : '(?:\.(0{1,2}))?';
        if (! preg_match('/^(-?)'.$prefix.'([0-9]{1,12}|[0-9]{1,3}(?:,[0-9]{3}){1,3})'.$fraction.'$/iD', $raw, $parts)
            || ($nonnegative && $parts[1] === '-')) {
            throw new InvalidReport($this->currency === 'IDR'
                ? 'Use valid whole IDR amounts in the original currency.'
                : 'Use valid USD amounts with up to two decimal places.');
        }
        $whole = (int) str_replace(',', '', $parts[2]);
        $value = $this->currency === 'USD' ? $whole * 100 + (int) str_pad($parts[3] ?? '', 2, '0') : $whole;
        return $parts[1] === '-' ? -$value : $value;
    }

    private function display(?int $value): ?string
    {
        if ($value === null || $this->currency === 'IDR') {
            return $value === null ? null : (string) $value;
        }
        $sign = $value < 0 ? '-' : '';
        return $sign.abs(intdiv($value, 100)).'.'.str_pad((string) abs($value % 100), 2, '0', STR_PAD_LEFT);
    }

    private static function quantity(string $raw): int
    {
        if (! preg_match('/^[0-9]{1,6}$/D', $raw)) {
            throw new InvalidReport('Enter whole quantities from 0 to 999999.');
        }
        return (int) $raw;
    }

    private static function add(?int $previous, int $value): int
    {
        $sum = ($previous ?? 0) + $value;
        if (! is_int($sum)) {
            throw new InvalidReport('An amount exceeds the supported range.');
        }
        return $sum;
    }

    private static function header(string $text): string
    {
        return match ($header = strtolower(trim($text))) {
            '(child) asin' => 'child asin',
            'cost', 'total cost', 'spend ($)' => 'spend',
            'sales', '7 day total sales ($)' => '7 day total sales',
            default => $header,
        };
    }

    public function import(string $name, string $content): void
    {
        if (! preg_match('/\.(csv|tsv|txt)$/iD', $name, $type) || preg_match('~[\\\\/\x00-\x1f\x7f]~', $name)) {
            throw new InvalidReport('Choose CSV, TSV or tab-delimited TXT report files.');
        }
        if (! preg_match('//u', $content) || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f]/', $content)) {
            throw new InvalidReport('Reports must contain readable UTF-8 text.');
        }
        $digest = hash('sha256', $content);
        if (isset($this->filesSeen[$digest])) {
            $this->findings[] = "Repeated file excluded: $name";
            return;
        }
        $this->filesSeen[$digest] = true;
        $delimiter = strtolower($type[1]) === 'csv' ? ',' : "\t";
        $stream = fopen('php://memory', 'w+b');
        if (str_starts_with($content, "\xEF\xBB\xBF")) {
            $content = substr($content, 3);
        }
        fwrite($stream, $content);
        rewind($stream);
        try {
            $rawHeaders = $this->record($stream, $delimiter);
            $headers = array_map(self::header(...), $rawHeaders ?? []);
            if ($headers === [] || count($headers) > 150 || in_array('', $headers, true)
                || count(array_unique($headers)) !== count($headers)) {
                throw new InvalidReport('Check for missing or repeated report headers.');
            }
            $kind = $this->detect($headers);
            if ($this->currency !== 'USD' && preg_grep('/\(\$\)/', $rawHeaders)) {
                throw new InvalidReport('An advertising header indicates a different currency.');
            }
            if (isset($this->sources[$kind])) {
                throw new InvalidReport('Two files of the same report type may overlap. Review one at a time.');
            }
            $rows = [];
            while (($fields = $this->record($stream, $delimiter)) !== null) {
                if ($fields === ['']) {
                    continue;
                }
                if (count($fields) !== count($headers)) {
                    throw new InvalidReport('A report row has a different number of columns than its headers.');
                }
                if (++$this->rows > 500) {
                    throw new InvalidReport('A batch can contain up to 500 rows.');
                }
                $rows[] = array_combine($headers, $fields);
            }
        } finally {
            fclose($stream);
        }
        if ($rows === []) {
            throw new InvalidReport('The report has headers but no data rows.');
        }
        $this->sources[$kind] = ['kind' => $kind, 'name' => $name, 'rows' => count($rows)];
        $this->summarize($kind, $rows);
    }

    private function record($stream, string $delimiter): ?array
    {
        $start = ftell($stream);
        $fields = fgetcsv($stream, 32769, $delimiter, '"', '');
        if ($fields === false) {
            return null;
        }
        $length = ftell($stream) - $start;
        if ($length > 32768) {
            throw new InvalidReport('A report row exceeds 32 KiB.');
        }
        fseek($stream, $start);
        $record = rtrim(fread($stream, $length), "\r\n");
        $separator = preg_quote($delimiter, '~');
        $field = '(?:"(?:[^"]++|"")*"|[^"'.$separator.'\r\n]*+)';
        if (! preg_match('~\A'.$field.'(?:'.$separator.$field.')*\z~D', $record)) {
            throw new InvalidReport('A report row contains an invalid quoted field.');
        }
        return array_map(static fn ($field) => trim($field ?? ''), $fields);
    }

    private function detect(array $headers): string
    {
        foreach (self::FORMATS as $kind => $required) {
            if (array_diff($required, $headers) === []) {
                return $kind;
            }
        }
        throw new InvalidReport('The report headers do not match a supported Amazon export.');
    }

    private function product(string $sku, string $asin): string
    {
        $asin = strtoupper($asin);
        if (strlen($sku) > 160 || ! preg_match('/^[A-Z0-9]{10}$/D', $asin)) {
            throw new InvalidReport('A row contains an invalid SKU or child ASIN.');
        }
        $key = $asin."\n".$sku;
        $this->products[$key] ??= [
            'sku' => $sku, 'asin' => $asin, 'units' => null, 'sales' => null, 'spend' => null,
            'cost' => null, 'returned' => null, 'estimated_fee' => null,
        ];
        if ($sku !== '') {
            $this->asinsBySku[$sku][$asin] = true;
        }
        return $key;
    }

    private function summarize(string $kind, array $rows): void
    {
        if ($kind === 'settlement') {
            $this->settlement($rows);
            return;
        }
        $seen = [];
        $advertisedSpend = $attributed = null;
        $completeAttribution = true;
        foreach ($rows as $row) {
            $currency = $row['currency'] ?? '';
            if ($currency !== '' && strtoupper($currency) !== $this->currency) {
                throw new InvalidReport('A report contains a different currency from the review.');
            }
            $dates = [$row['start date'] ?? '', $row['end date'] ?? ''];
            if ($dates !== ['', '']) {
                $this->checkRange(...$dates);
            }
            $day = $row['date'] ?? '';
            if ($day !== '') {
                $this->checkRange($day, $day);
                if ($dates !== ['', ''] && ($day < $dates[0] || $day > $dates[1])) {
                    throw new InvalidReport('A report date falls outside its declared start and end dates.');
                }
                if ($dates === ['', '']) {
                    $dates = [$day, $day];
                }
            }
            $ad = in_array($kind, ['advertising', 'campaign', 'targeting', 'placement'], true);
            $key = match ($kind) {
                'sales' => $this->product($row['sku'] ?? '', $row['child asin']),
                'advertising' => $this->product($row['advertised sku'], $row['advertised asin']),
                'costs', 'returns', 'fee_preview' => $this->product($row['sku'], $row['asin']),
                default => null,
            };
            $signature = serialize($row);
            if (isset($seen[$signature])) {
                if ($key !== null) {
                    $this->products[$key]['duplicate'] = true;
                }
                $this->findings[] = "Check for duplicate rows in {$this->sources[$kind]['name']}.";
                continue;
            }
            $seen[$signature] = true;
            if ($ad) {
                $amount = $this->amount($row['spend'], true);
                $advertisedSpend = self::add($advertisedSpend, $amount);
                $reported = $row['7 day total sales'] ?? '';
                if ($reported === '') {
                    $completeAttribution = false;
                } else {
                    $attributed = self::add($attributed, $this->amount($reported, true));
                }
                if ($key !== null) {
                    $this->accumulate($key, 'spend', $amount);
                    if ($dates !== [$this->from, $this->to]) {
                        $this->products[$key]['partial'] = true;
                    }
                }
                continue;
            }
            $this->summarizeProduct($kind, $key, $row);
        }
        if ($advertisedSpend !== null) {
            $this->sources[$kind]['spend'] = $advertisedSpend;
            $this->sources[$kind]['attributed'] = $completeAttribution ? $attributed : null;
        }
    }

    private function accumulate(string $key, string $field, int $value): void
    {
        $this->products[$key][$field] = self::add($this->products[$key][$field], $value);
    }

    private function summarizeProduct(string $kind, string $key, array $row): void
    {
        switch ($kind) {
            case 'sales':
                $amount = $this->amount($row['ordered product sales'], true);
                $this->totals['sales'] = self::add($this->totals['sales'], $amount);
                $this->accumulate($key, 'sales', $amount);
                $this->accumulate($key, 'units', self::quantity($row['units ordered']));
                break;
            case 'returns':
                $date = substr($row['return-date'], 0, 10);
                $this->checkRange($date, $date);
                $this->accumulate($key, 'returned', self::quantity($row['quantity']));
                break;
            case 'fee_preview':
            case 'costs':
                if ($kind === 'fee_preview' && ! $this->sameStore($row['amazon-store'])) {
                    throw new InvalidReport('The fee preview lists a different Amazon marketplace.');
                }
                $field = $kind === 'costs' ? 'cost' : 'estimated_fee';
                $value = $this->amount($row[$kind === 'costs' ? 'unit cost' : 'estimated-fee-total'], true);
                $previous = $this->products[$key][$field];
                if ($previous !== null && $previous !== $value) {
                    throw new InvalidReport('A product has conflicting unit costs or fee estimates.');
                }
                $this->products[$key][$field] = $value;
                break;
        }
    }

    private function sameStore(string $store): bool
    {
        $marketplaces = [
            'us' => 'amazon.com', 'ca' => 'amazon.ca', 'mx' => 'amazon.com.mx',
            'br' => 'amazon.com.br', 'uk' => 'amazon.co.uk', 'gb' => 'amazon.co.uk',
            'de' => 'amazon.de', 'fr' => 'amazon.fr', 'it' => 'amazon.it',
            'es' => 'amazon.es', 'nl' => 'amazon.nl', 'se' => 'amazon.se',
            'pl' => 'amazon.pl', 'be' => 'amazon.com.be', 'ie' => 'amazon.ie',
            'tr' => 'amazon.com.tr', 'ae' => 'amazon.ae', 'sa' => 'amazon.sa',
            'eg' => 'amazon.eg', 'in' => 'amazon.in', 'jp' => 'amazon.co.jp',
            'au' => 'amazon.com.au', 'sg' => 'amazon.sg',
        ];
        $store = strtolower($store);
        $marketplace = strtolower($this->marketplace);
        return $store !== '' && ($marketplaces[$store] ?? $store) === ($marketplaces[$marketplace] ?? $marketplace);
    }

    private function settlement(array $rows): void
    {
        $settlementId = null;
        $summary = false;
        $duplicate = false;
        $seen = [];
        $fees = $refunds = 0;
        $advertisingLine = false;
        foreach ($rows as $row) {
            $id = $row['settlement-id'];
            $settlementId ??= $id;
            if ($id === '' || $id !== $settlementId) {
                throw new InvalidReport('Review one settlement at a time.');
            }
            $currency = strtoupper($row['currency']);
            if ($currency !== '' && $currency !== $this->currency) {
                throw new InvalidReport('A settlement contains a different currency from the review.');
            }
            if ($row['transaction-type'] === '') {
                if ($summary || $currency === '') {
                    throw new InvalidReport('The settlement must have one summary row with its currency.');
                }
                $this->checkRange(substr($row['settlement-start-date'] ?? '', 0, 10), substr($row['settlement-end-date'] ?? '', 0, 10));
                $summary = true;
                continue;
            }
            $date = substr($row['posted-date'], 0, 10);
            $this->checkRange($date, $date);
            $market = $row['marketplace-name'] ?? '';
            if ($market !== '' && strcasecmp($market, $this->marketplace) !== 0) {
                throw new InvalidReport('The settlement lists a different Amazon marketplace.');
            }
            $key = serialize($row);
            $duplicate = $duplicate || isset($seen[$key]);
            $seen[$key] = true;
            $amount = $this->amount($row['amount']);
            if ($row['amount-type'] === 'ItemFees') {
                $fees = self::add($fees, -$amount);
            }
            if ($row['transaction-type'] === 'Refund' && $row['amount-type'] === 'ItemPrice'
                && $row['amount-description'] === 'Principal') {
                $refunds = self::add($refunds, -$amount);
            }
            $advertisingLine = $advertisingLine || strcasecmp($row['amount-description'], 'Cost of Advertising') === 0;
        }
        if (! $summary) {
            throw new InvalidReport('Include the original settlement summary row.');
        }
        if ($seen === []) {
            throw new InvalidReport('Include the settlement transaction rows after its summary.');
        }
        if ($advertisingLine) {
            $this->findings[] = 'Settlement advertising charges are excluded from ordered sales and advertising report spend.';
        }
        if ($duplicate) {
            $this->findings[] = 'Repeated settlement rows need review. Fee and refund totals are unavailable.';
            return;
        }
        $this->totals['fees'] = $fees;
        $this->totals['refunds'] = $refunds;
    }

    private function productResult(array $row): array
    {
        $notes = [];
        if (count($this->asinsBySku[$row['sku']] ?? []) > 1) {
            $notes[] = 'Multiple ASINs for this SKU';
        }
        if (isset($row['duplicate'])) {
            $notes[] = 'Possible duplicate rows';
        }
        if (isset($row['partial'])) {
            $notes[] = 'Check period coverage';
        }
        if ($row['sales'] !== null && $row['cost'] === null) {
            $notes[] = 'Missing unit cost';
        }
        if ($row['sales'] !== null && $row['spend'] === null) {
            $notes[] = 'Missing matched advertising spend';
        }
        $contribution = null;
        if ($row['sales'] !== null && $notes === []) {
            $cost = $row['units'] * $row['cost'];
            if (! is_int($cost)) {
                throw new InvalidReport('A product cost exceeds the supported range.');
            }
            $contribution = self::add(self::add($row['sales'], -$cost), -$row['spend']);
        }
        unset($row['duplicate'], $row['partial']);
        foreach (['sales', 'spend', 'cost', 'estimated_fee'] as $money) {
            $row[$money] = $this->display($row[$money]);
        }
        $row['contribution'] = $this->display($contribution);
        $row['status'] = $notes ? implode('. ', $notes)
            : ($contribution !== null ? 'Estimate before fees, returns and other expenses' : 'No ordered sales');
        foreach ($notes as $note) {
            $this->findings[] = ($row['sku'] ?: $row['asin']).': '.$note.'.';
        }
        return $row;
    }

    public function result(): array
    {
        foreach (['advertising', 'campaign', 'targeting', 'placement'] as $kind) {
            if (isset($this->sources[$kind]['spend'])) {
                $this->totals['spend'] = $this->sources[$kind]['spend'];
                $this->totals['attributed'] = $this->sources[$kind]['attributed'];
                if ($this->totals['attributed'] === null) {
                    $this->findings[] = 'Ad-attributed sales are unavailable because the selected advertising report does not provide them for every row.';
                }
                break;
            }
        }
        if (isset($this->sources['fee_preview'])) {
            $this->findings[] = 'FBA fee previews are estimates per unit.';
        }
        if (isset($this->sources['returns'])) {
            $this->findings[] = 'FBA return quantities show units received. Refer to settlements for refund principal.';
        }
        $products = array_map($this->productResult(...), array_values($this->products));
        usort($products, static fn (array $left, array $right) => [$left['sku'], $left['asin']] <=> [$right['sku'], $right['asin']]);
        $sources = array_values(array_map(static fn (array $source) => array_intersect_key(
            $source, ['kind' => true, 'name' => true, 'rows' => true],
        ), $this->sources));
        return [
            'marketplace' => $this->marketplace, 'currency' => $this->currency,
            'from' => $this->from, 'to' => $this->to,
            'totals' => array_map($this->display(...), $this->totals),
            'products' => $products, 'findings' => array_values(array_unique($this->findings)),
            'sources' => $sources, 'rows_count' => $this->rows,
        ];
    }
}
