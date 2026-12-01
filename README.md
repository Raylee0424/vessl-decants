<div align="center">

<img src="docs/banner.svg" alt="Vessl Decants. Wear it before you buy the bottle." width="100%">

<br><br>

![React](https://img.shields.io/badge/React_18-20262B?style=for-the-badge&logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite_6-59636C?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_4-2F5D3A?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Express](https://img.shields.io/badge/Express_5-20262B?style=for-the-badge&logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-59636C?style=for-the-badge&logo=sqlite&logoColor=white)

**[About](#-about) · [Features](#-features) · [Get started](#-get-started) · [How it works](#%EF%B8%8F-how-it-works) · [Deploy](#-deploy)**

</div>

---

## 🌿 About

A full bottle of fragrance is an expensive guess. A **decant** is a small amount poured from a full bottle into a glass atomizer, so you can wear a scent for a while before you decide.

**Vessl Decants** is a complete small store for selling them. Customers browse by name, brand, note, family or season, pick 2, 5 or 10 ml (with a choice of four bottle colors at 10 ml), then send an order request for delivery or meetup. The seller runs everything from a private admin side: fragrances, photos, prices, stock and orders.

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### 🛍️ For customers

- Search by name, brand or note
- Filter by scent family and season
- Exact peso price for every size
- Four bottle colors to choose from at 10 ml
- Cart that survives a reload
- Order request for delivery or meetup, with a reference number

</td>
<td width="50%" valign="top">

### 🗝️ For the seller

- Add, edit and delete fragrances
- Upload and replace photos
- Switch stock, published and featured
- Fill brand and name from a Fragrantica link
- Track orders from new to completed
- Edit contact details and the FAQ

</td>
</tr>
</table>

> [!NOTE]
> The link helper reads only the text of the URL. It never contacts Fragrantica and never copies its notes or images. Upload images you have the right to use.

## 🚀 Get started

You need **Node.js 22.13 or newer**. The admin password command needs a terminal on macOS or Linux (or WSL).

```bash
git clone https://github.com/Raylee0424/vessl-decants.git
cd vessl-decants
npm install
npm run admin:password
npm run dev
```

| Page | Address |
|:--|:--|
| 🛍️ Store | http://localhost:5173 |
| 🗝️ Admin | http://localhost:5173/admin |

The store starts empty. A fragrance appears once it has an image, at least one price, and is published.

| Command | What it does |
|:--|:--|
| `npm run dev` | Runs the server and the site with live reload |
| `npm test` | Runs the server tests |
| `npm run build` | Builds the site |
| `npm start` | Serves the built site and API in production mode |
| `npm run admin:password` | Sets the admin password and signs out every session |

## ⚙️ How it works

```mermaid
flowchart LR
    C([Customer]) --> S[React store]
    A([Seller]) --> P[React admin]
    S -->|catalog and orders| E[Express API]
    P -->|password session| E
    E --> D[(SQLite)]
    E --> U[/Uploaded images/]
```

- **Prices and availability come from the server.** The browser sends only what was picked.
- **A retried order is not duplicated.** Each order carries a key that the server checks.
- **Uploads are decoded and re-encoded** as WebP, so no uploaded file is served as received.
- **The admin password is stored as a scrypt hash**, sessions are revocable, and login attempts are limited.

```text
vessl-decants
├── server/    API, database, login, images, orders
├── shared/    constants and the link parser
├── src/
│   ├── store/ customer pages
│   └── admin/ seller pages
├── scripts/   admin password command
└── test/      server and parser tests
```

## 📦 Deploy

The host needs a persistent disk and HTTPS. Production admin login refuses plain HTTP. Back up `DATA_DIR`: it holds the database and every image.

| Variable | Purpose | Default |
|:--|:--|:--|
| `DATA_DIR` | Database and uploads | `./data` |
| `PORT` | Server port | `3001` |
| `HOST` | Address to listen on | `127.0.0.1` |
| `PUBLIC_ORIGIN` | Public address, such as `https://shop.example` | request host |
| `TRUST_PROXY` | Set to `1` behind one HTTPS proxy | off |

## 📌 Good to know

- Stock is a switch, not a count, so two customers can request the last pour.
- There is no online payment and no order email. New orders appear in the admin.

<div align="center">
<br>

**Vessl Decants**<br>
<sub>Poured in small amounts. Built with care.</sub>

</div>
