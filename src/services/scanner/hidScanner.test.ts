import { describe, expect, it, vi } from 'vitest';
import { createHidScanner } from './hidScanner';
function event(key: string, time: number, target?: HTMLElement) { return { key, timeStamp: time, target, ctrlKey: false, altKey: false, metaKey: false, repeat: false } as unknown as KeyboardEvent; }
describe('HID scanner', () => {
  it('emits a rapid code once per scan and ignores immediate duplicates', () => { const emit = vi.fn(); const scan = createHidScanner(emit); ['A', 'B', 'Enter', 'A', 'B', 'Enter'].forEach((key, i) => scan(event(key, i * 10))); expect(emit).toHaveBeenCalledExactlyOnceWith('AB'); });
  it('does not emit stale Enter or editable input and resets navigation', () => { const emit = vi.fn(); const scan = createHidScanner(emit); scan(event('A', 1)); scan(event('Enter', 1000)); scan(event('B', 1010)); scan(event('Tab', 1020)); scan(event('Enter', 1030)); const input = document.createElement('input'); scan(event('A', 1040, input)); scan(event('Enter', 1050, input)); expect(emit).not.toHaveBeenCalled(); });
});

it('never emits composition input, including Enter with legacy IME code 229', () => {
  const emit = vi.fn(); const scan = createHidScanner(emit);
  scan(event('A', 1));
  scan({ ...event('Enter', 10), isComposing: true } as KeyboardEvent);
  scan(event('Enter', 20));
  scan(event('B', 30));
  scan({ ...event('Enter', 40), keyCode: 229 } as KeyboardEvent);
  scan(event('Enter', 50));
  expect(emit).not.toHaveBeenCalled();
  scan(event('C', 60)); scan(event('D', 70)); scan(event('Enter', 80));
  expect(emit).toHaveBeenCalledExactlyOnceWith('CD');
});

it.each(['', 'true', 'plaintext-only'])('does not consume contenteditable=%s or a stale prefix', (value) => {
  const emit = vi.fn(); const scan = createHidScanner(emit);
  const editor = document.createElement('div'); editor.setAttribute('contenteditable', value);
  const child = document.createElement('span'); editor.appendChild(child);
  scan(event('A', 1)); scan(event('B', 10, child)); scan(event('Enter', 20));
  expect(emit).not.toHaveBeenCalled();
});
