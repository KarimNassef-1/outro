# ECU Student Apparel Voting Platform

A React/Vite, Firebase-backed voting campaign for Egyptian Chinese University.

## Implemented
- Mobile-first public voting flow with a Chinese-inspired welcome, connected numbered steps, live apparel selection, one design and size per selected category, university ID, Egyptian phone validation, and review.
- Live Firestore subscriptions for campaign settings, active categories/designs/faculties, and public vote counts.
- Spark-compatible atomic browser transactions write anonymous public votes separately from private participant submissions. Public results contain counts and percentages only; participant details remain admin-only.
- Sticky voting/admin headers, responsive typography, and contrasting branded section backgrounds.
- Protected `/admin/*` routes using an explicit administrator email allowlist, enforced in the UI and Firebase security rules without custom claims or service-account keys.
- Live admin overview, analytics, submissions, category/design/faculty management, campaign settings, image uploads, and CSV export.
- Firestore/Storage rules and Firebase Hosting configuration.

## Firebase setup
1. Create a Firebase project and enable Cloud Firestore, Authentication (Email/Password), and Storage.
2. The public Firebase web configuration has source defaults, so Vercel builds work without manually adding environment variables. For local overrides, copy `.env.example` to `.env.local` and enter the Firebase web configuration. Never put Firebase Admin service-account credentials in client code.
3. Install and select Firebase: `npm install -g firebase-tools && firebase login && firebase use --add`

Create the Firestore `(default)` database before running the app, deploy the Firestore and Storage rules, then seed `settings/campaign`, categories, designs, and faculties. Until campaign settings exist, voting remains unavailable.

The existing authorized admin email is allowlisted in `src/firebase.ts`, `firestore.rules`, and `storage.rules`. The matching Firebase Authentication user must exist in the project. Admin authorization is enforced again by Firestore and Storage rules; changing the allowlist requires deploying those rules. Do not rely on client-side checks alone.

The Spark setup writes anonymous vote records directly from the browser, linked atomically to private submissions. This keeps the app on Spark but cannot provide robust rate limiting or tamper resistance; consider App Check and abuse monitoring, or a trusted backend on Blaze, before relying on results for high-stakes decisions.

## Seed Firestore
Create `settings/campaign` with `votingOpen`, `resultsEnabled`, `campaignTitle`, and `campaignDescription`.
Create documents in `categories` and `designs` with `name`, `description`, `imageUrl`, `isActive`, and `displayOrder`; each design also needs a `categoryId`.
An authorized admin can import the bundled Class of 2027 hoodie, shirt, and varsity jacket colorways from **Admin → Designs**. The imports are repeatable and use the bundled images in `public/assets`.
Create documents in `faculties` with `name`, `nameAr`, `isActive`, and `displayOrder`. Keep IDs stable because votes reference category, design, and faculty IDs.

## Run locally
```bash
npm install
npm run dev
```

Functions:
```bash
cd functions
npm install
npm run build
cd ..
firebase emulators:start
```

## Deploy
```bash
npm run build
firebase deploy --only firestore:rules,storage:rules,hosting
```

## Remaining configuration
- Add the Firebase web configuration to `.env.local`.
- Place the official ECU logo at `public/assets/ecu-logo.png`; do not redraw or approximate it.
- Seed Firestore and upload actual category/design images to Firebase Storage.
- Configure App Check enforcement in Firebase Console.
- Admins are currently managed by updating the email allowlist and redeploying security rules; custom-claim provisioning is not required.
