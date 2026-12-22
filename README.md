# MindCapture 5.1 — CR23 Sync manual
Versiune candidată pentru validare · 23 decembrie 2026

## Actualizarea aplicației existente
1. În **MindCapture 5.0 → Data → Backup complet criptat**, descarcă un backup pe fiecare dispozitiv. Păstrează fișierele și fraza secretă în siguranță.
2. Extrage arhiva Update și încarcă fișierele în rădăcina aceluiași repository public MindCapture. Commit sugerat: `MindCapture 5.1 - on-demand encrypted device sync`. Scripturile noi sunt sync.js și sync-ui.js. Nu elimina celelalte fișiere și nu suprascrie `catalogs/` sau manifestul.
3. După deployment GitHub Pages, închide și redeschide PWA online, pe PC și iPhone. Verifică headerul **v5.1** și History. Nu șterge datele browserului și nu dezinstala PWA; baza IndexedDB existentă rămâne la schema 6.
4. Folosește pachetul complet numai pentru o instalare nouă. Catalogul din acesta este copia distribuției 5.0, nu neapărat ultima versiune publicată.

## Configurare inițială Sync
### A. GitHub (o singură dată)
- Creează repository privat: **MindCapture-Data**, distinct de MindCapture (cod public) și MindFocus-Data. Selectează **Private** și initializează cu README pentru a avea branch-ul main.
- Settings cont GitHub → Developer settings → Personal access tokens → Fine-grained tokens. Creează un token limitat la **MindCapture-Data**, cu Contents: **Read and write**, Metadata: **Read-only** (implicit). Alege perioada de expirare. Nu reutiliza tokenul MindFocus cu acces la mai multe repository-uri.
- Copiază tokenul într-un loc sigur. Nu îl publica, nu îl trimite în chat și nu îl adăuga în cod.
- Alege o frază secretă lungă și unică (minimum 12 caractere). Aceeași frază va fi folosită pe PC și telefon. Poți folosi tokenuri distincte, fiecare limitat la același repository.
- Nu crea manual fișierul de date: aplicația îl creează după confirmare. Nu pune în repository date necriptate, exporturi sau parole.

### B. MindCapture (pe fiecare dispozitiv)
Data → **Sync configuration**:
| Câmp | Valoare |
|---|---|
| GitHub owner | alexandrumoonshiner |
| Private repository | MindCapture-Data |
| Branch | main |
| Encrypted path | mindcapture-data.mcbak |
| Fine-grained GitHub PAT | tokenul creat de tine |
| Data passphrase | fraza secretă comună |
| Vault local criptat | bifat, dacă dorești să nu reintroduci tokenul la redeschidere |

Apasă **Verifică și salvează**. Repo-ul este verificat înainte de salvare și din nou înainte de orice scriere remote.
Apasă **Sync**. La primul Sync, confirmă crearea fișierului criptat. La celelalte utilizări, un singur buton Sync reunește datele. Când vault-ul este blocat, folosește Unlock & Sync și fraza secretă.

### C. Test practic sugerat
1. Captează o experiență de probă pe telefon → Sync telefon.
2. Sync PC → verifică History, Check-in și Flash.
3. Adaugă o reflecție de probă pe PC → Sync PC → Sync telefon → verifică reflecția.
4. Captează offline pe fiecare dispozitiv, reconectează-le și sincronizează pe ambele.
5. Repetă Sync fără modificări — trebuie să apară „Fără commit nou”.
6. Testează Lock, redeschiderea și Unlock & Sync. Forget credentials șterge doar vault-ul și accesul din memorie.

## Comportament și limite
- Sync manual, fără polling, fără cont suplimentar și fără server dedicat. Repository-ul privat primește doar envelope-ul criptat și metadate tehnice.
- Se păstrează întâi local toate captările; se sincronizează înregistrările închise, reflecțiile și consultările. Schițele SPER, cataloagele, Favorites, navigarea și preferințele rămân locale.
- Setul de date este reunit după ID și comparație canonică, independent de filtre. Conflictele reale necesită alegerea explicită a variantei. Deciziile se transmit în extensia opțională autentificată `syncResolution` (versiune 1), în afara records; contractul mindcapture-encrypted-v1, mindcapture-transfer-v1 și schema 6 rămân neschimbate. MindMerge 1.0 poate deschide proiecția records și ignoră extensia.
- SHA de la GitHub previne suprascrierea oarbă. 409/422 duc la recitirea ambelor surse (maximum patru tentative). La anulare înainte de upload, datele nu se schimbă.
- După confirmarea remote, înaintea modificării localului, se creează o copie de recuperare criptată completă. Copia, observațiile și Last sync se scriu atomic în aceeași tranzacție. Dacă un alt tab a modificat starea, se recitește și se reîncearcă. Observațiile noi încă neajunse remote sunt marcate pending. Dacă reconcilierea nu este confirmată, repetă Sync. Nu închide aplicația în timpul operațiunii.
- Copia de recuperare: Data → Descarcă copia de recuperare criptată. Este ultima copie anterioară unei modificări locale prin Sync, nu o arhivă nelimitată. Folosește parola de la Sync în momentul creării copiei.
- Absența unui ID nu înseamnă ștergere: înregistrările șterse local pot reapărea. Nu există ștergere remote în acest CR.
- Backup, import/export criptat, CSV, export pentru analiză și MindMerge rămân disponibile. Selectorul de fișiere nu mai filtrează extensiile, inclusiv pe iPhone; verificarea de conținut și autentificarea AES-GCM sunt neschimbate. Dacă este necesar, redenumește un fișier .mcbak în .json fără a-i modifica conținutul.
- Discretion Mode: deblocare prin apăsare de 1,5 s în colțul dreapta jos. Masca nu protejează baza locală de accesul la dispozitiv.
- Vault local separat, AES-256-GCM și PBKDF2-SHA256 600.000 iterații, salt/IV aleatoare; parola nu se persistă în clar. Lock elimină referințele la token și frază din memoria aplicației; Forget șterge vault-ul. Nu se promite ștergerea fizică imediată din memoria browserului. Nu există recuperarea frazei secrete. Nu schimba manual fișierul criptat sau parola; reconfigurarea nu șterge remote.
- Limită envelope 50 MB. GitHub vede ciphertext, dimensiune, cale și istoricul commiturilor. Păstrează repository-ul privat. Folosește HTTPS și un token cu acces limitat.

## Stare testare
Teste automate Node și mock GitHub/IndexedDB trecute; interfața PC/iPhone, repository privat real, retry concurent real, viteza PBKDF2 și comportamentul PWA offline sunt încă de verificat. Nu s-au efectuat cereri către repository-ul utilizatorului. Folosește întâi date de probă și backup.
