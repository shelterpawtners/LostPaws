import { describe, expect, it, vi } from "vitest";
import { ASSISTANT, autoAnswer } from "../../supabase/functions/helpdesk/auto";

const conversation = { id: "c1", channel: "widget", subject: null };
const asks = (body: string) => ({
  kind: "conversation.created",
  conversation,
  message: { authorType: "contact", internal: false, body },
});
const saved = [
  { id: "r1", title: "Auto: Finding the card", body: "Open My pets." },
  { id: "r2", title: "Team only", body: "Internal wording." },
];
const good = { answered: true, sources: ["r1"], answer: "Open My pets." };

type Result = { answered: boolean; sources: string[]; answer: string };
let send = vi.fn(async (_input: { prompt: string }) => good as Result);
const model = (result: Result) =>
  (send = vi.fn(async (_input: { prompt: string }) => result));

function setup(
  thread: object[] = [
    { authorType: "contact", internal: false, body: "Where is my card?" },
  ],
  replies = saved,
) {
  const desk = {
    store: {
      getContact: vi.fn(async () => ({ email: "" })),
      touchAgent: vi.fn(async () => ({ id: "bot" })),
      listMessages: vi.fn(async () => thread.map((message) => ({ message }))),
      listCannedReplies: vi.fn(async () => replies),
    },
    addNote: vi.fn(async (_id: string, _body: string) => undefined),
    addAgentMessage: vi.fn(async (..._args: unknown[]) => undefined),
  };
  const answer = autoAnswer(() => desk, { generate: send });
  return { desk, answer };
}
describe("automated support answers", () => {
  it("answers from marked replies only and says it is automated", async () => {
    const send = model(good);
    const { desk, answer } = setup();
    await answer(asks("Where is my card?"));
    expect(desk.store.touchAgent).toHaveBeenCalledWith({
      externalUserId: ASSISTANT,
      name: "Automated assistant",
    });
    expect(send.mock.calls[0][0].prompt).not.toContain("Internal wording");
    const [agent, , text, internal] = desk.addAgentMessage.mock.calls[0];
    expect([agent, internal]).toEqual(["bot", false]);
    expect(text).toContain("This is an automated answer");
  });

  it.each([
    "I want a refund",
    "Can I talk to a person?",
    "My dog is sick",
    "Please delete my data",
  ])("leaves this to a person: %s", async (body) => {
    const send = model(good);
    const { desk, answer } = setup();
    await answer(asks(body));
    expect(send).not.toHaveBeenCalled();
    expect(desk.addAgentMessage).not.toHaveBeenCalled();
    expect(desk.addNote.mock.calls[0][1]).toContain("A person needs to reply");
  });

  it.each([
    { ...good, answered: false },
    { ...good, sources: [] },
    { ...good, sources: ["r2"] },
  ])("hands off an answer it cannot trace: %o", async (result) => {
    model(result);
    const { desk, answer } = setup();
    await answer(asks("Where is my card?"));
    expect(desk.addAgentMessage).not.toHaveBeenCalled();
    expect(desk.addNote).toHaveBeenCalled();
  });

  it("stays out once a person has replied, and of email", async () => {
    const send = model(good);
    const { desk, answer } = setup([
      { authorType: "agent", agentId: "a1", internal: false, body: "Hello" },
    ]);
    await answer(asks("Thanks"));
    await answer({
      ...asks("Where is my card?"),
      conversation: { ...conversation, channel: "email" },
    });
    expect(send).not.toHaveBeenCalled();
    expect(desk.addAgentMessage).not.toHaveBeenCalled();
    expect(desk.addNote).not.toHaveBeenCalled();
  });

  it("reads only the listed members' messages when limited", async () => {
    model(good);
    const { desk } = setup();
    const answer = autoAnswer(() => desk, { generate: send }, [
      "tester@example.test",
    ]);
    const from = (email: string) => {
      desk.store.getContact.mockResolvedValue({ email });
      return answer(asks("Where is my card?"));
    };
    await from("member@example.test");
    expect(send).not.toHaveBeenCalled();
    expect(desk.addNote).not.toHaveBeenCalled();
    await from("Tester@Example.Test");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("stops after three automated answers", async () => {
    const send = model(good);
    const bot = {
      authorType: "agent",
      agentId: "bot",
      internal: false,
      body: "a",
    };
    const { desk, answer } = setup([bot, bot, bot]);
    await answer(asks("And another thing"));
    expect(send).not.toHaveBeenCalled();
    expect(desk.addNote).toHaveBeenCalled();
  });
});
