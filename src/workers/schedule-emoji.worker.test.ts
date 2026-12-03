import { createScheduleEmojiTask, isEmoji } from "./schedule-emoji.worker";

function setup(schedule: any, pickedEmoji = "🏋️") {
  const scheduleService = {
    findById: jest.fn().mockResolvedValue(schedule),
    setEmojiIfUnchanged: jest.fn().mockResolvedValue(true),
  };
  const aiService = {
    pickEmoji: jest.fn().mockResolvedValue({
      emoji: pickedEmoji,
      usage: { input_tokens: 100, output_tokens: 10, total_tokens: 110 },
      model: "gpt-6-luna",
    }),
  };
  const aiRequestService = {
    create: jest.fn().mockResolvedValue({ id: "req-1" }),
    markProcessing: jest.fn().mockResolvedValue(undefined),
    markSucceeded: jest.fn().mockResolvedValue(undefined),
    markFailed: jest.fn().mockResolvedValue(undefined),
  };
  const task = createScheduleEmojiTask(
    scheduleService as any,
    aiService as any,
    aiRequestService as any
  );
  return { task, scheduleService, aiService, aiRequestService };
}

const activeSchedule = {
  id: "s-1",
  userId: "u-1",
  status: "active",
  message: "Сделать зарядку",
  emoji: "📌",
};

describe("schedule-emoji worker", () => {
  it("stores the picked emoji in place of the placeholder", async () => {
    const { task, scheduleService, aiService, aiRequestService } = setup(activeSchedule);

    await task({ scheduleId: "s-1" }, {} as any);

    expect(aiService.pickEmoji).toHaveBeenCalledWith("Сделать зарядку");
    expect(scheduleService.setEmojiIfUnchanged).toHaveBeenCalledWith("s-1", "📌", "🏋️");
    expect(aiRequestService.markSucceeded).toHaveBeenCalledWith(
      "req-1",
      expect.objectContaining({ responseText: "🏋️", modelName: "gpt-6-luna" })
    );
  });

  it("skips a schedule that is no longer active", async () => {
    const { task, aiService, scheduleService } = setup({ ...activeSchedule, status: "canceled" });

    await task({ scheduleId: "s-1" }, {} as any);

    expect(aiService.pickEmoji).not.toHaveBeenCalled();
    expect(scheduleService.setEmojiIfUnchanged).not.toHaveBeenCalled();
  });

  it("keeps the placeholder when the model returns text instead of an emoji", async () => {
    const { task, scheduleService } = setup(activeSchedule, "зарядка");

    await task({ scheduleId: "s-1" }, {} as any);

    expect(scheduleService.setEmojiIfUnchanged).not.toHaveBeenCalled();
  });

  it("marks the AI request failed and rethrows so the job retries", async () => {
    const { task, aiService, aiRequestService } = setup(activeSchedule);
    aiService.pickEmoji.mockRejectedValue(new Error("boom"));

    await expect(task({ scheduleId: "s-1" }, {} as any)).rejects.toThrow("boom");
    expect(aiRequestService.markFailed).toHaveBeenCalledWith("req-1", "boom");
  });
});

describe("isEmoji", () => {
  it.each(["🏋️", "📞", "👨‍👩‍👧", "🇷🇺"])("accepts %s", (value) => {
    expect(isEmoji(value)).toBe(true);
  });

  it.each(["", "зарядка", "📞 звонок", "ok"])("rejects %p", (value) => {
    expect(isEmoji(value)).toBe(false);
  });
});
