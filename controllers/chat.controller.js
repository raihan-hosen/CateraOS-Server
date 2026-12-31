import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { env } from '../config/env.js';

function parseAsk(text) {
  const lower = String(text).toLowerCase();
  const guests = Number((lower.match(/(\d+)\s*(guests?|people|persons?)/) || [])[1] || 0) || null;
  const budgetMatch = lower.match(/(?:bdt|taka|৳|tk\.?)?\s*([\d,]+(?:\.\d+)?)\s*(?:bdt|taka|budget)/) || lower.match(/budget[^0-9]*([\d,]+)/);
  const budget = budgetMatch ? Number(String(budgetMatch[1]).replace(/,/g, '')) : null;
  const eventTypes = ['wedding', 'corporate', 'birthday', 'anniversary', 'family', 'outdoor'];
  const eventType = eventTypes.find(e => lower.includes(e)) || null;
  const foods = ['biryani', 'chicken', 'beef', 'fish', 'vegetarian', 'vegan', 'halal', 'dessert', 'cake', 'salad', 'soup', 'kebab', 'pasta', 'rice'];
  const foodPreferences = foods.filter(f => lower.includes(f));
  return { guests, budget, budgetPerPerson: guests && budget ? budget / guests : null, eventType, foodPreferences };
}

function menuText(pkg) {
  if (!Array.isArray(pkg.menuItems)) return '';
  return pkg.menuItems.map(cat => `${cat.category || ''}: ${(cat.items || []).map(i => `${i.name} ${i.description || ''}`).join(' ')}`).join(' ').toLowerCase();
}

export const chat = asyncHandler(async (req, res) => {
  const messages = Array.isArray(req.body?.messages) ? req.body.messages.slice(-10) : [];
  const message = String(req.body?.message || messages.at(-1)?.content || '').trim().slice(0, 1200);
  if (!message) return res.status(422).json({ success: false, message: 'Message is required' });
  const ask = parseAsk(messages.map(m => m.content || '').join(' ') + ' ' + message);
  const db = await getDb();
  let packages = await db.collection('packages').find({ availability: true }).limit(200).toArray();
  if (ask.budgetPerPerson) packages = packages.filter(p => Number(p.pricePerPerson) <= ask.budgetPerPerson);
  if (ask.guests) packages = packages.filter(p => Number(p.pricePerPerson) >= 0 && (!p.minimumGuests || ask.guests >= p.minimumGuests));
  if (ask.eventType) {
    const byEvent = packages.filter(p => String(p.category || '').toLowerCase().includes(ask.eventType) || String(p.name || '').toLowerCase().includes(ask.eventType) || String(p.description || '').toLowerCase().includes(ask.eventType));
    if (byEvent.length) packages = byEvent;
  }
  if (ask.foodPreferences.length) {
    const byFood = packages.filter(p => ask.foodPreferences.some(f => menuText(p).includes(f)));
    if (byFood.length) packages = byFood;
  }
  packages = packages.slice(0, 8);
  const grounded = packages.map(p => ({ id: String(p._id), name: p.name, category: p.category, pricePerPerson: p.pricePerPerson, minimumGuests: p.minimumGuests }));

  const fallback = packages.length
    ? `I found ${packages.length} real package${packages.length > 1 ? 's' : ''}${ask.budgetPerPerson ? ` within ৳${Math.round(ask.budgetPerPerson)} per person` : ''}: ${packages.map(p => `${p.name} (৳${p.pricePerPerson}/person, min ${p.minimumGuests || 1} guests)`).join('; ')}. Open one of the linked packages to book.`
    : `No available package matches${ask.budgetPerPerson ? ` within ৳${Math.round(ask.budgetPerPerson)} per person` : ''}${ask.guests ? ` for ${ask.guests} guests` : ''}. Try a higher per-person budget or a different event type.`;

  let reply = fallback;
  if (env.GEMINI_API_KEY) {
    try {
      const system = `You are CateraOS Assistant. Recommend ONLY packages from this JSON list: ${JSON.stringify(grounded)}. Never invent prices, availability, menus or packages. If the list is empty, honestly say nothing matches and suggest changing budget, guests or event type. Answer booking/payment questions from these rules: fixed price per person calculated by server; booking Pending→Confirmed→Preparation→In Progress→Completed; cancelled by customer only while Pending; payment only after Completed and only marked Paid after SSLCommerz server verification; no quotations, negotiation, advance or partial payment. Keep replies short and safe as plain text.`;
      const contents = [
        ...messages.slice(-8).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content || '').slice(0, 1000) }] })),
        { role: 'user', parts: [{ text: message }] },
      ];
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: 500, temperature: 0.2 } }),
      });
      const data = await r.json().catch(() => ({}));
      const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
      if (r.ok && text) reply = text.slice(0, 4000);
    } catch { /* keep grounded fallback */ }
  }
  res.json({ success: true, reply, packageIds: grounded.map(p => p.id), packages: grounded, parsed: ask });
});
