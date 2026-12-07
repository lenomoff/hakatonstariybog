export function createMockProvider() {
  return {
    handleMentor: async ({ systemPrompt, userMessage }) => {
      return {
        mode: 'mock',
        provider: 'mock',
        message: userMessage || 'Default mentor message',
        questions: [],
        feedback: [],
        limits: [],
        suggestedNextStep: 'Продолжи обсуждение',
        generatedAt: new Date().toISOString()
      };
    }
  };
}
