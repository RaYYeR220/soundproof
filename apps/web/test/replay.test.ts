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

test('no English while the hands are moving, and none is approved before it could be checked', () => {
  const u = TURNS[0]!;
  expect(view(0, null, 1.2)).toMatchObject({ said: '', mark: 'Signing now', sentBy: 0 });
  expect(view(0, null, u.stop - u.from + 0.1)).toMatchObject({ said: '', mark: 'IRIS 5 is reading' });
  expect(view(0, null, times(u).locked)).toMatchObject({ said: u.read, mark: 'Check it before it goes', sentBy: 0 });
  expect(view(0, null, times(u).sent)).toMatchObject({ said: u.read, mark: 'You approved the English' });
});

test('nobody is said to have approved the waiting line', () => {
  expect(view(2, null, times(TURNS[2]!).sent + 1)).toMatchObject({ who: 'Soundproof says it for you', mark: 'You have not finished' });
});

test('the last answer stays up until the next phrase comes through', () => {
  expect(view(1, 0, 0.2)).toMatchObject({ answer: TURNS[0]!.answer, signing: 0, said: '' });
  expect(view(1, 0, times(TURNS[1]!).locked)).toMatchObject({ answer: 'Listening', signing: null });
});
