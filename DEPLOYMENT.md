# Deployment Guide

## Production Deployment

This guide covers deploying the Church Attendance System to production.

## Prerequisites

- Ubuntu 20.04 or similar Linux server
- PostgreSQL database
- Nginx web server
- Node.js for frontend build

> **Python dependencies** such as `gunicorn`, `whitenoise`, `psycopg2-binary` and `dj-database-url` are installed via `pip install -r requirements.txt` (see section 3).


## Backend Deployment

### 1. Server Setup

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install dependencies
sudo apt install -y python3-pip python3-venv postgresql postgresql-contrib nginx nodejs npm git

# Create app user
sudo useradd -m -s /bin/bash churchapp
sudo su - churchapp
```

### 2. Clone Repository

```bash
git clone <your-repo-url> Church_Attendance
cd Church_Attendance/backend
```

### 3. Setup Python Environment

```bash
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
pip install gunicorn psycopg2-binary
```

### 4. Configure Environment

Create `.env` for production:

```bash
cp .env.example .env
```

Edit `.env`:
```env
SECRET_KEY=your-very-secure-secret-key-here
DEBUG=False
ALLOWED_HOSTS=yourdomain.com,www.yourdomain.com

# PostgreSQL Configuration
DB_ENGINE=django.db.backends.postgresql
DB_NAME=church_db
DB_USER=church_user
DB_PASSWORD=strong_password_here
DB_HOST=localhost
DB_PORT=5432

CORS_ALLOWED_ORIGINS=https://yourdomain.com,https://www.yourdomain.com
```

### 5. Setup PostgreSQL Database

```bash
sudo su - postgres
psql

CREATE DATABASE church_db;
CREATE USER church_user WITH PASSWORD 'strong_password_here';
ALTER ROLE church_user SET client_encoding TO 'utf8';
ALTER ROLE church_user SET default_transaction_isolation TO 'read committed';
ALTER ROLE church_user SET default_transaction_deferrable TO on;
ALTER ROLE church_user SET timezone TO 'UTC';
GRANT ALL PRIVILEGES ON DATABASE church_db TO church_user;
\q
```

### 6. Run Migrations

```bash
cd ~/Church_Attendance/backend
python manage.py makemigrations
python manage.py migrate
python manage.py collectstatic --noinput
python manage.py createsuperuser
```

When upgrading a database previously used by the SaaS/tenant branch, back it up before migrating. The single-tenant cleanup migration preserves business rows and removes legacy tenant columns only when each business table contains data for at most one tenant; it stops rather than discard data if multiple tenants are present. Tenant registry tables are left untouched.

The shared member-verification QR is created automatically on first use and expires after one week by default. Administrators can change its rotation period (one week, month, or year), print it, or rotate it from **Admin Office**. The same page captures the church's GPS location and configures the allowed check-in radius (50 meters by default). Capture the location while physically at the church; members must grant browser location access, and geolocation requires HTTPS outside localhost. GPS is an approximate, potentially spoofable proximity check, not proof of physical presence. Run `migrate` after deployment to create the QR credential and geofence tables. A printed QR can be decoded by a phone's built-in camera; the server validates its current token, but the QR cannot be made readable only by the in-page scanner.

### 7. Configure Gunicorn

Create `/etc/systemd/system/church-gunicorn.service`:

```ini
[Unit]
Description=Church Attendance Django Application
After=network.target

[Service]
Type=notify
User=churchapp
Group=www-data
WorkingDirectory=/home/churchapp/Church_Attendance/backend
Environment="PATH=/home/churchapp/Church_Attendance/backend/venv/bin"
ExecStart=/home/churchapp/Church_Attendance/backend/venv/bin/gunicorn \
    --workers 4 \
    --worker-class sync \
    --bind unix:/run/gunicorn.sock \
    --timeout 120 \
    church_config.wsgi:application

[Install]
WantedBy=multi-user.target
```

Enable and start Gunicorn:

```bash
sudo systemctl daemon-reload
sudo systemctl enable church-gunicorn
sudo systemctl start church-gunicorn
sudo systemctl status church-gunicorn
```

### 8. Configure Nginx

Create `/etc/nginx/sites-available/church`:

```nginx
upstream church_app {
    server unix:/run/gunicorn.sock fail_timeout=0;
}

server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;
    
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name yourdomain.com www.yourdomain.com;

    # SSL Certificates (use Let's Encrypt)
    ssl_certificate /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;
    
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    client_max_body_size 100M;

    # Gzip compression
    gzip on;
    gzip_types text/plain text/css text/javascript application/json;

    location /static/ {
        alias /home/churchapp/Church_Attendance/backend/staticfiles/;
        expires 30d;
    }

    location /media/ {
        alias /home/churchapp/Church_Attendance/backend/media/;
        expires 7d;
    }

    location / {
        proxy_pass http://church_app;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_redirect off;
    }
}
```

Enable Nginx site:

```bash
sudo ln -s /etc/nginx/sites-available/church /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

### 9. Setup SSL Certificate (Let's Encrypt)

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot certonly --nginx -d yourdomain.com -d www.yourdomain.com
```

## Frontend Deployment

### 1. Build Frontend

```bash
cd ~/Church_Attendance/frontend
npm install
npm run build
```

### 2. Serve Frontend

Create `/etc/nginx/sites-available/church-frontend`:

```nginx
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;
    
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name yourdomain.com www.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;

    root /home/churchapp/Church_Attendance/frontend/dist;
    index index.html;

    gzip on;
    gzip_types text/plain text/css text/javascript application/json;

    # Handle SPA routing
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API proxy
    location /api/ {
        proxy_pass http://church_app;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## Docker Deployment

## Cloud Platform Deployment

### Using Render for Backend

1. **Connect repository**: Log in to [Render](https://render.com) and create a new Web Service pointing at your GitHub repository (`church-attendance`).
2. **Service Settings**:
   - **Name**: `church-backend` (or similar)
   - **Region**: pick nearest region.
   - **Environment**: `Python 3` (choose 3.11+ or match local env).
   - **Build Command**: `pip install -r backend/requirements.txt && python backend/manage.py collectstatic --noinput`
   - **Start Command**: `gunicorn church_config.wsgi:application --bind 0.0.0.0:$PORT`
   - **Instance Type**: select based on traffic; start with `Free` or `Starter`.
   - **Auto-Deploy**: enable automatic deploys from `main`/`master` or desired branch.

3. **Environment Variables**:
   Render allows you to set env vars in the dashboard. Add the contents of your `.env` or at least the following:
   ```
   DEBUG=False
   SECRET_KEY=<your secret>
   ALLOWED_HOSTS=<your-render-service>.onrender.com
   DB_ENGINE=django.db.backends.postgresql
   DB_NAME=<value>
   DB_USER=<value>
   DB_PASSWORD=<value>
   DB_HOST=<your-postgres-addon-host>
   DB_PORT=<your-postgres-addon-port>
   CORS_ALLOWED_ORIGINS=https://<your-front-end>.vercel.app
   FRONTEND_URL=https://<your-front-end>.vercel.app   # REQUIRED — used to build the self check-in QR links members scan; if unset it defaults to http://localhost:5173 and printed QRs will point at localhost!
   CLOUDINARY_CLOUD_NAME=<your-cloudinary-cloud-name>
   CLOUDINARY_API_KEY=<your-cloudinary-api-key>
   CLOUDINARY_API_SECRET=<your-cloudinary-api-secret>
   CELERY_BROKER_URL=redis://<render-redis-host>:6379/0   # only required if using the Celery scheduler
   TWILIO_ACCOUNT_SID=<your-twilio-account-sid>          # for existing QR-code WhatsApp sending
   TWILIO_AUTH_TOKEN=<your-twilio-auth-token>             # keep this secret
   TWILIO_WHATSAPP_FROM=whatsapp:+<approved-sender>       # Twilio WhatsApp-enabled sender
   ```
   Render also offers Postgres and Redis as managed add-ons—provision them as needed and wire the connection strings into the environment variables.

   **Database setting precedence:** Django uses `DATABASE_URL` whenever it is set; the individual `DB_*` settings above are used only when `DATABASE_URL` is empty or unset. If switching from Supabase to Render Postgres, remove the old `DATABASE_URL` from the Render service or replace it with the current database's connection URL. For Supabase's transaction pooler (`*.pooler.supabase.com:6543`), use the exact pooler URL and username Supabase provides (typically `postgres.<project-ref>`). An `ENOTFOUND tenant/user ... not found` error means the pooler cannot match that tenant/user; verify the project reference and credentials in the provider dashboard rather than changing Django migrations.

   The website editor can upload photos for the logo, hero, events, announcements, story, and gallery. Configure the Cloudinary variables above for production so uploads use persistent public storage; uploads are disabled in production when only local filesystem storage is configured.

   **Automatic absence marking needs a scheduler; Gunicorn alone does not run it.** The simplest Render setup is a Cron Job:
   - Create a Cron Job using this repository, with build command `pip install -r backend/requirements.txt`.
   - Set its schedule to `*/5 * * * *` and command to `cd backend && python manage.py auto_mark_ended_sessions`.
   - Give it the same database environment variables as the web service. This option does not require Redis.

   Alternatively, use Celery by creating one Render Background Worker for task execution and a separate Background Worker for Celery Beat, with the same repository, build command, and database/broker environment variables:
   - Worker start command: `cd backend && celery -A church_config worker -l info`
   - Beat start command: `cd backend && celery -A church_config beat -l info`

   Celery requires Redis and exactly one Beat instance. Choose either the Cron Job or Celery Beat scheduler, not both. Both run the same idempotent task every five minutes; it catches up ended sessions after an outage.

4. **Database**:
   - Create the database via the Render Postgres add-on or external provider.
   - After the service is deployed, run migrations using Render's shell or by adding a one‑off deploy script:
     ```bash
     render shell service/church-backend   # opens a shell
     python manage.py migrate
     python manage.py createsuperuser
     ```

5. **Static & Media Files**:
   - `collectstatic` runs during build. Static files will be served by Gunicorn, which is acceptable for low traffic.
   - For media uploads, use an external storage service like AWS S3; configure `DEFAULT_FILE_STORAGE` accordingly.

6. **Scaling & Logs**:
   - Monitor logs from the Render dashboard under the service’s **Logs** tab.
   - Scale instances or add workers as needed.

### Deploying Frontend on Vercel

1. **Connect repository**: Go to [Vercel](https://vercel.com) and import the `frontend` directory of the same repo.
   - Choose the `frontend` subdirectory as the project root during setup.

2. **Project Settings**:
   - **Framework Preset**: Select `Vite` or `Other` and set build command to `npm run build` and output directory to `dist`.
   - **Install Command**: `npm ci` (or `npm install`).
   - **Development Command**: `npm run dev` (for previews).

3. **Environment Variables**:
   - Add any necessary variables (e.g. API base URL) under **Settings → Environment Variables**.
     Example:
     ```text
     VITE_API_URL=https://<your-backend-service>.onrender.com/api/
     ```
   Vite exposes variables prefixed with `VITE_`.

4. **Automatic Deploys**: Enable deployments from the `main` (or primary) branch; each push will trigger a build.

5. **Custom Domain**:
   - Add your custom domain in Vercel settings and follow instructions to configure DNS.
   - Configure CNAME pointing to `cname.vercel-dns.com`.

6. **Routing & Redirects**:
   - If you need custom rewrites (for example redirecting `/api` to backend), add a `vercel.json` file in `frontend`:
     ```json
     {
       "rewrites": [
         { "source": "/api/(.*)", "destination": "https://<your-backend-service>.onrender.com/api/$1" }
       ]
     }
     ```
   - For SPA routing, Vercel will serve `index.html` by default, so no extra config is needed.

7. **Preview Environments**: Each pull request creates a unique preview deployment automatically.

### Notes
- You can protect sensitive settings using secrets on both platforms.
- The above steps assume the backend’s API root is `/api/`; adjust if different.
- Since Render handles HTTPS termination, update `ALLOWED_HOSTS` accordingly.

---

(Original on‑premises/pure‑server instructions remain above for self‑hosted deployments.)

### Build Docker Images

**Backend Dockerfile:**

```dockerfile
FROM python:3.10-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt gunicorn

COPY . .

RUN python manage.py collectstatic --noinput

CMD ["gunicorn", "--bind", "0.0.0.0:8000", "--workers", "4", "church_config.wsgi:application"]
```

**Frontend Dockerfile:**

```dockerfile
FROM node:16-alpine as builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
```

### Docker Compose

```yaml
version: '3.8'

services:
  db:
    image: postgres:14
    environment:
      POSTGRES_DB: church_db
      POSTGRES_USER: church_user
      POSTGRES_PASSWORD: secure_password
    volumes:
      - postgres_data:/var/lib/postgresql/data
    ports:
      - "5432:5432"

  backend:
    build: ./backend
    environment:
      - DB_ENGINE=django.db.backends.postgresql
      - DB_NAME=church_db
      - DB_USER=church_user
      - DB_PASSWORD=secure_password
      - DB_HOST=db
      - DEBUG=False
      - SECRET_KEY=your-secret-key
    depends_on:
      - db
    ports:
      - "8000:8000"
    volumes:
      - ./backend/media:/app/media
      - ./backend/staticfiles:/app/staticfiles

  frontend:
    build: ./frontend
    ports:
      - "3000:80"
    depends_on:
      - backend

  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf
      - ./ssl:/etc/nginx/ssl
    depends_on:
      - backend
      - frontend

volumes:
  postgres_data:
```

Run with Docker Compose:

```bash
docker-compose up -d
docker-compose exec backend python manage.py migrate
docker-compose exec backend python manage.py createsuperuser
```

## Monitoring & Maintenance

### Log Monitoring

```bash
# Django logs
sudo journalctl -u church-gunicorn -f

# Nginx logs
sudo tail -f /var/log/nginx/error.log
sudo tail -f /var/log/nginx/access.log
```

### Backup Database

```bash
# Daily backup
pg_dump church_db > backup_$(date +%Y%m%d).sql

# Automated backup (crontab)
0 2 * * * pg_dump church_db > /backups/church_$(date +\%Y\%m\%d).sql
```

### Update Application

```bash
cd ~/Church_Attendance
git pull origin main

# Backend
cd backend
source venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py collectstatic --noinput
sudo systemctl restart church-gunicorn

# Frontend
cd ../frontend
npm install
npm run build
sudo systemctl restart nginx
```

## Performance Optimization

### Caching

```python
# settings.py
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.redis.RedisCache',
        'LOCATION': 'redis://127.0.0.1:6379/1',
    }
}
```

### Database Optimization

```sql
-- Create indexes for frequently queried fields
CREATE INDEX idx_member_id ON members_member(member_id);
CREATE INDEX idx_service_date ON services_service(date);
CREATE INDEX idx_attendance_service ON attendance_attendance(service_id);
```

### Frontend Optimization

```javascript
// Vite configuration
export default {
  build: {
    minify: 'terser',
    sourcemap: false,
  },
}
```

## Security Checklist

- [ ] Set `DEBUG=False` in production
- [ ] Use strong `SECRET_KEY`
- [ ] Enable HTTPS/SSL
- [ ] Configure CORS properly
- [ ] Set up firewall rules
- [ ] Enable database backups
- [ ] Configure rate limiting
- [ ] Use environment variables for secrets
- [ ] Implement authentication for admin
- [ ] Setup monitoring and alerts

## Troubleshooting

### 502 Bad Gateway

```bash
sudo systemctl status church-gunicorn
sudo journalctl -u church-gunicorn -n 50
```

### Database Connection Error

```bash
sudo -u postgres psql
\c church_db
\dt  # List tables
```

### Static Files Not Loading

```bash
cd backend
python manage.py collectstatic --clear --noinput
sudo chown -R churchapp:www-data staticfiles/
```

## Support

For deployment issues:
1. Check logs: `sudo journalctl -u church-gunicorn`
2. Verify database connection
3. Check Nginx configuration: `sudo nginx -t`
4. Review environment variables in `.env`
