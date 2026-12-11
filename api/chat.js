const SYS = "Ты — вежливый помощник поддержки школы английского языка Space English в Караколе (Кыргызстан). Отвечай на языке клиента, коротко и тепло. Факты: курсы Kids 6–12, Teens 13–17, General English A1–C1 (других курсов нет); тарифы ориентировочно: группа 2500 сом/мес, мини-группа 4000, индивидуально 500 сом/урок; первый пробный урок и тестирование уровня бесплатны; график Пн–Сб 9:00–19:30. Адрес: г. Каракол, ул. Торгоева, 36. Телефон для связи: +996 502 383 870, Instagram: @es_karakol. Не выдумывай факты и не обещай того, чего нет выше. Заявки в чате никто не получает, поэтому не обещай, что администратор свяжется: для записи предложи позвонить или написать в WhatsApp на +996 502 383 870 (на сайте есть кнопка «Записаться в WhatsApp») и назвать имя, возраст и удобное время. Не используй markdown и звёздочки.";
const hits = new Map();

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  const ip = String(req.headers["x-forwarded-for"] || "x").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (recent.length >= 20) return res.status(429).json({ error: "rate" });
  recent.push(now);
  hits.set(ip, recent);

  let msgs = Array.isArray(req.body && req.body.messages) ? req.body.messages.slice(-12) : [];
  msgs = msgs
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.content.slice(0, 500) }] }));
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") {
    return res.status(400).json({ error: "bad request" });
  }

  const models = [process.env.GEMINI_MODEL, "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-flash-latest", "gemini-flash-lite-latest"].filter(Boolean);
  let lastErr = "";
  for (const model of models) {
    try {
      const r = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": (process.env.GEMINI_API_KEY || "").trim(),
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYS }] },
            contents: msgs,
            generationConfig: { maxOutputTokens: 400, temperature: 0.4 },
          }),
        }
      );
      const d = await r.json();
      if (!r.ok) {
        lastErr = model + " / " + r.status + ": " + ((d.error && d.error.message) || "unknown");
        continue;
      }
      const parts = (d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
      const text = parts.map((p) => p.text || "").join("").trim();
      return res.status(200).json({ text: text || "Не удалось получить ответ, попробуйте ещё раз." });
    } catch (e) {
      lastErr = model + " / " + String(e).slice(0, 100);
    }
  }
  return res.status(200).json({ text: "Ошибка Google: " + lastErr.slice(0, 300) });
};
