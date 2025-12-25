/**
 * 360Ghar WhatsApp Bot
 * =====================
 * Production-ready WhatsApp automation for real-estate lead generation
 * 
 * Features:
 * - Language selection (Hindi/English/Hinglish)
 * - Tenant & Owner flows
 * - Bulk outreach with rate limiting
 * - Session persistence
 * - Human-like behavior
 */

const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');

// ============================================================================
// CONFIGURATION
// ============================================================================
const CONFIG = {
    // Outreach settings
    BATCH_SIZE: 20,
    BATCH_GAP_MS: 10 * 60 * 1000, // 10 minutes
    MIN_DELAY_MS: 30 * 1000, // 30 seconds
    MAX_DELAY_MS: 60 * 1000, // 60 seconds
    DAILY_CAP: 50,
    
    // Paths
    DATA_DIR: path.join(__dirname, '..', 'data'),
    LOGS_DIR: path.join(__dirname, '..', 'logs'),
    CSV_PATH: path.join(__dirname, '..', 'owners.csv'),
    
    // Brand
    BRAND_NAME: '360Ghar',
    WEBSITE: 'https://360ghar.com',
    DASHBOARD_LINK: 'https://360ghar.com/dashboard',
    SEARCH_LINK: 'https://360ghar.com/search',
};

// ============================================================================
// DATA STORAGE
// ============================================================================
const LEADS_FILE = path.join(CONFIG.DATA_DIR, 'leads.json');
const SENT_FILE = path.join(CONFIG.DATA_DIR, 'sent.json');
const ERROR_LOG = path.join(CONFIG.LOGS_DIR, 'error.log');

// User sessions (in-memory)
const userSessions = new Map();

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Log error to file
 */
function logError(error, context = '') {
    const timestamp = new Date().toISOString();
    const logEntry = `[${timestamp}] ${context}: ${error.message || error}\n`;
    fs.appendFileSync(ERROR_LOG, logEntry);
    console.error(logEntry);
}

/**
 * Read JSON file safely
 */
function readJsonFile(filePath) {
    try {
        if (!fs.existsSync(filePath)) {
            fs.writeFileSync(filePath, '[]');
            return [];
        }
        const data = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        logError(error, `Reading ${filePath}`);
        return [];
    }
}

/**
 * Write JSON file safely
 */
function writeJsonFile(filePath, data) {
    try {
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    } catch (error) {
        logError(error, `Writing ${filePath}`);
    }
}

/**
 * Save a lead to leads.json
 */
function saveLead(phone, userType, language, requirements) {
    const leads = readJsonFile(LEADS_FILE);
    leads.push({
        phone,
        user_type: userType,
        language,
        requirements,
        timestamp: new Date().toISOString()
    });
    writeJsonFile(LEADS_FILE, leads);
    console.log(`✅ Lead saved: ${phone} (${userType})`);
}

/**
 * Track sent message
 */
function trackSentMessage(phone, templateId) {
    const sent = readJsonFile(SENT_FILE);
    sent.push({
        phone,
        date: new Date().toISOString(),
        template_id: templateId
    });
    writeJsonFile(SENT_FILE, sent);
}

/**
 * Check if already sent to this number
 */
function isAlreadySent(phone) {
    const sent = readJsonFile(SENT_FILE);
    return sent.some(s => s.phone === phone);
}

/**
 * Get today's sent count
 */
function getTodaySentCount() {
    const sent = readJsonFile(SENT_FILE);
    const today = new Date().toISOString().split('T')[0];
    return sent.filter(s => s.date.startsWith(today)).length;
}

/**
 * Random delay between min and max
 */
function randomDelay(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Sleep function
 */
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Get or create user session
 */
function getSession(phone) {
    if (!userSessions.has(phone)) {
        userSessions.set(phone, {
            language: null,
            step: 'language_selection',
            data: {},
            unsubscribed: false
        });
    }
    return userSessions.get(phone);
}

// ============================================================================
// MESSAGE TEMPLATES
// ============================================================================
const MESSAGES = {
    // Welcome message - Language selection
    welcome: {
        hindi: `🏠 *360Ghar* में आपका स्वागत है! 👋

कृपया अपनी भाषा चुनें:

1️⃣ हिंदी
2️⃣ English
3️⃣ Hinglish`,
        english: `🏠 Welcome to *360Ghar*! 👋

Please select your preferred language:

1️⃣ हिंदी
2️⃣ English
3️⃣ Hinglish`,
        hinglish: `🏠 *360Ghar* mein aapka swagat hai! 👋

Please apni language choose karein:

1️⃣ हिंदी
2️⃣ English
3️⃣ Hinglish`
    },
    
    // Main menu
    menu: {
        hindi: `🏠 *360Ghar* - गुरुग्राम की #1 PG & रेंटल प्लेटफॉर्म

आप क्या करना चाहते हैं?

1️⃣ किराये पर लेना (Rent)
2️⃣ खरीदना (Buy)
3️⃣ प्रॉपर्टी लिस्ट करें`,
        english: `🏠 *360Ghar* - Gurugram's #1 PG & Rental Platform

What would you like to do?

1️⃣ Rent a Property
2️⃣ Buy a Property
3️⃣ List Your Property`,
        hinglish: `🏠 *360Ghar* - Gurugram ki #1 PG & Rental Platform

Aap kya karna chahte hain?

1️⃣ Rent pe lena
2️⃣ Khareedna (Buy)
3️⃣ Property List karna`
    },
    
    // Tenant flow
    askCity: {
        hindi: `🌆 आप किस शहर/एरिया में प्रॉपर्टी ढूंढ रहे हैं?

(जैसे: Sector 48, DLF Phase 3, Sohna Road)`,
        english: `🌆 Which city/area are you looking for property in?

(e.g., Sector 48, DLF Phase 3, Sohna Road)`,
        hinglish: `🌆 Aap kis city/area mein property dhoondh rahe hain?

(jaise: Sector 48, DLF Phase 3, Sohna Road)`
    },
    
    askBudget: {
        hindi: `💰 आपका मासिक बजट क्या है?

(जैसे: 10000, 15000, 20000+)`,
        english: `💰 What is your monthly budget?

(e.g., 10000, 15000, 20000+)`,
        hinglish: `💰 Aapka monthly budget kitna hai?

(jaise: 10000, 15000, 20000+)`
    },
    
    askBHK: {
        hindi: `🏠 आपको कितने BHK चाहिए?

1️⃣ 1 RK / Studio
2️⃣ 1 BHK
3️⃣ 2 BHK
4️⃣ 3 BHK+
5️⃣ PG / Shared`,
        english: `🏠 How many BHK do you need?

1️⃣ 1 RK / Studio
2️⃣ 1 BHK
3️⃣ 2 BHK
4️⃣ 3 BHK+
5️⃣ PG / Shared`,
        hinglish: `🏠 Aapko kitne BHK chahiye?

1️⃣ 1 RK / Studio
2️⃣ 1 BHK
3️⃣ 2 BHK
4️⃣ 3 BHK+
5️⃣ PG / Shared`
    },
    
    tenantComplete: {
        hindi: `✅ धन्यवाद! आपकी जानकारी सेव कर ली गई है।

🔍 अभी प्रॉपर्टी देखें: ${CONFIG.SEARCH_LINK}

हमारी टीम जल्द ही आपसे संपर्क करेगी! 🙏`,
        english: `✅ Thank you! Your requirements have been saved.

🔍 Browse properties now: ${CONFIG.SEARCH_LINK}

Our team will contact you shortly! 🙏`,
        hinglish: `✅ Dhanyavaad! Aapki details save kar li gayi hain.

🔍 Abhi properties dekhen: ${CONFIG.SEARCH_LINK}

Hamari team jaldi hi aapko contact karegi! 🙏`
    },
    
    // Owner flow
    askPropertyType: {
        hindi: `🏢 आप किस प्रकार की प्रॉपर्टी लिस्ट करना चाहते हैं?

1️⃣ PG / Hostel
2️⃣ Flat / Apartment
3️⃣ Independent House
4️⃣ Commercial Space`,
        english: `🏢 What type of property do you want to list?

1️⃣ PG / Hostel
2️⃣ Flat / Apartment
3️⃣ Independent House
4️⃣ Commercial Space`,
        hinglish: `🏢 Aap kis type ki property list karna chahte hain?

1️⃣ PG / Hostel
2️⃣ Flat / Apartment
3️⃣ Independent House
4️⃣ Commercial Space`
    },
    
    askLocation: {
        hindi: `📍 प्रॉपर्टी का पता/लोकेशन बताएं:

(जैसे: Sector 48, Near IFFCO Chowk)`,
        english: `📍 Please share the property location:

(e.g., Sector 48, Near IFFCO Chowk)`,
        hinglish: `📍 Property ka location batayein:

(jaise: Sector 48, Near IFFCO Chowk)`
    },
    
    askRent: {
        hindi: `💵 मासिक किराया क्या है?

(जैसे: 8000, 12000, 25000)`,
        english: `💵 What is the monthly rent?

(e.g., 8000, 12000, 25000)`,
        hinglish: `💵 Monthly rent kitna hai?

(jaise: 8000, 12000, 25000)`
    },
    
    askContact: {
        hindi: `📱 संपर्क नंबर दें जिस पर किराएदार कॉल कर सकें:`,
        english: `📱 Please share a contact number for tenants to reach you:`,
        hinglish: `📱 Contact number dijiye jis par tenants call kar sakein:`
    },
    
    ownerComplete: {
        hindi: `✅ बधाई! आपकी प्रॉपर्टी रजिस्टर हो गई है।

🎥 360° वर्चुअल टूर के साथ FREE लिस्टिंग!

📊 अपना डैशबोर्ड देखें: ${CONFIG.DASHBOARD_LINK}

हमारी टीम 24 घंटे में संपर्क करेगी। 🙏`,
        english: `✅ Congratulations! Your property has been registered.

🎥 FREE listing with 360° Virtual Tour!

📊 View your dashboard: ${CONFIG.DASHBOARD_LINK}

Our team will contact you within 24 hours. 🙏`,
        hinglish: `✅ Badhai ho! Aapki property register ho gayi hai.

🎥 FREE listing with 360° Virtual Tour!

📊 Apna dashboard dekhen: ${CONFIG.DASHBOARD_LINK}

Hamari team 24 hours mein contact karegi. 🙏`
    },
    
    // FAQ responses
    faq: {
        free: {
            hindi: `✅ हां, *360Ghar* पर प्रॉपर्टी लिस्ट करना बिल्कुल FREE है!

🎥 आपको मिलेगा:
• 360° वर्चुअल टूर
• प्रोफेशनल फोटोग्राफी
• वेरिफाइड लिस्टिंग बैज

🌐 ${CONFIG.WEBSITE}`,
            english: `✅ Yes, listing on *360Ghar* is completely FREE!

🎥 You get:
• 360° Virtual Tour
• Professional Photography
• Verified Listing Badge

🌐 ${CONFIG.WEBSITE}`,
            hinglish: `✅ Haan, *360Ghar* par property list karna bilkul FREE hai!

🎥 Aapko milega:
• 360° Virtual Tour
• Professional Photography
• Verified Listing Badge

🌐 ${CONFIG.WEBSITE}`
        },
        commission: {
            hindi: `💰 *360Ghar* कोई कमीशन नहीं लेता!

हम मालिकों और किराएदारों को सीधे जोड़ते हैं।

कोई हिडन चार्ज नहीं। कोई ब्रोकरेज नहीं। 🙏`,
            english: `💰 *360Ghar* charges ZERO commission!

We connect owners and tenants directly.

No hidden charges. No brokerage. 🙏`,
            hinglish: `💰 *360Ghar* koi commission nahi leta!

Hum owners aur tenants ko directly jodte hain.

Koi hidden charge nahi. Koi brokerage nahi. 🙏`
        },
        howItWorks: {
            hindi: `🏠 *360Ghar कैसे काम करता है?*

1️⃣ आप प्रॉपर्टी लिस्ट करें
2️⃣ हम FREE 360° टूर बनाएं
3️⃣ किराएदार ऑनलाइन देखें
4️⃣ सीधे संपर्क करें

🎥 बिना विजिट के प्रॉपर्टी देखें!

🌐 ${CONFIG.WEBSITE}`,
            english: `🏠 *How 360Ghar Works?*

1️⃣ You list your property
2️⃣ We create FREE 360° tour
3️⃣ Tenants browse online
4️⃣ Direct contact with you

🎥 View properties without physical visit!

🌐 ${CONFIG.WEBSITE}`,
            hinglish: `🏠 *360Ghar kaise kaam karta hai?*

1️⃣ Aap property list karein
2️⃣ Hum FREE 360° tour banayein
3️⃣ Tenants online dekhein
4️⃣ Seedha contact karein

🎥 Bina visit ke property dekho!

🌐 ${CONFIG.WEBSITE}`
        }
    },
    
    // Stop/Unsubscribe
    unsubscribe: {
        hindi: `✅ आपको अनसब्सक्राइब कर दिया गया है।

अगर आप फिर से जुड़ना चाहें तो "START" भेजें। 🙏`,
        english: `✅ You have been unsubscribed.

Send "START" if you wish to reconnect. 🙏`,
        hinglish: `✅ Aapko unsubscribe kar diya gaya hai.

Agar dobara judna chahein toh "START" bhejein. 🙏`
    },
    
    // Unknown input
    unknown: {
        hindi: `❓ मैं समझ नहीं पाया।

मेन मेनू के लिए "menu" या "0" भेजें।`,
        english: `❓ I didn't understand that.

Send "menu" or "0" for main menu.`,
        hinglish: `❓ Main samajh nahi paaya.

Main menu ke liye "menu" ya "0" bhejein.`
    }
};

// Outreach templates (A/B/C)
const OUTREACH_TEMPLATES = {
    A: (area) => `🏠 Namaste!

Main *360Ghar* se baat kar raha hoon - Gurugram ki #1 PG & Rental Platform.

Humne suna hai aapka ${area} mein property hai. Hum aapko FREE mein:

✅ 360° Virtual Tour
✅ Professional Photos
✅ Verified Listing Badge
✅ 10,000+ Active Tenants

Interested hain? Reply karein "YES"

🌐 ${CONFIG.WEBSITE}`,

    B: (area) => `👋 Namaste!

Main *360Ghar* se contact kar raha hoon.

Kya aap ${area} mein apni property rent par dena chahte hain?

Hum aapke liye ZERO cost listing karte hain with:
🎥 360° Virtual Tour
📸 HD Photography
✅ Verified Badge

FREE mein list karein - Reply "LIST"

🌐 ${CONFIG.WEBSITE}`,

    C: (area) => `🏠 *360Ghar* - Gurugram's #1 Rental Platform

Namaste! Main 360Ghar se baat kar raha hoon.

Aapke ${area} property ke liye FREE 360° Virtual Tour offer hai!

💡 Benefits:
• 10,000+ monthly visitors
• Direct tenant contact
• No commission

Interest hai? "HAAN" reply karein ya call schedule karein.

🌐 ${CONFIG.WEBSITE}`
};

// ============================================================================
// MESSAGE HANDLER
// ============================================================================

/**
 * Process incoming message and return appropriate response
 */
async function handleMessage(client, message) {
    const phone = message.from.replace('@c.us', '');
    const text = message.body.trim().toLowerCase();
    const session = getSession(phone);
    
    console.log(`📩 Message from ${phone}: ${text}`);
    
    // Check for STOP/UNSUBSCRIBE
    if (['stop', 'unsubscribe', 'रुको', 'band karo'].includes(text)) {
        session.unsubscribed = true;
        session.step = 'unsubscribed';
        return MESSAGES.unsubscribe.hinglish;
    }
    
    // Check for START (resubscribe)
    if (text === 'start' && session.unsubscribed) {
        session.unsubscribed = false;
        session.step = 'language_selection';
        session.language = null;
        return MESSAGES.welcome.hinglish;
    }
    
    // If unsubscribed, ignore
    if (session.unsubscribed) {
        return null;
    }
    
    // FAQ detection (can happen at any step)
    if (text.includes('free') || text.includes('muft') || text.includes('फ्री')) {
        const lang = session.language || 'hinglish';
        return MESSAGES.faq.free[lang];
    }
    if (text.includes('commission') || text.includes('brokerage') || text.includes('कमीशन')) {
        const lang = session.language || 'hinglish';
        return MESSAGES.faq.commission[lang];
    }
    if (text.includes('how') || text.includes('kaise') || text.includes('कैसे')) {
        const lang = session.language || 'hinglish';
        return MESSAGES.faq.howItWorks[lang];
    }
    
    // STEP: Language Selection
    if (session.step === 'language_selection' || !session.language) {
        if (text === '1' || text.includes('hindi') || text.includes('हिंदी')) {
            session.language = 'hindi';
            session.step = 'main_menu';
            return MESSAGES.menu.hindi;
        } else if (text === '2' || text.includes('english')) {
            session.language = 'english';
            session.step = 'main_menu';
            return MESSAGES.menu.english;
        } else if (text === '3' || text.includes('hinglish')) {
            session.language = 'hinglish';
            session.step = 'main_menu';
            return MESSAGES.menu.hinglish;
        } else {
            // First message - show language selection
            return MESSAGES.welcome.hinglish;
        }
    }
    
    const lang = session.language;
    
    // MENU command
    if (text === 'menu' || text === '0') {
        session.step = 'main_menu';
        session.data = {};
        return MESSAGES.menu[lang];
    }
    
    // STEP: Main Menu
    if (session.step === 'main_menu') {
        if (text === '1' || text.includes('rent') || text.includes('किरा')) {
            session.step = 'tenant_city';
            session.data.userType = 'tenant';
            session.data.purpose = 'rent';
            return MESSAGES.askCity[lang];
        } else if (text === '2' || text.includes('buy') || text.includes('खरीद')) {
            session.step = 'tenant_city';
            session.data.userType = 'tenant';
            session.data.purpose = 'buy';
            return MESSAGES.askCity[lang];
        } else if (text === '3' || text.includes('list') || text.includes('property') || text.includes('interested')) {
            session.step = 'owner_type';
            session.data.userType = 'owner';
            return MESSAGES.askPropertyType[lang];
        }
        return MESSAGES.menu[lang];
    }
    
    // ======== TENANT FLOW ========
    if (session.step === 'tenant_city') {
        session.data.city = message.body.trim();
        session.step = 'tenant_budget';
        return MESSAGES.askBudget[lang];
    }
    
    if (session.step === 'tenant_budget') {
        session.data.budget = message.body.trim();
        session.step = 'tenant_bhk';
        return MESSAGES.askBHK[lang];
    }
    
    if (session.step === 'tenant_bhk') {
        const bhkMap = { '1': '1RK', '2': '1BHK', '3': '2BHK', '4': '3BHK+', '5': 'PG' };
        session.data.bhk = bhkMap[text] || message.body.trim();
        
        // Save lead
        saveLead(phone, 'tenant', lang, {
            purpose: session.data.purpose,
            city: session.data.city,
            budget: session.data.budget,
            bhk: session.data.bhk
        });
        
        session.step = 'main_menu';
        session.data = {};
        return MESSAGES.tenantComplete[lang];
    }
    
    // ======== OWNER FLOW ========
    if (session.step === 'owner_type') {
        const typeMap = { '1': 'PG/Hostel', '2': 'Flat', '3': 'House', '4': 'Commercial' };
        session.data.propertyType = typeMap[text] || message.body.trim();
        session.step = 'owner_location';
        return MESSAGES.askLocation[lang];
    }
    
    if (session.step === 'owner_location') {
        session.data.location = message.body.trim();
        session.step = 'owner_rent';
        return MESSAGES.askRent[lang];
    }
    
    if (session.step === 'owner_rent') {
        session.data.rent = message.body.trim();
        session.step = 'owner_contact';
        return MESSAGES.askContact[lang];
    }
    
    if (session.step === 'owner_contact') {
        session.data.contact = message.body.trim();
        
        // Save lead
        saveLead(phone, 'owner', lang, {
            propertyType: session.data.propertyType,
            location: session.data.location,
            rent: session.data.rent,
            contact: session.data.contact
        });
        
        session.step = 'main_menu';
        session.data = {};
        return MESSAGES.ownerComplete[lang];
    }
    
    // Unknown state - show menu
    return MESSAGES.unknown[lang];
}

// ============================================================================
// BULK OUTREACH SYSTEM
// ============================================================================

/**
 * Read owners from CSV
 */
function readOwnersCSV() {
    return new Promise((resolve, reject) => {
        const owners = [];
        
        if (!fs.existsSync(CONFIG.CSV_PATH)) {
            console.log('⚠️ owners.csv not found');
            resolve([]);
            return;
        }
        
        fs.createReadStream(CONFIG.CSV_PATH)
            .pipe(csv())
            .on('data', (row) => {
                if (row.phone) {
                    owners.push({
                        phone: row.phone.toString().replace(/\D/g, ''),
                        area: row.area || 'Gurugram',
                        pgName: row.pg_name || ''
                    });
                }
            })
            .on('end', () => {
                console.log(`📋 Loaded ${owners.length} owners from CSV`);
                resolve(owners);
            })
            .on('error', (error) => {
                logError(error, 'Reading CSV');
                reject(error);
            });
    });
}

/**
 * Run bulk outreach campaign
 */
async function runOutreach(client) {
    console.log('\n🚀 Starting Bulk Outreach Campaign...\n');
    
    const owners = await readOwnersCSV();
    const templates = ['A', 'B', 'C'];
    let templateIndex = 0;
    let sentCount = 0;
    let batchCount = 0;
    
    for (const owner of owners) {
        // Check daily cap
        if (getTodaySentCount() >= CONFIG.DAILY_CAP) {
            console.log('📛 Daily cap reached. Stopping outreach.');
            break;
        }
        
        // Skip if already sent
        if (isAlreadySent(owner.phone)) {
            console.log(`⏭️ Skipping ${owner.phone} (already sent)`);
            continue;
        }
        
        // Batch gap
        if (batchCount > 0 && batchCount % CONFIG.BATCH_SIZE === 0) {
            console.log(`⏳ Batch complete. Waiting ${CONFIG.BATCH_GAP_MS / 60000} minutes...`);
            await sleep(CONFIG.BATCH_GAP_MS);
        }
        
        try {
            // Get template
            const templateKey = templates[templateIndex % 3];
            const message = OUTREACH_TEMPLATES[templateKey](owner.area);
            const chatId = `${owner.phone}@c.us`;
            
            // Simulate typing
            const chat = await client.getChatById(chatId);
            await chat.sendStateTyping();
            await sleep(randomDelay(2000, 4000));
            
            // Send message
            await client.sendMessage(chatId, message);
            
            // Track
            trackSentMessage(owner.phone, templateKey);
            sentCount++;
            batchCount++;
            templateIndex++;
            
            console.log(`✅ Sent to ${owner.phone} (Template ${templateKey}) [${sentCount}/${owners.length}]`);
            
            // Random delay before next
            const delay = randomDelay(CONFIG.MIN_DELAY_MS, CONFIG.MAX_DELAY_MS);
            console.log(`⏳ Waiting ${delay / 1000}s before next message...`);
            await sleep(delay);
            
        } catch (error) {
            logError(error, `Sending to ${owner.phone}`);
        }
    }
    
    console.log(`\n✅ Outreach complete! Sent ${sentCount} messages.\n`);
}

// ============================================================================
// MAIN CLIENT INITIALIZATION
// ============================================================================

const client = new Client({
    authStrategy: new LocalAuth({
        dataPath: path.join(__dirname, '..', '.wwebjs_auth')
    }),
    puppeteer: {
        headless: true,
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--disable-gpu'
        ]
    }
});

// QR Code generation
client.on('qr', (qr) => {
    console.log('\n📱 Scan this QR code with WhatsApp:\n');
    qrcode.generate(qr, { small: true });
});

// Ready event
client.on('ready', async () => {
    console.log('\n✅ 360Ghar Bot is ready!');
    console.log('📱 Connected to WhatsApp');
    console.log(`🌐 Brand: ${CONFIG.BRAND_NAME}`);
    console.log(`📁 Data: ${CONFIG.DATA_DIR}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    
    // Check if outreach mode
    if (process.argv.includes('--outreach')) {
        await runOutreach(client);
    }
});

// Message handler
client.on('message', async (message) => {
    // Ignore group messages and status updates
    if (message.isGroupMsg || message.from === 'status@broadcast') {
        return;
    }
    
    try {
        // Get chat for typing indicator
        const chat = await message.getChat();
        
        // Simulate typing (human-like)
        await chat.sendStateTyping();
        await sleep(randomDelay(1000, 3000));
        
        // Get response
        const response = await handleMessage(client, message);
        
        if (response) {
            // Small delay before sending
            await sleep(randomDelay(500, 1500));
            await message.reply(response);
        }
        
    } catch (error) {
        logError(error, `Handling message from ${message.from}`);
    }
});

// Authenticated event
client.on('authenticated', () => {
    console.log('🔐 Authenticated successfully!');
});

// Auth failure
client.on('auth_failure', (msg) => {
    logError(msg, 'Authentication failed');
    console.error('❌ Authentication failed:', msg);
});

// Disconnected
client.on('disconnected', (reason) => {
    logError(reason, 'Disconnected');
    console.log('❌ Disconnected:', reason);
});

// Start the client
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('   🏠 360Ghar WhatsApp Bot');
console.log('   Gurugram\'s #1 PG & Rental Platform');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('\n🔄 Initializing...\n');

client.initialize();
