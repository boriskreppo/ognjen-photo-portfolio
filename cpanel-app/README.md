# Ognjen Photography — cPanel deployment

Node.js/Express verzija sajta za hosting na cPanel-u (bez Vercel-a). Vercel deploy na root-u repo-a ostaje netaknut kao backup dok se ovo ne potvrdi da radi.

## Šta je ovo

- `server.js` — Express server, servira `public/` (statika) + API rute
- `lib/auth.js` — server-side provera lozinke + potpisan session cookie
- `lib/storage.js` — čuva fotke i manifest na lokalni disk (`uploads/`, `data/manifest.json`)
- `public/` — frontend (isti dizajn kao Vercel verzija, ali `main.js`/`admin.js` pričaju sa `/api/*` umesto localStorage-a)

## cPanel setup (korak po korak, bez SSH)

### 1. Kloniraj repo preko cPanel Git™ Version Control
- cPanel → **Git™ Version Control** → **Create**
- Clone URL: `https://github.com/boriskreppo/ognjen-photo-portfolio.git`
- Repository Path: npr. `/home/USERNAME/ognjen-app` (bilo koje ime, zapamti putanju)
- Nakon kloniranja, klikni **Manage** → **Pull or Deploy** kad god bude nova verzija na GitHub-u

### 2. Setup Node.js App
- cPanel → **Setup Node.js App** → **Create Application**
- Node.js version: najnovija dostupna (18+ je dovoljno)
- Application mode: **Production**
- Application root: `ognjen-app/cpanel-app` (putanja do klonirane repo mape + `/cpanel-app` podfolder)
- Application URL: domen ili poddomen koji želiš (npr. `foto.tvojdomen.com` ili ceo domen)
- Application startup file: `server.js`

### 3. Environment varijable (u istom Setup Node.js App ekranu)
Dodaj:
- `ADMIN_PASSWORD` — nova admin lozinka (biraš ti, obična tekstualna vrednost, ne heš — server je heš-uje interno)
- `SESSION_SECRET` — bilo koji nasumičan dugačak string (npr. 40+ karaktera) — samo se koristi za potpisivanje sesije

Ostavi `PORT` prazno — cPanel ga sam postavlja.

### 4. Instaliraj zavisnosti
- U istom Setup Node.js App ekranu, dugme **Run NPM Install** — instalira Express iz `package.json`

### 5. Pokreni / restartuj
- Dugme **Restart** u Setup Node.js App ekranu

### 6. Proveri
- Otvori Application URL — trebalo bi da vidiš isti sajt kao na Vercel-u
- Idi na `/admin.html`, uloguj se sa novom lozinkom, probaj upload jedne fotke, Save changes
- Otvori sajt u drugom browseru/uređaju — fotka treba da bude vidljiva i tamo (to je razlika u odnosu na stari sistem)

## Ažuriranje posle izmena u kodu
1. Push izmena na GitHub (isti repo, `main` grana)
2. cPanel → Git™ Version Control → **Pull or Deploy**
3. Ako su se promenile zavisnosti u `package.json`: Setup Node.js App → **Run NPM Install**
4. Setup Node.js App → **Restart**

## Backup podataka
`data/manifest.json` i `uploads/` folder su jedini podaci koji nisu u git-u (namerno — to je runtime sadržaj, ne kod). Povremeno ih preuzmi preko cPanel File Manager-a kao backup — nema automatski built-in backup u ovoj postavci.
