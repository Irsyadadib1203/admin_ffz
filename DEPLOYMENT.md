# Deployment admin di Vercel

Admin berada di `https://admin.irxsuper.id` dan API di VPS berada di
`https://irxgame.my.id`. Karena kedua domain tersebut berbeda, browser tidak
boleh memanggil API admin secara langsung: cookie sesi akan diperlakukan
sebagai third-party cookie. Konfigurasi Next.js meneruskan `/api/v1/*` melalui
origin admin agar cookie HttpOnly tetap first-party.

## Environment Variables Vercel (Production)

```env
NEXT_PUBLIC_CLIENT_URL=https://irxsuper.id
NEXT_PUBLIC_ADMIN_URL=https://admin.irxsuper.id
NEXT_PUBLIC_API_URL=/api/v1
API_PROXY_TARGET=https://irxgame.my.id
```

`API_PROXY_TARGET` digunakan hanya ketika build/server di Vercel dan tidak
boleh diawali `NEXT_PUBLIC_`. Setelah mengubah nilai environment variable,
lakukan redeploy agar rewrite baru diterapkan.

## Environment backend di VPS

```env
APP_ENV=production
FRONTEND_URL=https://irxsuper.id,https://www.irxsuper.id
ADMIN_URL=https://admin.irxsuper.id
PUBLIC_API_URL=https://irxgame.my.id
```

Backend wajib memakai HTTPS. `PUBLIC_API_URL` dipakai untuk callback provider,
sedangkan `ADMIN_URL` adalah origin yang diperbolehkan untuk CORS dan proteksi
CSRF.

## Public frontend di Vercel

Public frontend tidak memakai cookie admin. Atur environment variable berikut
di proyek Vercel public frontend:

```env
NEXT_PUBLIC_API_URL=https://irxgame.my.id/api/v1
NEXT_PUBLIC_SITE_URL=https://irxsuper.id
```

Pastikan DNS `irxsuper.id`/`www.irxsuper.id` dan `admin.irxsuper.id` menunjuk
ke masing-masing proyek Vercel, sedangkan `irxgame.my.id` menuju reverse proxy
HTTPS pada VPS yang meneruskan request ke backend port 8080.
