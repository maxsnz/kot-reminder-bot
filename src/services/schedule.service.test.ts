import { ScheduleService } from "./schedule.service";

function setup() {
  const service = new ScheduleService({} as any, {} as any);
  jest.spyOn(service, "findById").mockResolvedValue({ status: "active" } as any);
  const update = jest.spyOn(service, "updateSchedule").mockResolvedValue({} as any);
  return { service, update };
}

const patch = {
  summary: "напоминать принять таблетки каждый день в 14:00",
  timeSummary: "каждый день в 14:00",
  actionSummary: "принять таблетки",
  timesOfDay: ["14:00"],
};

describe("updateScheduleFromAIResponse – emoji", () => {
  it.each([null, ""])("keeps the current emoji when the patch sends %p", async (emoji) => {
    const { service, update } = setup();

    await service.updateScheduleFromAIResponse("s-1", { ...patch, emoji } as any, "Europe/Moscow");

    expect(update.mock.calls[0][1]).not.toHaveProperty("emoji");
  });

  it("sets a new emoji when the patch sends one", async () => {
    const { service, update } = setup();

    await service.updateScheduleFromAIResponse("s-1", { ...patch, emoji: "💊" } as any, "Europe/Moscow");

    expect(update.mock.calls[0][1]).toHaveProperty("emoji", "💊");
  });
});
