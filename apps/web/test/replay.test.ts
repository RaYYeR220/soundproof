import { TURNS, times, view } from '../components/replay';

test('the site answers only what it has heard, and signs only what it has said', () => {
  TURNS.forEach((u, i) => {
    const at = times(u);
    expect(at.locked).toBeLessThanOrEqual(at.sent);
    expect(at.sent + 0.8).toBeLessThanOrEqual(at.text + 0.01);
    expect(view(i, null, at.text - 0.05)).toMatchObject({ answer: 'Listening', signing: null });
    expect(view(i, null, at.sign + 0.1)).toMatchObject({ answer: u.answer, signing: i, heard: true });
  });
});

test('a first guess is never shown as approved', () => {
  expect(view(0, null, 1.2)).toMatchObject({ said: 'Can you send one of the tickets?', sure: false, mark: 'First guess, still reading', sentBy: 0 });
  expect(view(0, null, times(TURNS[0]!).sent)).toMatchObject({ said: 'Can you send a technician tomorrow morning?', mark: 'You approved the English' });
});

test('nobody is said to have approved the waiting line', () => {
  expect(view(2, null, times(TURNS[2]!).sent + 1)).toMatchObject({ who: 'Soundproof says it for you', mark: 'You have not finished' });
});

test('the last answer stays up until the next phrase comes through', () => {
  expect(view(1, 0, 0.2)).toMatchObject({ answer: TURNS[0]!.answer, signing: 0, said: '' });
  expect(view(1, 0, 1.8)).toMatchObject({ answer: 'Listening', signing: null });
});
