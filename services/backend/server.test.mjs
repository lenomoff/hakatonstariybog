import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleMentor, MENTOR_OUTPUT_KEYS } from './mentor.mjs';
import { createMockProvider } from './provider-mock.mjs';

function assertMentorOutputKeys(out) {
  assert.ok(out.mode === 'mock', 'mode should be mock');
  assert.ok(out.provider === 'mock', 'provider should be mock');
  assert.ok(typeof out.message === 'string' && out.message.trim().length > 0, 'message must be non-empty');
  assert.ok(Array.isArray(out.questions), 'questions must be array');
  assert.ok(Array.isArray(out.feedback), 'feedback must be array');
  assert.ok(Array.isArray(out.limits), 'limits must be array');
  assert.ok(typeof out.suggestedNextStep === 'string', 'suggestedNextStep must be string');
  assert.ok(typeof out.generatedAt === 'string', 'generatedAt must be string');
  const allKeys = [...Object.keys(out)].sort();
  const expectedKeys = MENTOR_OUTPUT_KEYS.sort();
  assert.deepStrictEqual(allKeys, expectedKeys);
}

test('MENTOR_CONCISE mode: questions truncated to max 3', async () => {
  process.env.MENTOR_CONCISE = '1'
  const provider = createMockProvider()
  const origHandle = provider.handleMentor
  provider.handleMentor = async ({ systemPrompt, userMessage }) => {
    return {
      mode: 'mock',
      provider: 'mock',
      message: 'test message',
      questions: ['q1', 'q2', 'q3', 'q4'],
      feedback: ['f1', 'f2'],
      limits: ['lim1'],
      suggestedNextStep: 'next step',
      generatedAt: new Date().toISOString()
    }
  }
  const input = { stage: 'idea', message: 'test', projectContext: { name: 'X', answers: ['', '', ''] } }
  const out = await handleMentor(input, provider)
  assert.ok(out.questions.length <= 3, `questions should be truncated to max 3, got ${out.questions.length}`)
  assert.ok(out.feedback.length <= 2, `feedback should be truncated to max 2`)
  assert.ok(out.message.length <= 200, `message should be truncated to max 200 chars`)
  provider.handleMentor = origHandle
  process.env.MENTOR_CONCISE = '0'
})

test('MENTOR_CONCISE mode: feedback truncated to max 2', async () => {
  process.env.MENTOR_CONCISE = '1'
  const provider = createMockProvider()
  const origHandle = provider.handleMentor
  provider.handleMentor = async ({ systemPrompt, userMessage }) => {
    return {
      mode: 'mock',
      provider: 'mock',
      message: 'test message',
      questions: ['q1', 'q2'],
      feedback: ['f1', 'f2', 'f3'],
      limits: ['lim1'],
      suggestedNextStep: 'next step',
      generatedAt: new Date().toISOString()
    }
  }
  const input = { stage: 'idea', message: 'test', projectContext: { name: 'X', answers: ['', '', ''] } }
  const out = await handleMentor(input, provider)
  assert.ok(out.feedback.length <= 2, `feedback should be truncated to max 2, got ${out.feedback.length}`)
  assert.ok(out.questions.length <= 3, `questions should be <= 3`)
  assert.ok(out.message.length <= 200, `message should be <= 200 chars`)
  provider.handleMentor = origHandle
  process.env.MENTOR_CONCISE = '0'
})

test('MENTOR_CONCISE mode: message truncated to 200 chars', async () => {
  process.env.MENTOR_CONCISE = '1'
  const provider = createMockProvider()
  const origHandle = provider.handleMentor
  provider.handleMentor = async ({ systemPrompt, userMessage }) => {
    return {
      mode: 'mock',
      provider: 'mock',
      message: 'A'.repeat(250),
      questions: ['q1'],
      feedback: ['f1'],
      limits: ['lim1'],
      suggestedNextStep: 'next step',
      generatedAt: new Date().toISOString()
    }
  }
  const input = { stage: 'idea', message: 'test', projectContext: { name: 'X', answers: ['', '', ''] } }
  const out = await handleMentor(input, provider)
  assert.ok(out.message.length <= 200, `message should be truncated to max 200 chars, got ${out.message.length}`)
  assert.ok(out.questions.length <= 3, `questions should be <= 3`)
  assert.ok(out.feedback.length <= 2, `feedback should be <= 2`)
  provider.handleMentor = origHandle
  process.env.MENTOR_CONCISE = '0'
})
