# Handoff: MDM register (registo), 29 Nov 2026

For whoever continues this work (a person or a new Claude session). Written in English; the app's UI is in European Portuguese.

## What this is

The internal register of MDM (air-conditioning installation and maintenance, Lisbon): one web page, `website/registo/index.html`, no build step, data in Supabase (project `kfhxlrikqjynvjdtywuc`), published by Netlify at www.mdmassist.pt/registo. It must run on old iPads (iOS 12). Read `website/registo/LEIA-ME.md` first, then `website/registo/PLANO-MELHORIAS.md`.

## State on main (`504ce41`)

| PR | What it added |
|---|---|
| 45 | Offline use (service worker, cached reads, save queue), service report (RI, FM-TEC-04) signed on the iPad, quote price calculator from the owner's package |
| 47 | Fixes from an audit of PR 45: offline (13 of 16 fixed, 3 partly), calculator (19 of 19), service report (13 of 15, 2 partly) |
| 56 | «Modo simples» (menu reduced to Hoje, Pedidos, A contactar, Mais; three lists on Hoje) and «Fechar o trabalho» (short form for technicians: summary, materials, hours, outcome) |

Work branch: `claude/epic-bardeen-v36lwv`, level with main. No open pull request.

## Production (last checked 4 Nov; may have changed)

- One login (the owner, role chefe). No technicians in the agenda.
- 27 requests, 25 still «por confirmar», so the automatic follow-ups skip them.
- No SAF-T month imported, no price table, no client records.
- Calculator data is loaded in `config` key `orcamento_motor` (hidden from technicians by the database).
- **Not applied:** `website/registo/supabase/orcamento-calculo.sql`. The approval prompt expired twice. Until it runs, costs typed in the calculator stay only on the device where they were typed. Safe to run more than once.

## Waiting on the owner

1. Names and emails of the office person and the technicians (logins, roles, agenda).
2. OK to read the maintenance contracts in Google Drive and build the list of contract clients. There is no single list: contracts are separate Word and PDF files in client folders.
3. One SAF-T export from SoftGCom, imported under Mais › Faturação. SoftGCom has no API, so this stays manual.
4. Confirm or close the 25 old requests.
5. "apply" for the SQL above.
6. Test on the real iPads, old and new. Nothing so far was run on a real iOS 12 device.

## Owner's decisions and rules

- Get the register used before building more. Users for now: the owner and the office; technicians only use «Fechar o trabalho».
- Quotes are made outside the register with the MDM quote skill; the register logs number, value and date.
- The three leaks to fix: slow or forgotten quotes, work done but not billed, contract clients forgotten.
- The system never sends a message to a client by itself: drafts only.
- Register data, client data and prices never go into the repository.
- No en or em dashes in anything written. ES2018 only (no `?.`, `??`, lookbehind, flex `gap` without the SEM-GAP block, CSS `inset`, pointer events).
  - The ES2018 rule in the line above ended on 30/11/2026: the old iPad (iOS 12) is no longer supported, so modern JavaScript and CSS are allowed.
- Standing instruction: proceed without asking each time and report afterwards; merge when tests pass.

## Not built (ideas discussed, in the order suggested)

1. Contract visits created automatically each month (needs the contract list).
2. Photos and stored PDFs (Supabase Storage; the owner approved a private bucket).
3. Checklists per job type and a small rules engine for blocked steps ("gates").
4. Internal tasks on the existing board; a manual (knowledge base); mentions.
5. Survey per room, client-facing quote mode, receivables by age, purchase orders, stock.

Known gaps left from PR 47: agenda «Feita», «Confirmada», «Cancelar» need the network; the change log records sync time, not edit time; the service report cannot be sent to the client or stored as a PDF.

## Open questions

- Selling the register to other AC companies: asked through SuperMe on 16 Nov; the answers were never read (https://superme.ai/chat/2h5x9v9h73lo56i5xb1zv).
- Open-source automation tools looked at (n8n, Activepieces, Odoo community field-service modules): advice so far is to add none and use Supabase scheduled jobs and Netlify functions.

## Warning: the browser test suites are gone

The 14 Playwright suites, their helpers (`pgstub.js`, `pgroute.mjs`, seed scripts, `suites.sh`, `estatico.sh`) and the local Postgres lived only in the cloud session's scratch folder and `/var/tmp`. Both were wiped. They were never committed, because they sat next to real price data. What remains in the repository:

- `python3 website/build.py --check` (includes the iOS 12 syntax checks and the engine test `website/tests/orcamento-motor.mjs`).
- `python3 website/publica.py`.
- CI: pytest, circuit planner tests, website build and link check.

Before the next change to `index.html`, rebuild a browser test harness (a Supabase stub answering from a local Postgres loaded with the SQL files and made-up requests) and commit it to the repository this time, without any real data.
