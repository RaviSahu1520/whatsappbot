# 360Ghar WhatsApp Bot 🏠

Production-ready WhatsApp automation for real-estate lead generation in Gurugram.

## Quick Start

```bash
# Install dependencies
npm install

# Start the bot
npm start

# Scan QR code with WhatsApp
```

## Features

| Feature | Status |
|---------|--------|
| Language Selection (Hindi/English/Hinglish) | ✅ |
| Tenant Flow (Rent/Buy) | ✅ |
| Owner Flow (List Property) | ✅ |
| FAQ Auto-replies | ✅ |
| Bulk Outreach with Rate Limiting | ✅ |
| Session Persistence | ✅ |
| Human-like Behavior | ✅ |
| Local JSON Storage | ✅ |

## Project Structure

```
/whatsappbot
├── src/
│   └── index.js         # Main bot logic
├── data/
│   ├── leads.json       # Saved leads
│   └── sent.json        # Sent message tracking
├── logs/
│   └── error.log        # Error logs
├── owners.csv           # Bulk outreach targets
├── package.json
└── README.md
```

## Commands

| Command | Description |
|---------|-------------|
| `npm start` | Start bot (inbound only) |
| `npm run outreach` | Start bot + run bulk outreach |

## Configuration

Edit `src/index.js` CONFIG section:

```javascript
const CONFIG = {
    BATCH_SIZE: 20,           // Messages per batch
    BATCH_GAP_MS: 600000,     // 10 min between batches
    MIN_DELAY_MS: 30000,      // Min delay between messages
    MAX_DELAY_MS: 60000,      // Max delay between messages
    DAILY_CAP: 50,            // Max messages per day
};
```

## Bulk Outreach

1. Add contacts to `owners.csv`:
   ```csv
   phone,area,pg_name
   919876543210,Sector 48,Sunrise PG
   ```

2. Run outreach:
   ```bash
   npm run outreach
   ```

### Safety Features
- Random delays (30-60 sec)
- Batch processing (20 messages, 10-min gaps)
- Daily cap (50-100 messages)
- 3 rotating templates (A/B/C)
- Never re-sends to same number

## User Flows

### Language Selection (First Message)
Any incoming message triggers:
```
1️⃣ हिंदी
2️⃣ English
3️⃣ Hinglish
```

### Main Menu
```
1️⃣ Rent
2️⃣ Buy
3️⃣ List Property
```

### Tenant Flow
City → Budget → BHK → Save Lead → Search Link

### Owner Flow
Property Type → Location → Rent → Contact → Save Lead → Dashboard Link

## Data Storage

### leads.json
```json
{
  "phone": "919876543210",
  "user_type": "tenant",
  "language": "hinglish",
  "requirements": {
    "city": "Sector 48",
    "budget": "15000",
    "bhk": "1BHK"
  },
  "timestamp": "2024-01-01T10:00:00.000Z"
}
```

### sent.json
```json
{
  "phone": "919876543210",
  "date": "2024-01-01T10:00:00.000Z",
  "template_id": "A"
}
```

## Keywords

| User Says | Bot Action |
|-----------|------------|
| `STOP` / `UNSUBSCRIBE` | Opt-out |
| `START` | Re-subscribe |
| `menu` / `0` | Show main menu |
| `free` / `muft` | FAQ: Is it free? |
| `commission` | FAQ: Commission? |
| `how` / `kaise` | FAQ: How it works |

## Session Persistence

Bot uses `LocalAuth` strategy. After first QR scan, subsequent restarts won't require scanning again.

Auth data stored in: `.wwebjs_auth/`

## Error Handling

All errors logged to: `logs/error.log`

## ⚠️ Important Notes

1. **Dedicated Number**: Use a separate WhatsApp number (ban risk accepted)
2. **Rate Limits**: Respect the configured delays to avoid blocks
3. **No Personal Names**: Bot never uses human names

## Tech Stack

- Node.js
- whatsapp-web.js
- qrcode-terminal
- csv-parser

## License

MIT © 360Ghar.com
