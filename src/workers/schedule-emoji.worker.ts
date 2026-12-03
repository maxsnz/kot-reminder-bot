import { Task } from "graphile-worker";
import { AIService } from "@/services/ai.service";
import { AiRequestService } from "@/services/aiRequest.service";
import { ScheduleService } from "@/services/schedule.service";
import { StatusKind } from "@/prisma/generated/client";
import { calculateCost } from "@/utils/costCalculator";
import { AI_MODEL } from "@/config/constants";
import { logger } from "@/utils/logger";

export interface ScheduleEmojiJobData {
  scheduleId: string;
}

// One emoji: at least one pictograph or flag, no letters or digits, short.
export function isEmoji(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 16 &&
    /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value) &&
    !/[\p{L}\p{N}]/u.test(value)
  );
}

/**
 * Picks an emoji for a reminder that has only a placeholder (parser-created)
 * or none at all, and stores it silently, without messaging the user.
 */
export function createScheduleEmojiTask(
  scheduleService: ScheduleService,
  aiService: AIService,
  aiRequestService: AiRequestService
): Task {
  return async (payload: unknown) => {
    const { scheduleId } = payload as ScheduleEmojiJobData;

    const schedule = await scheduleService.findById(scheduleId);
    if (!schedule || schedule.status !== StatusKind.active) {
      logger.info({ scheduleId }, "Schedule gone or inactive, skipping emoji");
      return;
    }

    const aiRequest = await aiRequestService.create({
      userId: schedule.userId,
      prompt: { kind: "schedule-emoji", scheduleId, prompt: schedule.message },
    });
    await aiRequestService.markProcessing(aiRequest.id);
    const startTime = performance.now();

    try {
      const { emoji, usage, model } = await aiService.pickEmoji(schedule.message);
      const modelName = model || AI_MODEL;

      await aiRequestService.markSucceeded(aiRequest.id, {
        responseText: emoji,
        responseJson: { emoji },
        modelName,
        inputTokens: usage?.input_tokens ?? null,
        outputTokens: usage?.output_tokens ?? null,
        totalTokens: usage?.total_tokens ?? null,
        cost: calculateCost(modelName, {
          inputTokens: usage?.input_tokens ?? 0,
          outputTokens: usage?.output_tokens ?? 0,
          totalTokens: usage?.total_tokens ?? 0,
        }),
        elapsedTime: Math.round(performance.now() - startTime),
      });

      if (!isEmoji(emoji)) {
        logger.warn({ scheduleId, emoji }, "AI returned a non-emoji, keeping placeholder");
        return;
      }

      const updated = await scheduleService.setEmojiIfUnchanged(
        scheduleId,
        schedule.emoji,
        emoji
      );
      logger.info({ scheduleId, emoji, updated }, "Schedule emoji picked");
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      await aiRequestService.markFailed(aiRequest.id, err.message);
      logger.error({ err, scheduleId }, "Failed to pick schedule emoji");
      throw err;
    }
  };
}
