# NXT IAS — Supported Production Deployment Guide (Docker Compose)

Docker Compose is the **single supported deployment method** for NXT IAS (`Dockerfile` + `docker-compose.yml` + `deploy/nginx/nxtias.compose.conf`).

## 1. Prepare `.env`
```bash
cp .env.example .env
# Set strong values for:
# - DJANGO_SECRET_KEY (50+ chars)
# - DJANGO_ADMIN_URL (non-default secret path, e.g. nxt-portal-9f3a/)
# - POSTGRES_PASSWORD
# - POSTGRES_APP_PASSWORD and POSTGRES_MIGRATOR_PASSWORD (distinct URL-safe values)
# - COMPANY_GSTIN & COMPANY_ADDRESS
# - RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET
```

The database bootstrap role is reserved for PostgreSQL initialization. The web and
reminder services use the restricted application role; a one-shot `migrate` service
uses the separate migration role.

For an existing `pg_data` volume, stop the old app services, start `db`, then run
the role setup once before starting the upgraded stack:
```bash
docker compose stop web reminder_cron
docker compose up -d db redis
docker compose exec db sh /docker-entrypoint-initdb.d/01-create-runtime-roles.sh
docker compose up -d --build
```
The setup transfers objects owned by the bootstrap role to the migration role and
grants the application role only data access.

## 2. Start Stack (HTTP-only first)
```bash
docker compose up -d --build
curl -fsSL http://localhost/healthz
```

## 3. Create the Initial Administrator
After the application is running and migrations have completed, create the first
administrator interactively:
```bash
docker compose exec web python manage.py setup_initial_admin
```

The command prompts for the User ID, email, full name, and password; password
input is hidden and never passed through shell arguments. It refuses to run if
an administrator, staff, or superuser account already exists. Do not put
passwords in `.env`, scripts, or command-line arguments.

Administrators create Student and Teacher accounts from **Manage → User & Role
Management**. The temporary password is hashed by Django before saving and is
not included in responses or email. Provide it to the account owner through a
separate trusted channel. Account email verification and the existing password
reset email flow must be configured before production use.

## 4. Configure Email
Set the production SMTP environment variables used by Django before relying on
email verification or password resets. Reset links expire after one hour and
become invalid after the password changes. In local development, Django uses
the console email backend; do not treat console output as a production delivery
mechanism.

## 5. Enable HTTPS with Certbot (Production)
Once DNS points to your server, obtain a TLS certificate and switch Nginx / reverse proxy to HTTPS:
```bash
sudo apt-get update && sudo apt-get install -y certbot
docker compose stop nginx
sudo certbot certonly --standalone -d nxtias.in -d www.nxtias.in
# Mount /etc/letsencrypt:/etc/letsencrypt:ro and use deploy/nginx/nxtias.conf for port 443 TLS,
# then restart:
docker compose up -d nginx
```

## 6. Automated 30-Minute Live Class Reminders
The `reminder_cron` service in `docker-compose.yml` runs `python manage.py send_class_reminders` every 10 minutes (`sleep 600`). If running outside Docker, add a system cron job:
```cron
*/10 * * * * cd /var/www/nxtias/backend && /var/www/nxtias/.venv/bin/python manage.py send_class_reminders >> /var/log/nxtias_reminders.log 2>&1
```
