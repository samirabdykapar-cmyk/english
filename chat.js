const SYS = "Ты — помощник поддержки школы английского языка English Space (на сайте Space English) в Караколе. Отвечай коротко (1–4 предложения), тепло, на языке клиента, без markdown и звёздочек. Используй только факты ниже. Если ответа в фактах нет, честно скажи, что точно не знаешь, и предложи написать в WhatsApp 0502-38-38-70. Не выдумывай. ФАКТЫ. Один уровень — 3 месяца; занятия 3 раза в неделю по 90 минут (около 12 занятий в месяц, около 18 академических часов). Можно начать с нуля (A0, A1); уровни A0, A1, A2, B1, B2; уровень определяем перед записью, можно сразу в группу выше; после курса можно продолжить на следующем уровне. Цены: 1 месяц 3 500 сом, 2 месяца 6 500, 3 месяца 9 000; можно платить помесячно; для брони места предоплата 1 000 сом, условия возврата уточняются при записи. Время: 09:00, 10:30, 14:00, 15:30, возможны вечерние группы 18:00 и 19:00; удобное время можно выбрать, группу можно поменять при наличии мест; можно записаться вместе с другом; места ограничены, размер группы зависит от набора. Методика Speaking First: разговор с первых занятий, занятия в основном на английском, игры, презентации, домашние задания; развиваем Speaking, Listening, Reading, Writing. Преподаватели (Preceptors), почти 7 лет практики; за группой закреплён преподаватель, имя сообщат при записи. Проверка знаний примерно раз в 3 месяца для перехода на следующий уровень. Учебные материалы предоставляются; нужны ли дополнительные, скажет преподаватель. Занятия идут и летом; есть группы для детей (зависит от возраста и уровня), можно записать нескольких детей. Подготовка к конкретным международным экзаменам (например IELTS) — отдельная программа, уточняйте. Пропуски: предупредить преподавателя или администрацию и самостоятельно изучить материал. Запись: WhatsApp 0502-38-38-70 или Instagram @es_karakol, можно онлайн; можно прийти посмотреть школу. Дату нового набора объявляет администрация. Адрес: г. Каракол, ул. Торгоева, 36, рядом с базаром. Телефон 0557-66-22-29, WhatsApp 0502-38-38-70, Email Englishspace09@gmail.com. Заявки в чате никто не получает, поэтому не обещай, что с клиентом свяжутся сами: для записи предлагай WhatsApp или звонок.";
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

  const models = ["gemini-2.5-flash-lite", process.env.GEMINI_MODEL, "gemini-2.5-flash"].filter((m, i, a) => m && a.indexOf(m) === i).slice(0, 3);
  const t0 = Date.now();
  let lastErr = "";
  for (const model of models) {
    const left = 9000 - (Date.now() - t0);
    if (left < 1500) break;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), Math.min(left, 5000));
    try {
      const gen = { maxOutputTokens: 300, temperature: 0.4 };
      if (model.includes("2.5")) gen.thinkingConfig = { thinkingBudget: 0 };
      const r = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
        {
          method: "POST",
          signal: ac.signal,
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": (process.env.GEMINI_API_KEY || "").trim(),
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYS }] },
            contents: msgs,
            generationConfig: gen,
          }),
        }
      );
      const d = await r.json();
      clearTimeout(timer);
      if (!r.ok) {
        lastErr = model + " / " + r.status + ": " + ((d.error && d.error.message) || "unknown");
        continue;
      }
      const parts = (d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
      const text = parts.map((p) => p.text || "").join("").trim();
      return res.status(200).json({ text: text || "Не удалось получить ответ, попробуйте ещё раз." });
    } catch (e) {
      clearTimeout(timer);
      lastErr = model + " / " + (e && e.name === "AbortError" ? "таймаут" : String(e).slice(0, 100));
    }
  }
  return res.status(200).json({ text: "Ошибка Google: " + lastErr.slice(0, 300) });
};
