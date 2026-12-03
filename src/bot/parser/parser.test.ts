import { tokenize } from "./tokenizer";
import { findClosest } from "./fuzzy";
import { tryParseMessage } from "./index";
import { hasRecurrenceMarker } from "./recurrence";

const TZ = "Europe/Moscow"; // UTC+3

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Fixed "now": 2026-03-24 10:00 MSK = 07:00 UTC */
const FIXED_NOW = new Date("2026-03-24T07:00:00.000Z");

function withFixedNow(fn: () => void) {
  jest.useFakeTimers();
  jest.setSystemTime(FIXED_NOW);
  try {
    fn();
  } finally {
    jest.useRealTimers();
  }
}

function oneTime(r: ReturnType<typeof tryParseMessage>) {
  if (!r.ok) throw new Error(`Expected ok:true, got: ${r.reason}`);
  const s = r.result.schedule;
  if (!s || s.kind !== "one_time") throw new Error("Expected one_time schedule");
  return s;
}

// ── fuzzy ─────────────────────────────────────────────────────────────────────

describe("fuzzy – findClosest", () => {
  const dict = ["завтра", "послезавтра", "понедельник", "минут", "часов"];

  test("exact match", () => {
    expect(findClosest("завтра", dict)).toBe("завтра");
  });

  test("distance 1 – missing letter", () => {
    expect(findClosest("зафтра", dict)).toBe("завтра");
  });

  test("distance 1 – extra letter", () => {
    expect(findClosest("завтрра", dict)).toBe("завтра");
  });

  test("distance 2 – long word", () => {
    expect(findClosest("послезавтрa", dict)).toBe("послезавтра");
  });

  test("no match beyond threshold", () => {
    expect(findClosest("среда", dict)).toBeNull();
  });
});

// ── recurrence ────────────────────────────────────────────────────────────────

describe("hasRecurrenceMarker", () => {
  test.each([
    "каждый день",
    "каждую неделю",
    "каждое утро",
    "каждые 2 часа",
    "каждый понедельник",
    "ежедневно",
    "еженедельно",
    "ежемесячно",
    "ежегодно",
    "по будням",
    "по выходным",
    "по понедельникам",
    "по средам",
    "по утрам",
    "по вечерам",
    "КАЖДЫЙ ДЕНЬ", // case-insensitive
    "напомни каждый день в 15:30 - принять таблетки", // mixed with other text
  ])("detects: %s", (text) => {
    expect(hasRecurrenceMarker(text)).toBe(true);
  });

  test.each([
    "",
    "завтра в 10:00 позвонить маме",
    "через 30 минут пицца",
    "в 14:00 забрать посылку",
    "по работе позвонить", // "по" not followed by a plural recurrence target
    "в понедельник в 9:00 зубной", // singular weekday, one-time
    "день рождения 23 июня", // "день" alone is not "каждый день"
  ])("does not detect: %s", (text) => {
    expect(hasRecurrenceMarker(text)).toBe(false);
  });
});

// ── tokenizer ─────────────────────────────────────────────────────────────────

describe("tokenizer", () => {
  describe("RELATIVE", () => {
    test("через 30 минут пицца", () => {
      const r = tokenize("через 30 минут пицца");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "RELATIVE", minutes: 30 });
      expect(r.tokens).toContainEqual({ type: "TEXT", value: "пицца" });
    });

    test("через 2 минуты - покукарекать (дефис-разделитель убирается)", () => {
      const r = tokenize("через 2 минуты - покукарекать");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "RELATIVE", minutes: 2 });
      expect(r.tokens).toContainEqual({ type: "TEXT", value: "покукарекать" });
    });

    test("через 2 минуты — покукарекать (тире-разделитель убирается)", () => {
      const r = tokenize("через 2 минуты — покукарекать");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "RELATIVE", minutes: 2 });
      expect(r.tokens).toContainEqual({ type: "TEXT", value: "покукарекать" });
    });

    test("через 2 часа позвонить маме", () => {
      const r = tokenize("через 2 часа позвонить маме");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "RELATIVE", minutes: 120 });
    });

    test("fuzzy: чрез 30 минут пицца", () => {
      // "чрез" won't fuzzy-match "через" (too different) — should fall through to no_match
      const r = tokenize("чрез 30 минут пицца");
      // tokenizer won't find RELATIVE, but finds TEXT
      // (это edge case — приемлемо идти в LLM)
      expect(r.ok).toBe(true);
    });

    test("через 30 минут — без TEXT → no_text", () => {
      const r = tokenize("через 30 минут");
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("no_text");
    });
  });

  describe("DATE", () => {
    test("завтра", () => {
      const r = tokenize("завтра в 10:00 позвонить");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "DATE", date: "tomorrow" });
    });

    test("послезавтра", () => {
      const r = tokenize("послезавтра в 15:00 встреча");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "DATE", date: "day_after_tomorrow" });
    });

    test("fuzzy: зафтра → завтра", () => {
      const r = tokenize("зафтра в 10:00 позвонить");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "DATE", date: "tomorrow" });
    });

    test("в пятницу", () => {
      const r = tokenize("в пятницу в 18:00 встреча");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "DATE", date: "friday" });
    });

    test("в среду (форма 'среду')", () => {
      const r = tokenize("в среду в 12:00 обед");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "DATE", date: "wednesday" });
    });
  });

  describe("TIME", () => {
    test("в 14:00 → TIME(14, 0)", () => {
      const r = tokenize("в 14:00 забрать посылку");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "TIME", hours: 14, minutes: 0 });
    });

    test("в 8 утра → TIME(8, 0)", () => {
      const r = tokenize("в 8 утра позвонить");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "TIME", hours: 8, minutes: 0 });
    });

    test("в 8 вечера → TIME(20, 0)", () => {
      const r = tokenize("в 8 вечера позвонить");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "TIME", hours: 20, minutes: 0 });
    });

    test("в 14 (>12) → TIME(14, 0) без неоднозначности", () => {
      const r = tokenize("в 14 забрать посылку");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.tokens).toContainEqual({ type: "TIME", hours: 14, minutes: 0 });
    });

    test("в 8 (без уточнения) → ambiguous_time", () => {
      const r = tokenize("в 8 позвонить");
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("ambiguous_time");
    });
  });

  describe("TEXT / stop-words", () => {
    test("стоп-слова удаляются", () => {
      const r = tokenize("напомни мне завтра в 10:00 позвонить маме");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const text = r.tokens.find((t) => t.type === "TEXT");
      expect(text?.type === "TEXT" && text.value).not.toContain("напомни");
      expect(text?.type === "TEXT" && text.value).not.toContain("мне");
    });
  });
});

// ── tryParseMessage ───────────────────────────────────────────────────────────

describe("tryParseMessage", () => {
  describe("relative-time", () => {
    test("через 30 минут пицца", () => {
      withFixedNow(() => {
        const r = tryParseMessage("через 30 минут пицца", TZ);
        const s = oneTime(r);
        expect(s.message).toBe("пицца");
        expect(s.runAtTimes[0]).toBe("10:30");
      });
    });

    test("через 2 часа позвонить маме", () => {
      withFixedNow(() => {
        const r = tryParseMessage("через 2 часа позвонить маме", TZ);
        expect(oneTime(r).runAtTimes[0]).toBe("12:00");
      });
    });

    test("через минутку - погладить пимпу (уменьшительная форма, нет числа)", () => {
      withFixedNow(() => {
        const r = tryParseMessage("через минутку - погладить пимпу", TZ);
        const s = oneTime(r);
        expect(s.runAtTimes[0]).toBe("10:01");
        expect(s.message).toBe("погладить пимпу");
      });
    });

    test("через пару минуток - погладить пимпу (пару = 2)", () => {
      withFixedNow(() => {
        const r = tryParseMessage("через пару минуток - погладить пимпу", TZ);
        const s = oneTime(r);
        expect(s.runAtTimes[0]).toBe("10:02");
        expect(s.message).toBe("погладить пимпу");
      });
    });

    test("через три минутки - погладить пимпу (уменьшительная форма с числом)", () => {
      withFixedNow(() => {
        const r = tryParseMessage("через три минутки - погладить пимпу", TZ);
        const s = oneTime(r);
        expect(s.runAtTimes[0]).toBe("10:03");
        expect(s.message).toBe("погладить пимпу");
      });
    });

    test("без текста → no_text", () => {
      const r = tryParseMessage("через 30 минут", TZ);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("no_text");
    });
  });

  describe("tomorrow-time", () => {
    test("завтра в 10:00 позвонить маме", () => {
      withFixedNow(() => {
        const r = tryParseMessage("завтра в 10:00 позвонить маме", TZ);
        const s = oneTime(r);
        expect(s.runAtDates[0]).toBe("2026-03-25");
        expect(s.runAtTimes[0]).toBe("10:00");
        expect(s.message).toContain("позвонить маме");
      });
    });

    test("послезавтра в 15:00 встреча", () => {
      withFixedNow(() => {
        const r = tryParseMessage("послезавтра в 15:00 встреча", TZ);
        const s = oneTime(r);
        expect(s.runAtDates[0]).toBe("2026-03-26");
        expect(s.runAtTimes[0]).toBe("15:00");
      });
    });

    test("fuzzy: зафтра в 10 позвонить", () => {
      withFixedNow(() => {
        const r = tryParseMessage("зафтра в 10:00 позвонить", TZ);
        expect(oneTime(r).runAtDates[0]).toBe("2026-03-25");
      });
    });
  });

  describe("today-time", () => {
    test("в 14:00 забрать посылку (время в будущем)", () => {
      withFixedNow(() => {
        // fixed now = 10:00, 14:00 is in the future
        const r = tryParseMessage("в 14:00 забрать посылку", TZ);
        const s = oneTime(r);
        expect(s.runAtDates[0]).toBe("2026-03-24");
        expect(s.runAtTimes[0]).toBe("14:00");
      });
    });

    test("в 9:00 забрать посылку (время в прошлом) → time_in_past", () => {
      withFixedNow(() => {
        // fixed now = 10:00, 9:00 is in the past
        const r = tryParseMessage("в 9:00 забрать посылку", TZ);
        expect(r.ok).toBe(false);
        if (r.ok) return;
        expect(r.reason).toBe("time_in_past");
      });
    });

    test("в 8 (без уточнения) → ambiguous_time", () => {
      const r = tryParseMessage("в 8 позвонить", TZ);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("ambiguous_time");
    });
  });

  describe("day-of-week", () => {
    test("в пятницу в 18:00 встреча (сегодня вторник 2026-03-24)", () => {
      withFixedNow(() => {
        const r = tryParseMessage("в пятницу в 18:00 встреча", TZ);
        const s = oneTime(r);
        // Next friday from 2026-03-24 (Tuesday) = 2026-03-27
        expect(s.runAtDates[0]).toBe("2026-03-27");
        expect(s.runAtTimes[0]).toBe("18:00");
      });
    });

    test("в понедельник в 9 утра зубной", () => {
      withFixedNow(() => {
        const r = tryParseMessage("в понедельник в 9 утра зубной", TZ);
        const s = oneTime(r);
        // Next monday from 2026-03-24 (Tuesday) = 2026-03-30
        expect(s.runAtDates[0]).toBe("2026-03-30");
        expect(s.runAtTimes[0]).toBe("09:00");
      });
    });
  });

  describe("calendar-date", () => {
    test("23 июня в 10 утра - петь песню", () => {
      withFixedNow(() => {
        const r = tryParseMessage("23 июня в 10 утра - петь песню", TZ);
        const s = oneTime(r);
        expect(s.runAtDates[0]).toBe("2026-06-23");
        expect(s.runAtTimes[0]).toBe("10:00");
        expect(s.message).toBe("петь песню");
      });
    });

    test("5 марта в 14:00 встреча (дата в прошлом → следующий год)", () => {
      withFixedNow(() => {
        // fixed now = 2026-03-24, March 5 already passed
        const r = tryParseMessage("5 марта в 14:00 встреча", TZ);
        const s = oneTime(r);
        expect(s.runAtDates[0]).toBe("2027-03-05");
        expect(s.runAtTimes[0]).toBe("14:00");
        expect(s.message).toBe("встреча");
      });
    });

    test("1 января в 00:00 новый год", () => {
      withFixedNow(() => {
        // fixed now = 2026-03-24, January already passed
        const r = tryParseMessage("1 января в 00:00 новый год", TZ);
        const s = oneTime(r);
        expect(s.runAtDates[0]).toBe("2027-01-01");
      });
    });

    test("сокращение: 1 окт в 12:00 позвонить", () => {
      withFixedNow(() => {
        const r = tryParseMessage("1 окт в 12:00 позвонить", TZ);
        const s = oneTime(r);
        expect(s.runAtDates[0]).toBe("2026-10-01");
        expect(s.runAtTimes[0]).toBe("12:00");
      });
    });

    test("сокращение: 15 дек в 18:00 корпоратив", () => {
      withFixedNow(() => {
        const r = tryParseMessage("15 дек в 18:00 корпоратив", TZ);
        const s = oneTime(r);
        expect(s.runAtDates[0]).toBe("2026-12-15");
      });
    });

    test("стиль '5го': 5го марта в 10:00 встреча", () => {
      withFixedNow(() => {
        // fixed now = 2026-03-24, March 5 already passed → next year
        const r = tryParseMessage("5го марта в 10:00 встреча", TZ);
        const s = oneTime(r);
        expect(s.runAtDates[0]).toBe("2027-03-05");
        expect(s.runAtTimes[0]).toBe("10:00");
      });
    });

    test("стиль '23го': 23го июня в 10 утра петь песню", () => {
      withFixedNow(() => {
        const r = tryParseMessage("23го июня в 10 утра петь песню", TZ);
        const s = oneTime(r);
        expect(s.runAtDates[0]).toBe("2026-06-23");
      });
    });
  });

  describe("recurrence → no_match (LLM)", () => {
    test("каждый день в 15:30 - принять таблетки", () => {
      const r = tryParseMessage("каждый день в 15:30 - принять таблетки", TZ);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("no_match");
    });

    test("каждую пятницу в 18:00 встреча", () => {
      const r = tryParseMessage("каждую пятницу в 18:00 встреча", TZ);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("no_match");
    });

    test("каждые 2 часа выпить воды", () => {
      const r = tryParseMessage("каждые 2 часа выпить воды", TZ);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("no_match");
    });

    test("ежедневно в 9:00 зарядка", () => {
      const r = tryParseMessage("ежедневно в 9:00 зарядка", TZ);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("no_match");
    });

    test("по понедельникам в 10:00 планёрка", () => {
      const r = tryParseMessage("по понедельникам в 10:00 планёрка", TZ);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("no_match");
    });

    test("по будням в 8:00 подъём", () => {
      const r = tryParseMessage("по будням в 8:00 подъём", TZ);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("no_match");
    });
  });

  describe("edge cases", () => {
    test("пустая строка → no_text", () => {
      const r = tryParseMessage("", TZ);
      expect(r.ok).toBe(false);
    });

    test("только TEXT без времени → no_match", () => {
      const r = tryParseMessage("купить молоко", TZ);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("no_match");
    });

    test("только TIME без TEXT → no_text", () => {
      const r = tryParseMessage("в 14:00", TZ);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("no_text");
    });

    test("стоп-слова не считаются TEXT", () => {
      const r = tryParseMessage("напомни в 14:00", TZ);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe("no_text");
    });
  });
});

// ── letter case ───────────────────────────────────────────────────────────────

describe("reminder text keeps the user's letter case", () => {
  test("в 14:00 - Сделать зарядку", () => {
    withFixedNow(() => {
      const s = oneTime(tryParseMessage("в 14:00 - Сделать зарядку", TZ));
      expect(s.runAtTimes[0]).toBe("14:00");
      expect(s.message).toBe("Сделать зарядку");
      expect(s.actionSummary).toBe("сделать зарядку");
      expect(s.summary).toBe("напомнить сделать зарядку сегодня в 14:00");
    });
  });

  test("Напомни завтра в 10:00 Позвонить в МТС", () => {
    withFixedNow(() => {
      const s = oneTime(tryParseMessage("Напомни завтра в 10:00 Позвонить в МТС", TZ));
      expect(s.message).toBe("Позвонить в МТС");
      expect(s.actionSummary).toBe("позвонить в МТС");
    });
  });

  test("Через 30 минут Пицца", () => {
    withFixedNow(() => {
      const s = oneTime(tryParseMessage("Через 30 минут Пицца", TZ));
      expect(s.runAtTimes[0]).toBe("10:30");
      expect(s.message).toBe("Пицца");
    });
  });

  test("abbreviation at the start stays uppercase in actionSummary", () => {
    withFixedNow(() => {
      const s = oneTime(tryParseMessage("в 14:00 МТС оплатить", TZ));
      expect(s.message).toBe("МТС оплатить");
      expect(s.actionSummary).toBe("МТС оплатить");
    });
  });

  test("text word that also appears earlier takes the later occurrence", () => {
    withFixedNow(() => {
      const s = oneTime(tryParseMessage("в 14:00 В Офис", TZ));
      expect(s.message).toBe("В Офис");
    });
  });
});
