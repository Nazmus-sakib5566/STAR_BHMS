# STAR Buying House

Web system for a garments buying house: buyers, requirements, tech packs, quotations, samples, purchase orders, TNA, QC, shipments, payments and reports.

- `backend`: Node.js, Express, MongoDB Atlas
- `frontend`: HTML, CSS and JavaScript (served by the backend)

## Run

```
cd backend
npm install
copy .env.example .env
npm run create-admin
npm start
```

Fill in your own values in `.env` before `npm run create-admin`. Then open http://localhost:5000.

Never commit `.env`: it holds the database password.
