# Changelog

Istorija izmena na sajtu (ogsnaps.com) i admin panelu. Najnovije na vrhu.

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
