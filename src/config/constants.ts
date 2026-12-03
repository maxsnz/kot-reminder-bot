export const LIST_COMMANDS = [
  "/list",
  "список",
  "список задач",
  "список напоминаний",
  "list",
  "tasks",
  "reminders",
  "таски",
  "напоминания",
  "задачи",
];

export const JOB_RUNNER_INTERVAL_MS = 5000;

// OpenAI model that parses reminder requests (Responses API, structured output).
export const AI_MODEL = "gpt-6-luna";
// "high" favours accuracy on tricky dates and recurrences; the cost per request stays a fraction of a cent.
export const AI_REASONING_EFFORT = "high";
// OpenAI speech-to-text model for voice messages.
export const AI_TRANSCRIPTION_MODEL = "gpt-transcribe";
// Picking one emoji for a reminder is trivial; keep it quick.
export const AI_EMOJI_REASONING_EFFORT = "low";
