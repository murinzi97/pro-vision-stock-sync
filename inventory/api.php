<?php
/*
 * Pro Vision Stock: sync API (PHP 7.4 or newer).
 * Keeps one shared, append-only list of transactions ("operations") in ./data and
 * hands each device whatever it has not seen yet. Roles are enforced here:
 *   owner: product, stock, sale, refund, void, settings
 *   staff: sale, refund   (cannot add stock, change prices or edit products)
 */
error_reporting(E_ALL);
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const SESSION_DAYS = 60;
const CHUNK = 1000;
function data_dir() {
    $local = __DIR__ . '/data';
    $root = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), '/\\');
    $outside = $root !== '' ? dirname($root) . '/pv-stock-data' : '';
    if (is_file($local . '/meta.json')) return $local;                       /* already in use */
    if ($outside !== '' && is_file($outside . '/meta.json')) return $outside;
    if ($outside !== '' && (@is_dir($outside) || @is_writable(dirname($root)))) {   /* prefer a folder OUTSIDE the website */
        if (@is_dir($outside) || @mkdir($outside, 0750, true)) { if (@is_writable($outside)) return $outside; }
    }
    return $local;
}
$DIR = data_dir();

function out($a, $code = 200) { http_response_code($code); echo json_encode($a, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
function fail($m, $code = 400, $x = []) { out(array_merge(['error' => $m], $x), $code); }
function rj($f, $d) { if (!is_file($f)) return $d; $j = json_decode((string)file_get_contents($f), true); return $j === null ? $d : $j; }
function wj($f, $v) { $t = $f . '.tmp' . getmypid(); file_put_contents($t, json_encode($v, JSON_UNESCAPED_UNICODE)); rename($t, $f); }
function is_num($v) { return is_int($v) || is_float($v); }
function str($v, $max = 200) { return is_string($v) && strlen($v) <= $max; }

if ($_SERVER['REQUEST_METHOD'] !== 'POST' && ($_GET['a'] ?? '') !== 'ping') fail('Use POST', 405);
$raw = file_get_contents('php://input');
if (strlen($raw) > 3000000) fail('Request too large', 413);
$B = json_decode($raw, true);
if (!is_array($B)) $B = [];
$A = $_GET['a'] ?? '';
if ($A === 'ping') out(['ok' => true, 'time' => time()]);

if (!is_dir($DIR)) @mkdir($DIR, 0755, true);
if (!is_dir($DIR) || !is_writable($DIR)) fail('The folder inventory/data cannot be written. In cPanel set its permissions to 755.', 500);
if (!is_file($DIR . '/.htaccess')) {
    file_put_contents($DIR . '/.htaccess', "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
}
if (!is_file($DIR . '/index.html')) file_put_contents($DIR . '/index.html', '');

$lk = fopen($DIR . '/.lock', 'c');
flock($lk, LOCK_EX);

$F_USERS = $DIR . '/users.json';
$F_SESS = $DIR . '/sessions.json';
$F_META = $DIR . '/meta.json';
$users = rj($F_USERS, []);
$meta = rj($F_META, ['seq' => 0, 'uidseq' => 0, 'shop' => ['name' => 'Pro Vision', 'staffDisc' => false], 'devs' => []]);

function pubuser($u) { return ['id' => $u['id'], 'name' => $u['name'], 'role' => $u['role'], 'len' => $u['len'] ?? 4]; }
function find_user(&$users, $id) { foreach ($users as $k => $u) if ($u['id'] === (int)$id) return $k; return -1; }
function new_session($uid, $dev) {
    global $F_SESS;
    $s = rj($F_SESS, []);
    $now = time();
    foreach ($s as $h => $e) if ($e['exp'] < $now) unset($s[$h]);
    $tok = bin2hex(random_bytes(24));
    $s[hash('sha256', $tok)] = ['uid' => $uid, 'dev' => $dev, 'exp' => $now + SESSION_DAYS * 86400];
    wj($F_SESS, $s);
    return $tok;
}
function revoke_user($uid) {
    global $F_SESS;
    $s = rj($F_SESS, []);
    foreach ($s as $h => $e) if ($e['uid'] === $uid) unset($s[$h]);
    wj($F_SESS, $s);
}
function auth() {
    global $B, $F_SESS, $users;
    $tok = (string)($B['tk'] ?? '');
    if (!preg_match('/^[a-f0-9]{48}$/', $tok)) fail('Please sign in again.', 401);
    $s = rj($F_SESS, []);
    $e = $s[hash('sha256', $tok)] ?? null;
    if (!$e || $e['exp'] < time()) fail('Please sign in again.', 401);
    $k = find_user($users, $e['uid']);
    if ($k < 0 || empty($users[$k]['active'])) fail('This account was removed.', 401);
    return $users[$k];
}
function need_pin($pin) { if (!is_string($pin) || !preg_match('/^\d{4,6}$/', $pin)) fail('PIN must be 4 to 6 digits.'); }
function clean_name($n) { $n = trim(preg_replace('/\s+/', ' ', (string)$n)); if ($n === '' || mb_strlen($n) > 40) fail('Enter a name up to 40 characters.'); return $n; }

/* ---------- public ---------- */
if ($A === 'state') {
    $act = array_values(array_map('pubuser', array_filter($users, function ($u) { return !empty($u['active']); })));
    out(['setup' => count($users) === 0, 'shop' => $meta['shop'], 'users' => $act, 'time' => time()]);
}

if ($A === 'setup') {
    if (count($users) > 0) fail('This shop is already set up.', 403);
    need_pin($B['pin'] ?? null);
    $meta['uidseq'] = 1;
    $meta['shop']['name'] = clean_name($B['shop'] ?? 'Pro Vision');
    $u = ['id' => 1, 'name' => clean_name($B['name'] ?? ''), 'role' => 'owner', 'hash' => password_hash($B['pin'], PASSWORD_DEFAULT), 'len' => strlen($B['pin']), 'active' => true, 'fails' => 0, 'lock' => 0];
    $users[] = $u;
    wj($F_USERS, $users);
    wj($F_META, $meta);
    out(['token' => new_session(1, (string)($B['dev'] ?? '')), 'user' => pubuser($u)]);
}

if ($A === 'login') {
    $k = find_user($users, $B['uid'] ?? 0);
    if ($k < 0 || empty($users[$k]['active'])) fail('Unknown user.', 403);
    $u = &$users[$k];
    if (($u['lock'] ?? 0) > time()) fail('Too many tries. Wait a minute.', 429, ['wait' => $u['lock'] - time()]);
    if (!is_string($B['pin'] ?? null) || !password_verify($B['pin'], $u['hash'])) {
        $u['fails'] = ($u['fails'] ?? 0) + 1;
        if ($u['fails'] >= 5) { $u['fails'] = 0; $u['lock'] = time() + 60; }
        wj($F_USERS, $users);
        fail('Wrong PIN.', 403);
    }
    $u['fails'] = 0; $u['lock'] = 0;
    wj($F_USERS, $users);
    out(['token' => new_session($u['id'], (string)($B['dev'] ?? '')), 'user' => pubuser($u)]);
}

/* ---------- signed in ---------- */
$me = auth();
$role = $me['role'];

if ($A === 'logout') {
    $s = rj($F_SESS, []);
    unset($s[hash('sha256', (string)$B['tk'])]);
    wj($F_SESS, $s);
    out(['ok' => true]);
}

function check_op($o, $me, $role, $meta) {
    if (!is_array($o)) return 'Bad operation';
    foreach (['id', 'dev', 't'] as $k) if (!str($o[$k] ?? null, 60)) return 'Missing ' . $k;
    if (!is_int($o['dn'] ?? null) || $o['dn'] < 1) return 'Missing counter';
    if (!is_int($o['ts'] ?? null) || $o['ts'] < 1600000000000 || $o['ts'] > (time() + 86400) * 1000) return 'Bad time (check the device clock)';
    if (($o['uid'] ?? null) !== $me['id']) return 'Operation belongs to another user';
    $allowed = $role === 'owner' ? ['product', 'stock', 'sale', 'refund', 'void', 'settings'] : ['sale', 'refund'];
    if (!in_array($o['t'], $allowed, true)) return 'Your role cannot do "' . $o['t'] . '"';
    $d = $o['d'] ?? null;
    if (!is_array($d)) return 'Missing data';
    $pays = ['Cash', 'MoMo', 'Card', 'Bank'];
    switch ($o['t']) {
        case 'sale':
        case 'refund':
            if (!str($d['no'] ?? null, 30)) return 'Missing receipt number';
            if (!is_array($d['items'] ?? null) || count($d['items']) < 1 || count($d['items']) > 80) return 'Bad items';
            $sum = 0;
            foreach ($d['items'] as $i) {
                if (!is_array($i) || !str($i['pid'] ?? null, 40) || !is_int($i['qty'] ?? null) || $i['qty'] < 1 || $i['qty'] > 100000) return 'Bad item';
                if (!is_num($i['price'] ?? null) || $i['price'] < 0 || !is_num($i['cost'] ?? null) || $i['cost'] < 0) return 'Bad price';
                $sum += $i['qty'] * $i['price'];
            }
            if (!in_array($d['pay'] ?? null, $pays, true)) return 'Bad payment method';
            if (!is_num($d['total'] ?? null) || $d['total'] < 0) return 'Bad total';
            if ($o['t'] === 'sale') {
                if (!is_num($d['sub'] ?? null) || !is_num($d['disc'] ?? null) || $d['disc'] < 0) return 'Bad amounts';
                if (abs($sum - $d['sub']) > 1 || abs($d['sub'] - $d['disc'] - $d['total']) > 1) return 'Totals do not add up';
                if ($role !== 'owner' && $d['disc'] > 0 && empty($meta['shop']['staffDisc'])) return 'Staff discounts are switched off';
            } else {
                if (!str($d['sid'] ?? null, 60)) return 'Missing original sale';
                if ($d['total'] > $sum + 1) return 'Refund is more than the goods value';
            }
            break;
        case 'void':
            if (!str($d['sid'] ?? null, 60)) return 'Missing sale';
            break;
        case 'stock':
            if (!str($d['pid'] ?? null, 40) || !is_int($d['delta'] ?? null) || $d['delta'] === 0 || abs($d['delta']) > 1000000) return 'Bad stock change';
            if (!in_array($d['why'] ?? null, ['in', 'adjust', 'initial'], true)) return 'Bad reason';
            break;
        case 'product':
            if (!str($d['pid'] ?? null, 40)) return 'Missing product';
            foreach (['price', 'cost'] as $k) if (isset($d[$k]) && (!is_num($d[$k]) || $d[$k] < 0)) return 'Bad ' . $k;
            foreach (['name', 'sku', 'barcode', 'cat'] as $k) if (isset($d[$k]) && !str($d[$k], 200)) return 'Bad ' . $k;
            break;
        case 'settings':
            if (!is_array($d['shop'] ?? null)) return 'Missing settings';
            break;
    }
    return null;
}

if ($A === 'sync') {
    $since = (int)($B['since'] ?? 0);
    $ops = is_array($B['ops'] ?? null) ? array_slice($B['ops'], 0, 300) : [];
    $rej = [];
    $dirty = false;
    foreach ($ops as $o) {
        $err = check_op($o, $me, $role, $meta);
        if ($err) { $rej[] = ['id' => is_array($o) && is_string($o['id'] ?? null) ? $o['id'] : '', 'reason' => $err]; continue; }
        $dk = $o['dev'] . ':' . $me['id'];
        if (($meta['devs'][$dk] ?? 0) >= $o['dn']) continue;   /* already stored earlier */
        $meta['seq']++;
        $rec = ['id' => $o['id'], 'dev' => $o['dev'], 'dn' => $o['dn'], 't' => $o['t'], 'ts' => $o['ts'], 'uid' => $me['id'], 'un' => $me['name'], 'd' => $o['d'], 'seq' => $meta['seq'], 'sts' => time()];
        file_put_contents($DIR . '/ops-' . intdiv($meta['seq'] - 1, CHUNK) . '.jsonl', json_encode($rec, JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND);
        $meta['devs'][$dk] = $o['dn'];
        if ($o['t'] === 'settings') {
            foreach (['name', 'phone', 'footer'] as $k) if (isset($o['d']['shop'][$k]) && str($o['d']['shop'][$k], 300)) $meta['shop'][$k] = $o['d']['shop'][$k];
            if (isset($o['d']['shop']['low']) && is_int($o['d']['shop']['low'])) $meta['shop']['low'] = max(0, $o['d']['shop']['low']);
            if (isset($o['d']['shop']['staffDisc'])) $meta['shop']['staffDisc'] = (bool)$o['d']['shop']['staffDisc'];
        }
        $dirty = true;
    }
    if ($dirty) wj($F_META, $meta);
    $res = []; $more = false;
    if ($since < $meta['seq']) {
        for ($c = intdiv($since, CHUNK); $c <= intdiv($meta['seq'] - 1, CHUNK) && !$more; $c++) {
            $f = $DIR . '/ops-' . $c . '.jsonl';
            if (!is_file($f)) continue;
            foreach (file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
                $r = json_decode($line, true);
                if (!$r || $r['seq'] <= $since) continue;
                if (count($res) >= 1500) { $more = true; break; }
                $res[] = $r;
            }
        }
    }
    out(['ops' => $res, 'seq' => $meta['seq'], 'more' => $more, 'rejected' => $rej, 'role' => $role, 'shop' => $meta['shop']]);
}

/* ---------- owner only ---------- */
if ($role !== 'owner') fail('Only the owner can do that.', 403);

if ($A === 'users') {
    $act = $B['act'] ?? 'list';
    $owners = count(array_filter($users, function ($u) { return !empty($u['active']) && $u['role'] === 'owner'; }));
    if ($act === 'add') {
        need_pin($B['pin'] ?? null);
        $name = clean_name($B['name'] ?? '');
        foreach ($users as $u) if (!empty($u['active']) && mb_strtolower($u['name']) === mb_strtolower($name)) fail('That name is already used.');
        $r = ($B['role'] ?? '') === 'owner' ? 'owner' : 'staff';
        $meta['uidseq']++;
        $users[] = ['id' => $meta['uidseq'], 'name' => $name, 'role' => $r, 'hash' => password_hash($B['pin'], PASSWORD_DEFAULT), 'len' => strlen($B['pin']), 'active' => true, 'fails' => 0, 'lock' => 0];
        wj($F_META, $meta);
    } else {
        $k = find_user($users, $B['id'] ?? 0);
        if ($k < 0) fail('Unknown user.');
        if ($act === 'pin') {
            need_pin($B['pin'] ?? null);
            $users[$k]['hash'] = password_hash($B['pin'], PASSWORD_DEFAULT);
            $users[$k]['len'] = strlen($B['pin']); $users[$k]['fails'] = 0; $users[$k]['lock'] = 0;
            if ($users[$k]['id'] !== $me['id']) revoke_user($users[$k]['id']);
        } elseif ($act === 'role') {
            $nr = ($B['role'] ?? '') === 'owner' ? 'owner' : 'staff';
            if ($users[$k]['role'] === 'owner' && $nr !== 'owner' && $owners < 2) fail('There must be at least one owner.');
            $users[$k]['role'] = $nr;
        } elseif ($act === 'remove') {
            if ($users[$k]['id'] === $me['id']) fail('You cannot remove yourself.');
            if ($users[$k]['role'] === 'owner' && $owners < 2) fail('There must be at least one owner.');
            $users[$k]['active'] = false;
            revoke_user($users[$k]['id']);
        } else fail('Unknown action.');
    }
    wj($F_USERS, $users);
    out(['users' => array_values(array_map(function ($u) { return pubuser($u) + ['active' => !empty($u['active'])]; }, $users))]);
}

if ($A === 'export') {
    $all = [];
    for ($c = 0; $c <= intdiv(max(0, $meta['seq'] - 1), CHUNK); $c++) {
        $f = $DIR . '/ops-' . $c . '.jsonl';
        if (is_file($f)) foreach (file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) { $r = json_decode($line, true); if ($r) $all[] = $r; }
    }
    out(['exported' => date('c'), 'shop' => $meta['shop'], 'users' => array_values(array_map(function ($u) { return pubuser($u) + ['active' => !empty($u['active'])]; }, $users)), 'ops' => $all]);
}

fail('Unknown request', 404);
