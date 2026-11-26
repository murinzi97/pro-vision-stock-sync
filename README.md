# Pro Vision Stock Sync

Offline-first stock, POS and reports for a physical shop, synced across devices through a small PHP API (works on ordinary cPanel hosting).

## Roles
- **Owner**: prices, products, stock, sell, refund, void, users, settings, full reports.
- **Staff**: sell and refund items that were sold earlier. No stock or price changes.

Reports show every person's transactions separately.

## Layout
- `inventory/` – deployable folder (upload to `public_html/inventory`): `index.html`, `api.php`, `sw.js`, manifest, icons.
- `src/app.js`, `src/app.html` – client source; `src/mock.js` – demo-only in-browser fake server.
- `SETUP.txt` – install steps.

## How it works
Every action is an append-only operation synced to `api.php`; devices replay operations to compute stock. Offline operations queue in IndexedDB and send on reconnect. PINs are bcrypt-hashed server-side; roles are enforced in `api.php`.

Data is stored in `pv-stock-data/` beside `public_html` when possible, otherwise `inventory/data/` (protected by `.htaccess`). Never commit data folders.
