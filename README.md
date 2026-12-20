# Campus Nest — Full-stack JavaScript edition

**Frontend:** HTML5, CSS3, Vanilla JavaScript  
**Backend:** Node.js + Express  
**Database:** MySQL 8  
**Design:** Responsive, mobile-first, restrained green/white/charcoal palette  
**Currency:** Ghana cedis (GHS)

This package replaces the earlier Django-oriented implementation with a JavaScript backend, as requested. It is a full-stack web application foundation, not a static HTML mock-up.

## 1. Requirements
- Node.js 20+
- MySQL 8+
- VS Code (recommended)

## 2. Installation (Windows PowerShell)
1. Extract the ZIP.
2. Open the `Campus_Nest_Full_Stack` folder in VS Code.
3. Open the VS Code terminal.
4. Install dependencies:

```powershell
npm install
```

5. For a new database, run `database/schema.sql` in MySQL Workbench or the MySQL command line. For an existing installation, back up the database, run the duplicate-phone preflight query at the top of `database/migrations/001_auth_upgrade.sql`, resolve any duplicates, then run that migration once. It preserves current user rows and does not add demo accounts.
6. Create your environment file:

```powershell
Copy-Item .env.example .env
```

7. Edit `.env` and enter your local MySQL password. Change `SESSION_SECRET` and `OTP_HASH_SECRET` to different unique random values of at least 32 characters. In production, the server refuses to start with missing/placeholder secrets or development OTP mode. Set `TRUST_PROXY=1` only behind one trusted reverse proxy; leave it at `0` for local development.
8. Populate the institution selector (requires an internet connection on the first run):

```powershell
npm run seed:institutions
```

This repeatable import adds missing entries from the public [Ghana university](https://en.wikipedia.org/wiki/List_of_universities_in_Ghana) and [Ghana SHS](https://en.wikipedia.org/wiki/List_of_senior_high_schools_in_Ghana) directories to MySQL. The source pages are maintained by Wikipedia contributors under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); their lists may be incomplete or out of date, so verify accreditation and current school status with GTEC/GES before relying on them. The importer is additive: it preserves existing records and does not remove schools that later leave the source list.
9. Start the app:

```powershell
npm run dev
```

10. Open `http://localhost:3000`.

To allow devices on the same Wi-Fi network, leave `HOST=0.0.0.0` in `.env`, start the server, find the laptop IPv4 address with `ipconfig`, and open `http://<laptop-ip>:3000` on the other device. Set `BASE_URL` to that LAN origin if you switch from localhost. Keep the firewall limited to the local network and stop public exposure after the demonstration.

## 3. Email and SMS verification configuration

Email is sent through SMTP or the Resend API. For Resend, create an account, verify a sender domain, set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` and `RESEND_FROM` in `.env`. For SMTP, set `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM`. Use credentials issued by your provider; never commit `.env`.

SMS uses the Twilio Messages REST API and Node's built-in `fetch`. Set `SMS_ENABLED=true`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM_NUMBER` to require phone verification. With `SMS_ENABLED=false`, phone numbers are optional and only email is required. Phone numbers must be entered in international E.164 format, such as `+233201234567`.

For local demonstrations without provider credentials, explicitly set `DEV_OTP_MODE=true` while `NODE_ENV=development`. The six-digit codes are printed to the local Node server terminal; they are not sent to email or phone and are never returned by the API. The verification page identifies this mode. To deliver real messages, configure the selected provider, set `DEV_OTP_MODE=false`, and restart the server. Do not send or commit provider credentials in chat or source control. Failed delivery attempts do not consume the resend cooldown, so you can retry after fixing the provider configuration.

After configuration, start the app with `npm run dev`, open `http://localhost:3000`, register, enter the email code and (if provided) SMS code, then sign in. Registration does not sign the user in automatically. Login accepts either verified email or verified phone; “Remember me” extends the session to 30 days, otherwise it expires after four hours. Password reset uses a verified email or phone.

## 4. First administrator
Public registration deliberately cannot create an administrator. Register and verify a normal account, then promote it through MySQL Workbench:

```sql
USE campus_nest;
UPDATE users SET role='admin', is_verified=1 WHERE email='your-email@example.com' AND account_status='active';
```

Sign out and sign in again. Protected API requests also refresh the role from MySQL.

## 4.1 Administrator terminal commands

Terminal administration requires an existing active account whose role is `admin`. Pass that account's email with every command:

```powershell
npm run admin -- pending --acting-email your-email@example.com
npm run admin -- users --acting-email your-email@example.com
npm run admin -- approve student@example.com --acting-email your-email@example.com
npm run admin -- reject student@example.com --acting-email your-email@example.com
npm run admin -- suspend student@example.com --acting-email your-email@example.com
npm run admin -- reactivate student@example.com --acting-email your-email@example.com
npm run admin -- generate-otp student@example.com --acting-email your-email@example.com
```

## 4.2 Student category adaptation

Student registration requires a category: university, technical university, SHS, nursing and midwifery, college of education, TVET, or other tertiary institution. The selected category and institution are stored on the user account. The browser applies a reusable theme and category-specific welcome text from `public/institution-themes.js`.

SHS registration requires guardian name and international-format guardian phone, plus an explicit guardian-consent checkbox. The account does not expose guardian details publicly. Login category and institution selections must match the registered account.

Run `database/migrations/001_auth_upgrade.sql` for existing databases. It now adds the category and guardian columns. For new databases, `database/schema.sql` includes the fields directly.

## 5. Add institutions
The repeatable `npm run seed:institutions` command imports public university and SHS directory entries. Add or correct institutions manually when needed:

```sql
INSERT INTO institutions(name,institution_type,region,town)
VALUES ('Koforidua Technical University','technical_university','Eastern','Koforidua');
```

## 6. Main routes
- `GET /api/health` — database health
- `GET /api/institutions`
- `POST /api/auth/register`, `/verify-email`, `/verify-phone`, `/resend-otp`, `/login`, `/logout`
- `GET /api/auth/me`, `/verification-status`
- `POST /api/auth/forgot-password`, `/reset-password`
- `GET /api/properties` — filters: `q`, `town`, `type`, `min_price`, `max_price`, `institution_id`, `gender`, `amenity`, `sort`, `page`
- `GET /api/properties/:id`
- `POST /api/properties` — landlord/property manager
- `POST /api/properties/:id/images` — multipart form field `images`
- `GET /api/my/properties`
- `POST /api/bookings`, `GET /api/my/bookings`, `PATCH /api/bookings/:id/status`
- `POST /api/properties/:id/favourite`, `GET /api/my/favourites`
- `GET/PUT /api/roommates`, `POST /api/roommates/:id/request`
- `GET/POST /api/conversations`, `GET/POST /api/conversations/:id/messages`
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`
- `POST /api/reviews`, `POST /api/reports`, `POST /api/payments/report`
- `/api/admin/*` — overview, listing review, reports, user administration and analytics

## 7. Business rules represented
- Public signup cannot assign admin/moderator/university-admin roles.
- New listings are pending review; only published listings appear in public search.
- A booking request does not itself guarantee a room.
- Landlord approval and student confirmation are separate steps.
- A confirmed room is marked reserved.
- Reviews require a confirmed/completed booking and are unique per student/property.
- Payment reporting is only a student-reported record; it is not proof of verified receipt or escrow.
- Roommate profiles are opt-in and can be hidden.
- Sensitive ownership documents should not be made public.

## 8. Included features
- Public marketing homepage and accommodation search interface
- Separate HTML pages for home (`public/index.html`), accommodation (`public/accommodation.html`), how-it-works, roommates, and safety. Authentication pages are `login.html`, `register.html`, `verify.html`, `forgot-password.html`, and `reset-password.html`. Dashboard overview and each role-specific section have individual HTML entry points (`dashboard.html` and `dashboard-*.html`) that load the shared dashboard shell and scripts.
- Responsive styling and search filters
- Student/landlord/property-manager/guardian registration with email verification and optional phone verification
- Email/phone login, session regeneration, session expiry, account suspension checks and password reset
- Hashed OTP codes with expiry, attempt limits, resend cooldown and audit records
- Institutions and multi-institution data model
- Property and room management APIs
- Multiple image uploads
- Amenities and facilities schema
- Favourites
- Booking/viewing requests and status workflow
- Roommate profiles and connection requests
- Conversations and messages API
- In-app notifications API
- Verified-booking reviews
- Property/user reporting
- Payment reporting and commission ledger schema
- Admin listing moderation, reports, user controls and analytics APIs
- Audit log schema
- Database schema, setup guide and API reference

## 9. Important limitations before public launch
SMTP and Twilio delivery require valid provider credentials and end-to-end testing. Existing installations must run the one-time migration; resolve duplicate phone numbers first. Automated database integration tests are not included yet. The broader property, guardian, maps, financial and maintenance workflows still need completion and review. No payment gateway is included and no money is processed.

Do not deploy this build with real student identity documents or real payment data before a security review. Use HTTPS, a production session store, CSRF protection appropriate to the chosen deployment, secure cookie settings, strict file scanning, backups, privacy/retention policy, and tested authorization for every API route.

## 10. Suggested Git workflow
- `main`: stable releases
- `develop`: team integration
- `feature/property-search`, `feature/booking-flow`, etc.: individual work
- Pull request review before merging
- Never commit `.env`, uploads, credentials or database dumps

## 11. Folder structure
```text
Campus_Nest_Full_Stack/
  database/schema.sql
  public/index.html             # Home page
  public/accommodation.html     # Listing search
  public/how-it-works.html
  public/roommates.html
  public/safety.html
  public/login.html             # Authentication entry points
  public/register.html
  public/verify.html
  public/forgot-password.html
  public/reset-password.html
  public/dashboard.html         # Dashboard overview
  public/dashboard-*.html       # Individual dashboard sections
  public/styles.css       # Shared homepage and dashboard styles
  public/app.js           # Shared dashboard behavior
  public/site.js          # Main-site navigation and search
  public/discover.js      # Accommodation listing interactions
  public/auth.js          # Authentication page behavior
  src/server.js
  src/db.js
  src/middleware/
  src/services/auth-codes.js
  scripts/seed-institutions.js
  src/routes/api.js
  database/migrations/
  uploads/
  .env.example
  package.json
  README.md
  docs/
```
