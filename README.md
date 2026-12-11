# Study Bot

    npm install
    ADMIN_PASS=yourpass node index.js     # PORT optional (default 3000)

- Pair page: `/`  (pairing code or QR)  - Admin: `/admin.html`
- Pairing tutorial video: put `pair-guide.mp4` / `.webm` / `.gif` in `public/media/`
- Optional env: `AIO_API`, `SAVENOW_API`, `SAVENOW_KEY`, `MUSICFAB_API`, `YTMP3_API_KEY`, `WA_BROWSER=android`
- Each paired number lives in `sessions/<number>/`. Logout or failed pairing deletes that folder; unfinished folders are removed on restart.
