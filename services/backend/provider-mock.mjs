// EXPLICIT MOCK PROVIDER. No network, no key, no model.
// Selected ONLY when LLM_MOCK=1 (or MENTOR_MOCK=1). Never used silently in live mode.
// Output is always marked mode:"mock"/provider:"mock"; it is NOT a real model answer
// and NOT a live DeepSeek integration check.

export function createMockProvider() {
  return {
    name: 'mock',
    mode: 'mock',
    async complete({ user }) {
      // Deterministic, clearly-marked mock. Does not read project data into output artifacts.
      return {
        raw: JSON.stringify({
          message: '[МОК] Это тестовый ответ мок-провайдера, не живая модель. Что именно вы хотите уточнить?',
          questions: ['[МОК] Какой пользователь и его ситуация?', '[МОК] Что подтвердит, а что опровергнет гипотезу?'],
          feedback: ['[МОК] Проверьте, что выводы опираются на реальные источники, а не на предположения.'],
          limits: ['Мок-провайдер: реальный вызов DeepSeek не выполнялся; живая интеграция не проверена.'],
          suggestedNextStep: '[МОК] Сформулируйте уточняющий вопрос сами; ничего не сохраняется автоматически.',
        }),
      };
    },
  };
}
