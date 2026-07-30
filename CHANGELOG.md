# Changelog

Istorija izmena na sajtu (ogsnaps.com) i admin panelu. Najnovije na vrhu.

## 2026-07-30

**Mobile nav**
- Skrol se sad uvek vraća na vrh (prva fotografija) pri promeni meseca/godine — pre je ostajao na istoj Y poziciji pa je posle učitavanja novog meseca ispadalo da je nasumična fotka u viewport-u.
- Uklonjeno "+" dugme za mesece kad ih ima više od 6 — meseci se odmah svi učitavaju jer nav i tako skroluje horizontalno.
- Years/months blok spušten 8px niže (logo ostaje na mestu); nav više ne kliputa na paddingu stranice, months red sad skroluje do same ivice viewporta.

**Desktop**
- Dodat drag-to-scroll (klik i prevuci) i za galeriju fotografija i za months navigaciju — pre je postojao samo wheel/lerp skrol na galeriji, pa je npr. decembar kod 12 meseci često ostajao pola van viewporta.
- Usput ispravljen bag zbog kog drag uopšte nije radio na fotkama: slike su po defaultu "draggable" u browseru, što je hvatalo klik pre nego što je stigao do naše drag logike.

**Blob storage / troškovi**
- Ispravljen glavni uzrok visokog "Advanced Operations" (Vercel Blob) — `api/manifest.js` je na svaki `GET /api/manifest` (svaka poseta sajtu, svako učitavanje admina) zvao `list()` da nađe manifest.json, iako je URL uvek isti. Sad se fajl fetch-uje direktno.
- Ispravljen pravi bug u `api/delete.js`: provera store ID-a nikad nije prolazila (case/prefix mismatch), pa se brisanje fotografija u adminu nikad stvarno nije izvršavalo na Blob storage-u — fajlovi su ostajali orphaned zauvek. Sad brisanje stvarno radi.
- Dodata `scripts/cleanup-orphaned-blobs.js` — nalazi orphaned fotografije (nereferencirane u manifestu ni u poslednjih 5 backup-a, starije od 24h), pravi lokalni backup pre brisanja, dry-run po defaultu (`--delete` za stvarno brisanje). Identifikovano je trenutno 35 orphaned fajlova (~33 MB), još nije pokrenuto brisanje.

**Admin panel**
- Dodato "Backups" dugme — lista poslednjih 5 sačuvanih verzija manifesta sa datumom i "Restore" opcijom (backend endpoint je već postojao, samo mu nije bilo UI-ja).

## 2026-07-29

- **Dodata "highlight" opcija u admin sidebar-u.** Klik na zvezdicu pored meseca ga postavlja kao podrazumevanu galeriju koja se prikazuje kad se otvori sajt (umesto uvek najranijeg meseca sa slikama). Samo jedan mesec može biti highlight-ovan u isto vreme. Deep-link preko URL-a (`?year=&month=`) i dalje ima prioritet nad highlight-om.
- **Ispravljen bag sa redosledom meseci.** Novi meseci su se ubacivali na kraj niza umesto na hronološki ispravno mesto (npr. April se pojavljivao posle Jula). Server sada sam sortira mesece (januar → decembar) prilikom svakog čuvanja, bez obzira šta admin panel pošalje — ovo sprečava da zastareo otvoren tab ponovo pokvari redosled.
- Ručno ispravljen redosled meseci u postojećim podacima na produkciji (2026: april → july).

## Ranije (iz git istorije)

- Automatski backup manifest.json-a (poslednjih 5 verzija) + endpoint za restore.
- Dodati OG/Twitter meta tagovi, naslov sajta promenjen u "Life and grain".
- Dodat favicon, cPanel/Node.js verzija sajta kao alternativa Vercel-u (u pripremi za ručno podešavanje).
- Deep-linking za galeriju preko URL query parametara (`?year=&month=`).
- Podela monolitnih HTML fajlova na zasebne HTML/CSS/JS fajlove.
