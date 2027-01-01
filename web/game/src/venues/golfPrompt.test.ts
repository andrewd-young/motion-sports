import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holdStill, nextStep } from './golfPrompt.ts';

const still = { waiting: false, back: 0 };

void test('the prompt names a button that the phone is showing', () => {
  const choosing = { phase: 'ready', mode: 'choose' } as const;
  assert.match(nextStep(choosing, { ...still, screen: 'choose' }, false), /Play shot/);
  assert.match(nextStep(choosing, { ...still, screen: 'aim-map' }, false), /Aim here/);
  assert.match(nextStep(choosing, { ...still, screen: 'result' }, false), /Next/);
  assert.match(nextStep(choosing, { ...still, screen: 'blocked' }, false), /Check your phone/);
  // Before the phone has said, and while it catches up with leaving a swing.
  for (const screen of [undefined, 'grip'] as const)
    assert.match(nextStep(choosing, { ...still, screen }, false), /Play shot/);
});

void test('a swing in hand does not wait for the phone to say so', () => {
  const swinging = { phase: 'ready', mode: 'swing' } as const;
  for (const screen of [undefined, 'choose', 'practised', 'grip'] as const) {
    assert.equal(nextStep(swinging, { ...still, screen }, false), 'Swing');
    assert.equal(nextStep(swinging, { waiting: true, back: 0, screen }, false), holdStill);
    assert.equal(nextStep(swinging, { waiting: false, back: 40, screen }, false), '');
  }
});

void test('a practice result on the phone is read before the next swing', () => {
  const practising = { phase: 'ready', mode: 'practice' } as const;
  for (const waiting of [true, false])
    assert.match(
      nextStep(practising, { waiting, back: 90, screen: 'practised' }, true),
      /Play shot/,
    );
  // Practice again was tapped, or the next swing began without it.
  assert.equal(nextStep(practising, { waiting: true, back: 0, screen: 'grip' }, true), holdStill);
  assert.equal(nextStep(practising, { ...still, screen: 'grip' }, true), 'Practice swing');
  assert.equal(nextStep(practising, { waiting: false, back: 90, screen: 'practised' }, false), '');
});

void test('nothing is asked for while a ball moves or after it is holed', () => {
  for (const phase of ['moving', 'stopped', 'holed'] as const)
    assert.equal(nextStep({ phase, mode: 'choose' }, { ...still, screen: 'result' }, false), '');
});
