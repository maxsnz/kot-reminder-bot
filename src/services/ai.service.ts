import OpenAI, { toFile } from "openai";
import fetch from "node-fetch";
import { HttpsProxyAgent } from "https-proxy-agent";
import {
  SCHEDULE_PROMPT,
  responseSchema,
  Response,
  EMOJI_PROMPT,
  emojiResponseSchema,
  EmojiResponse,
} from "@/bot/prompt";
import { Schedule } from "@/prisma/generated/client";
import { SettingService } from "./setting.service";
import { version } from "../../package.json";
import {
  AI_MODEL,
  AI_REASONING_EFFORT,
  AI_TRANSCRIPTION_MODEL,
  AI_EMOJI_REASONING_EFFORT,
} from "@/config/constants";

export interface AIServiceDependencies {
  openaiApiKey: string;
  settingService: SettingService;
}

export interface ProcessMessageParams {
  userTime: string;
  messageText: string;
  context: string;
  schedule: Schedule | null;
}

export class AIService {
  private client: OpenAI;
  private settingService: SettingService;
  private proxyUrl: string | null = null;
  private openaiApiKey: string;

  constructor({ openaiApiKey, settingService }: AIServiceDependencies) {
    this.openaiApiKey = openaiApiKey;
    this.settingService = settingService;
    this.client = new OpenAI({
      apiKey: openaiApiKey,
      // @ts-expect-error
      fetch: this.createFetch(),
    });
    this.initializeProxy();
  }

  private createFetch() {
    return async (url: string, init?: any) => {
      const proxyUrl =
        this.proxyUrl || (await this.settingService.getValue("PROXY_URL"));
      if (proxyUrl) {
        const agent = new HttpsProxyAgent(proxyUrl);
        return fetch(url, { ...init, agent });
      }
      return fetch(url, init);
    };
  }

  private async initializeProxy() {
    const proxyUrl = await this.settingService.getValue("PROXY_URL");
    if (proxyUrl) {
      this.proxyUrl = proxyUrl;
      this.client = new OpenAI({
        apiKey: this.openaiApiKey,
        // @ts-expect-error
        fetch: this.createFetch(),
      });
    }
  }

  async updateProxyUrl(url: string) {
    this.proxyUrl = url;
    this.client = new OpenAI({
      apiKey: this.openaiApiKey,
      // @ts-expect-error
      fetch: this.createFetch(),
    });
  }

  async transcribeAudio(buffer: Buffer, filename: string): Promise<string> {
    const file = await toFile(buffer, filename, { type: "audio/ogg" });
    // gpt-transcribe takes `languages` (a list) instead of `language`; the SDK types don't declare it yet.
    const params: OpenAI.Audio.TranscriptionCreateParamsNonStreaming & {
      languages: string[];
    } = {
      file,
      model: AI_TRANSCRIPTION_MODEL,
      languages: ["ru"],
    };
    const response = await this.client.audio.transcriptions.create(params);
    return response.text;
  }

  async processMessage(prompt: string) {
    const response = await this.client.responses.create({
      model: AI_MODEL,
      reasoning: { effort: AI_REASONING_EFFORT },
      prompt_cache_key: `schedule_prompt_${version}`,
      instructions: SCHEDULE_PROMPT,
      input: [
        {
          role: "user",
          content: prompt,
        },
      ],
      // prompt_cache_retention: "24h",
      text: {
        format: {
          name: responseSchema.json_schema.name,
          schema: responseSchema.json_schema.schema!!,
          type: responseSchema.type,
        },
      },
    });

    const parsedResponse = JSON.parse(response.output_text);
    // Validate response
    const validationResult = Response.safeParse(parsedResponse);
    if (!validationResult.success) {
      throw new Error(
        `Response validation failed: ${JSON.stringify(
          validationResult.error.issues
        )}`
      );
    }

    return {
      result: validationResult.data.result,
      usage: response.usage,
      model: response.model,
      fullResponse: response, // Full OpenAI API response for logging
    };
  }

  async pickEmoji(reminderText: string) {
    const response = await this.client.responses.create({
      model: AI_MODEL,
      reasoning: { effort: AI_EMOJI_REASONING_EFFORT },
      instructions: EMOJI_PROMPT,
      input: [{ role: "user", content: reminderText }],
      text: {
        format: {
          name: emojiResponseSchema.json_schema.name,
          schema: emojiResponseSchema.json_schema.schema!,
          type: emojiResponseSchema.type,
        },
      },
    });

    const parsed = EmojiResponse.parse(JSON.parse(response.output_text));

    return {
      emoji: parsed.emoji.trim(),
      usage: response.usage,
      model: response.model,
    };
  }
}
