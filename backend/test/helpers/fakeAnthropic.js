// A fake Anthropic client covering the parts used by issue analysis: messages.create and the Batches API.

export const analysisJson = (overrides = {}) =>
  JSON.stringify({
    difficulty: 2,
    type: 'docs',
    skills: ['technical writing', 'Markdown'],
    effort: 'hours',
    summary: 'Clarify how the cache option works in the README.',
    beginnerFriendly: true,
    actionable: true,
    templated: false,
    confidence: 'high',
    ...overrides,
  });

/** A Messages API response: a thinking block (as Haiku 5.5 returns by default) followed by the JSON answer. */
export const messageWith = (text, { stopReason = 'end_turn', usage = { input_tokens: 1500, output_tokens: 600 } } = {}) => ({
  id: 'msg_test',
  type: 'message',
  role: 'assistant',
  content: [
    { type: 'thinking', thinking: '', signature: 'sig' },
    { type: 'text', text },
  ],
  stop_reason: stopReason,
  usage,
});

/**
 * @param {(issueMessage: string, params: object) => object} respond  returns a message for a request
 */
export const createFakeAnthropic = ({ respond = () => messageWith(analysisJson()) } = {}) => {
  const batches = new Map();
  let nextId = 1;

  const client = {
    calls: { create: [], batchCreate: [] },
    messages: {
      create: async (params) => {
        client.calls.create.push(params);
        return respond(params.messages[0].content, params);
      },
      batches: {
        create: async ({ requests }) => {
          client.calls.batchCreate.push(requests);
          const id = `msgbatch_${nextId++}`;
          batches.set(id, { requests, status: 'in_progress' });
          return { id, processing_status: 'in_progress', request_counts: { processing: requests.length } };
        },
        retrieve: async (id) => ({ id, processing_status: batches.get(id).status, request_counts: {} }),
        results: async (id) => {
          const { requests } = batches.get(id);
          return (async function* results() {
            for (const request of requests) {
              const message = respond(request.params.messages[0].content, request.params);
              yield message.__error
                ? { custom_id: request.custom_id, result: { type: message.__error } }
                : { custom_id: request.custom_id, result: { type: 'succeeded', message } };
            }
          })();
        },
      },
    },
    /** Test helper: mark a batch as finished. */
    finish: (id) => {
      batches.get(id).status = 'ended';
    },
    finishAll: () => {
      for (const batch of batches.values()) batch.status = 'ended';
    },
  };
  return client;
};
