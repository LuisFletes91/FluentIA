/**
 * MOCK VOICE SCRIPTS. Invented, non-personal turns replayed by the mock voice
 * client in the browser (no microphone, no AI). One planted learner error per
 * script so the mock analysis has something real to find. Never present these
 * as a real conversation.
 */
export type MockScriptTurn = { role: "user" | "assistant"; text: string };

const GENERIC: MockScriptTurn[] = [
  { role: "assistant", text: "Hi! Let's chat. What did you do last weekend?" },
  { role: "user", text: "I go to the beach with my family and we eat fish in a small restaurant." },
  { role: "assistant", text: "That sounds lovely. How was the food?" },
  { role: "user", text: "It was delicious, honestly the best I had in months." },
];

export const MOCK_SCRIPTS: Record<string, MockScriptTurn[]> = {
  weekend: GENERIC,
  restaurants: [
    { role: "assistant", text: "Welcome! Tell me about a restaurant you like." },
    { role: "user", text: "Yesterday I eat at a small place near my house because the pasta is very good." },
    { role: "assistant", text: "Nice. What do you usually order there?" },
    { role: "user", text: "Usually I order the mushroom pasta, and sometimes I share a dessert." },
  ],
  travel: [
    { role: "assistant", text: "Let's talk about travel. Where did you go on your last trip?" },
    { role: "user", text: "I go to a mountain town with two friends and we walk every morning." },
    { role: "assistant", text: "What was the highlight of the trip?" },
    { role: "user", text: "The highlight was a sunrise hike, it was totally worth the early start." },
  ],
  hobbies: [
    { role: "assistant", text: "What do you enjoy doing in your free time?" },
    { role: "user", text: "I play guitar since three years and I like to practice in the evening." },
    { role: "assistant", text: "That's great. What kind of music do you play?" },
    { role: "user", text: "Mostly folk songs, but I'm trying to learn some jazz chords." },
  ],
  "supplier-meeting": [
    { role: "assistant", text: "Thanks for joining. Shall we start with the delivery dates?" },
    { role: "user", text: "Yes, we need the order at the fifteenth, it is very important for us." },
    { role: "assistant", text: "Understood. Can you confirm the quantities?" },
    { role: "user", text: "We would like two hundred units, and we can discuss a discount for a bigger order." },
  ],
  "sales-forecast": [
    { role: "assistant", text: "Please walk me through your sales forecast for next quarter." },
    { role: "user", text: "We expect a growth of eight percent, mainly because the new product launch." },
    { role: "assistant", text: "What are the main risks to that number?" },
    { role: "user", text: "The biggest risk is that two key clients might delay their orders." },
  ],
  "farm-management": [
    { role: "assistant", text: "How is the planning for the next season going?" },
    { role: "user", text: "We plan to plant earlier this year because the weather is more stable." },
    { role: "assistant", text: "How will you organize the team?" },
    { role: "user", text: "I will assign two people to irrigation and the rest to the harvest preparation." },
  ],
};

export function mockScriptFor(slug: string): MockScriptTurn[] {
  return MOCK_SCRIPTS[slug] ?? GENERIC;
}
