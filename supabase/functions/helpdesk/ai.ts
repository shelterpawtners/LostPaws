// One switch for the AI provider. The package only drafts or suggests with it;
// answering a member is our own code, in auto.ts, and is off by default.
import { z } from "zod";

export type AiSettings =
  | { provider: "stand-in" }
  | { provider: "anthropic"; apiKey: string; model: string }
  | {
      provider: "openai-compatible";
      apiKey: string;
      model: string;
      baseUrl: string;
    };

type Input<T> = { system: string; prompt: string; schema: z.ZodType<T> };

// Fills every field of the requested shape with a marker, so the flow can be
// exercised with no key and no spend.
function sample(schema: any): unknown {
  if (schema.enum) return schema.enum[0];
  if (schema.anyOf) return sample(schema.anyOf[0]);
  switch (schema.type) {
    case "object":
      return Object.fromEntries(
        Object.entries(schema.properties ?? {}).map(([k, v]) => [k, sample(v)]),
      );
    case "array":
      return [];
    case "number":
    case "integer":
      return schema.minimum ?? 0;
    case "boolean":
      return false;
    case "null":
      return null;
    default:
      return "Stand-in AI draft.";
  }
}

export function aiAdapter(settings: AiSettings, send = fetch) {
  return {
    async generate<T>({ system, prompt, schema }: Input<T>): Promise<T> {
      const shape = z.toJSONSchema(schema);
      if (settings.provider === "stand-in") return schema.parse(sample(shape));
      const instructions = `${system}\n\nAnswer with JSON only, matching this schema:\n${JSON.stringify(shape)}`;
      const anthropic = settings.provider === "anthropic";
      const response = await send(
        anthropic
          ? "https://api.anthropic.com/v1/messages"
          : `${settings.baseUrl}/chat/completions`,
        {
          method: "POST",
          headers: anthropic
            ? {
                "x-api-key": settings.apiKey,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
              }
            : {
                authorization: `Bearer ${settings.apiKey}`,
                "content-type": "application/json",
              },
          body: JSON.stringify(
            anthropic
              ? {
                  model: settings.model,
                  max_tokens: 2000,
                  system: instructions,
                  messages: [{ role: "user", content: prompt }],
                }
              : {
                  model: settings.model,
                  messages: [
                    { role: "system", content: instructions },
                    { role: "user", content: prompt },
                  ],
                },
          ),
        },
      );
      if (!response.ok)
        throw new Error(`AI request failed: ${response.status}`);
      const data: any = await response.json();
      const text: string = anthropic
        ? data.content.find((part: any) => part.type === "text").text
        : data.choices[0].message.content;
      return schema.parse(
        JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)),
      );
    },
  };
}
