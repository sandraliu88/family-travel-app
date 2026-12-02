# Family Travel App — Google AI Studio Edition

A mobile-first, one-handed baby travel companion built for **Google AI Studio Build** (React 19 + Vite + TypeScript + Tailwind CSS + `@google/genai`).

Tailored for first-time parents traveling with a baby who is **starting solids/snacks** and doing **stroller-first sightseeing**, with curated stops across **San Francisco**, **Tokyo**, and **London** plus live **Gemini + Google Maps grounding** for *any* destination.

## Open & Vibe-Code in Google AI Studio

### Option 1 — Import from GitHub (Smoothest Round-Trip Sync)
1. Push this folder to a new GitHub repository.
2. Open [Google AI Studio](https://aistudio.google.com) -> **Build**.
3. Click **`+`** -> **Import from GitHub** and select your repo.
4. AI Studio automatically injects `GEMINI_API_KEY` so the **Find Anywhere (Gemini + Maps)** search works immediately in the live preview!

### Option 2 — Run Locally
```bash
npm install
cp .env.example .env.local   # Add your GEMINI_API_KEY from https://aistudio.google.com/apikey
npm run dev
```

## Fun Prompts to Vibe-Code Next in AI Studio
- *"Add a one-tap 'Last Fed / Next Snack' countdown bar at the top that suggests the nearest high-chair cafe or mother room when under 30 minutes remain."*
- *"Add a 'Local Phrases' card on each city view showing 'Where is the nursing room?' and 'Do you have a high chair?' in large text for Tokyo (Japanese) and Paris (French)."*
- *"Add a 'Share Day Plan' button on the Trip Planner that copies a clean emoji-free text itinerary I can send to my partner over WhatsApp or Messages."*
