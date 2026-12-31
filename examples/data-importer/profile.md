# Source profile

Generated 2026-12-31 by `scripts/profile_source.py`. Personal data (person names, emails, phones, tax IDs, addresses) is masked.

## Sheet `Clients`

- header row: 3; data rows: 12; blank rows skipped: [14]
- content above the header (title rows, not data): [(1, ['Export ERP Legacy - Clients au 31/12/2026'])]
- merged cells: none

| Column | Inferred type(s) | Fill | Distinct | Examples (masked where personal) | Whitespace issues |
|---|---|---|---|---|---|
| Code Client | text (12) | 12/12 (100%) | 12 | `C00101`; `C00102`; `C00103` |  |
| Raison Sociale | text (12) | 12/12 (100%) | 12 | `Société Alpha Équipements SARL`; `beta distribution`; `Gamma Services` | 1 |
| Type | text (12) | 12/12 (100%) | 4 | `Société`; `societe`; `Particulier` |  |
| Contact | text (2) | 2/12 (16%) | 2 | `So***** Al*** Éq********* SA**`; `Be** Di**********` |  |
| Email | email-like (10), text (1) | 11/12 (91%) | 10 | `c***@alpha-equip.example`; `v***@beta-distrib.example`; `g***@services.example` | 1 |
| Tél | text (7), number as text (3) | 10/12 (83%) | 10 | `********101`; `*****102`; `********103` |  |
| Adresse | text (9) | 9/12 (75%) | 9 | `12* Ru* de* Ol******`; `Zo** In**********`; `Av* Ha*** Bo*******` |  |
| Ville | text (10) | 10/12 (83%) | 8 | `Tunis`; `SFAX`; `Sousse` |  |
| Code Postal | number as text (10) | 10/12 (83%) | 8 | `1002`; `3000`; `4000` |  |
| Pays | text (10) | 10/12 (83%) | 4 | `Tunisie`; `TN`; `Tunisia` |  |
| Matricule Fiscal | text (7) | 7/12 (58%) | 6 | `12**********00`; `76************00`; `FR*********89` |  |
| Date Création | date d/m/y or m/d/y (7), date ISO (1), number cell (1) | 9/12 (75%) | 8 | `15/03/2019`; `2020-07-01`; `43831` |  |
| Plafond Crédit | number as text (8) | 8/12 (66%) | 8 | `5 000,000`; `12000`; `3,500.00` |  |
| Remarques | text (7) | 7/12 (58%) | 7 | `client VIP`; `doublon ?`; `client export` |  |

## Sheet `Articles`

- header row: 1; data rows: 10; blank rows skipped: none
- merged cells: none

| Column | Inferred type(s) | Fill | Distinct | Examples (masked where personal) | Whitespace issues |
|---|---|---|---|---|---|
| Réf | code with leading zero (10) | 10/10 (100%) | 9 | `0001`; `0002`; `0003` |  |
| Désignation | text (10) | 10/10 (100%) | 10 | `Câble électrique 2.5mm² (rouleau 100m)`; `Disjoncteur 16A`; `Tube PVC Ø20 (3m)` |  |
| Famille | text (10) | 10/10 (100%) | 6 | `Electricité`; `Plomberie`; `Services` |  |
| Type | text (10) | 10/10 (100%) | 4 | `Stockable`; `stockable`; `Service` |  |
| Unité | text (10) | 10/10 (100%) | 6 | `Rouleau`; `Pièce`; `pce` |  |
| Prix Vente HT | number as text (9) | 9/10 (90%) | 9 | `89,500`; `12.750`; `4,200` |  |
| Coût | number as text (9) | 9/10 (90%) | 9 | `61.2`; `8,9`; `2.75` |  |
| TVA | number as text (10) | 10/10 (100%) | 3 | `19%`; `19`; `7%` |  |
| Code Barre | number as text (7) | 7/10 (70%) | 6 | `6190000000017`; `6190000000024`; `6190000000031` |  |
| Stock Initial | number as text (8) | 8/10 (80%) | 8 | `120`; `450`; `1 200` |  |
| Actif | text (10) | 10/10 (100%) | 2 | `Oui`; `Non` |  |

## File `tarifs_revendeurs.csv`

- encoding: `cp1252`
- delimiter: `;`
- header row: 1; data rows: 5; blank rows skipped: none

| Column | Inferred type(s) | Fill | Distinct | Examples (masked where personal) | Whitespace issues |
|---|---|---|---|---|---|
| Réf article | code with leading zero (5) | 5/5 (100%) | 5 | `0001`; `0002`; `0003` |  |
| Liste | text (5) | 5/5 (100%) | 1 | `Revendeurs` |  |
| Prix | number as text (5) | 5/5 (100%) | 5 | `82,000`; `11,500`; `3,900` |  |
| Qté min | number as text (5) | 5/5 (100%) | 5 | `10`; `50`; `100` |  |
| Début | date d/m/y or m/d/y (5) | 5/5 (100%) | 1 | `01/01/2027` |  |
| Fin | date d/m/y or m/d/y (3) | 3/5 (60%) | 1 | `31/12/2027` |  |

## Problems found

### Clients

- `Type` values: {'Société': 8, 'societe': 1, 'Particulier': 1, 'Contact': 2} (inconsistent case/accents: `societe` vs `Société`). `Contact` rows are people attached to a company named in column `Contact`.
- duplicate codes: none
- same tax ID on several rows: [['C00101', 'C00104']]
- same normalised name + phone (accents, case, punctuation and legal forms such as SARL ignored): [['C00101', 'C00104']]
- same normalised name (fuzzy, any phone): [['C00101', 'C00104']]
- invalid emails (row, masked): [(6, 'g***@services.example'), (12, 'ze***')]
- emails with trailing spaces: rows [5]
- phone formats seen (digits shown as 9): {'+999 99 999 999': 4, '99999999': 2, '(+999) 99-999-999': 1, '+99999999999': 1, '+99 9 99 99 99 99': 1, '99 999 999': 1}
- `Date Création` formats: ok -> rows [4, 7, 12, 15]; ok: ISO format -> rows [5]; ok: Excel serial number 43831 converted -> rows [6]; ambiguous: 01/02/2021 is valid as dd/mm and mm/dd: not interpreted -> rows [9]; ambiguous: 05/06/2023 is valid as dd/mm and mm/dd: not interpreted -> rows [13]; ok: 07/13/2025 only valid as mm/dd/yyyy (US format), read as month/day -> rows [16]
- `Plafond Crédit` number formats (decimal comma, space and comma thousands separators): {'9 999,999': 1, '99999': 1, '9,999.99': 1, '9999': 3, '9 999': 1, '99 999,999': 1}
- encoding artifacts (UTF-8 read as cp1252) in names: rows [13]
- Arabic script (valid UTF-8, kept as is): rows [15]
- all-lowercase names: rows [5]; all-caps cities: rows [5]
- `Pays` spellings: {'Tunisie': 7, 'TN': 1, 'Tunisia': 1, 'France': 1}; Odoo has no Tunisian states in base data, so no state is set.
- rows without email and phone: [8]
- title row above the header (row 1) and a blank row in the middle of the data (row(s) [14]).

### Articles

- references are text with leading zeros (`0001`...): kept as text. Duplicate references: ['0002']
- duplicate barcodes: ['6190...'] (same rows as the duplicate reference)
- `Famille` spellings: [['Electricité', 'Électricité'], ['Plomberie'], ['Services'], ['Peinture'], ['Quincaillerie']] (accent variants of the same family)
- `Type` values: {'Stockable': 7, 'stockable': 1, 'Service': 1, 'Consommable': 1}
- `Unité` values: {'Rouleau': 1, 'Pièce': 5, 'pce': 1, 'Heure': 1, 'Seau': 1, 'Boîte': 1}
- `TVA` values: {'19%': 8, '19': 1, '7%': 1}
- price formats: {'99,999': 1, '99.999': 1, '9,999': 1, '': 1, '99.99': 1, '99': 1, '999,999': 1, '9': 1, '99,9': 1, '9.999': 1} (empty: rows [5])
- cost formats: {'99.9': 2, '9,9': 1, '9.99': 1, '99': 2, '9.9': 2, '': 1, '9': 1}
- negative stock: [(8, '0006', '-3')]; stock with space separator: [(4, '0003', '1 200')]
- non-'Stockable' types with stock: [(10, '0008', 'Consommable', '80')]
- `Actif` values: {'Oui': 9, 'Non': 1}

### tarifs_revendeurs.csv

- encoding `cp1252` (not UTF-8), separator `;`, decimal comma in `Prix`.
- referential check: products not in the Articles sheet: [(5, '0099')]
- empty end dates (open-ended): rows [3, 5]
- ambiguous dates: none (01/01 and 31/12 read the same in both orders)
- price-list names: {'Revendeurs': 5}

### Referential checks

- every product's family -> category: created by the import (no orphan).
- every partner's country maps to an Odoo country (Tunisie/TN/Tunisia -> Tunisia, France -> France); state not available for TN.
- contacts' parent companies: resolved by normalised name, see mapping.md.
