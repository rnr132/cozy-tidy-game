/** Cards over the game. Only one is open at a time. */
export class Panels {
  private veil: HTMLElement | null = null;

  constructor(private readonly host: HTMLElement, private readonly behind: HTMLElement[]) {}

  get isOpen(): boolean {
    return this.veil !== null;
  }

  close(): void {
    this.veil?.remove();
    this.veil = null;
    this.behind.forEach((el) => (el.inert = false));
  }

  /** `clear` leaves the room in view: title where the bins were, button on the bottom bar. */
  private open(title: string, clear = false): HTMLElement {
    this.close();
    const veil = document.createElement('div');
    veil.className = clear ? 'veil clear' : 'veil';
    const card = document.createElement('section');
    card.className = 'card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', title);
    const heading = document.createElement('h2');
    heading.textContent = title;
    card.append(heading);
    veil.append(card);
    this.host.append(veil);
    this.behind.forEach((el) => (el.inert = true));
    this.veil = veil;
    return card;
  }

  private button(card: HTMLElement, text: string, act: () => void, plain = false): void {
    const b = document.createElement('button');
    b.className = plain ? 'big plain' : 'big';
    b.textContent = text;
    b.addEventListener('click', () => {
      this.close();
      act();
    });
    card.append(b);
    if (card.querySelectorAll('.big').length === 1) b.focus({ preventScroll: true });
  }

  private text(card: HTMLElement, text: string): void {
    const p = document.createElement('p');
    p.textContent = text;
    card.append(p);
  }

  private toggle(card: HTMLElement, name: string, on: boolean, change: (on: boolean) => void): void {
    const row = document.createElement('label');
    row.className = 'row';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.setAttribute('role', 'switch');
    box.checked = on;
    box.addEventListener('change', () => change(box.checked));
    row.append(name, box);
    card.append(row);
  }

  lost(left: number, again: () => void): void {
    const card = this.open('The tray is full');
    this.text(card, left === 1 ? '1 item left' : `${left} items left`);
    this.button(card, 'Try again', again);
  }

  won(again: () => void): void {
    const card = this.open('All tidy!', true);
    this.button(card, 'Play again', again);
  }

  failed(again: () => void): void {
    const card = this.open('The room did not load');
    this.text(card, 'Check your connection, then try again.');
    this.button(card, 'Try again', again);
  }

  settings(now: { sound: boolean; still: boolean }, change: { sound(on: boolean): void; still(on: boolean): void; restart(): void }): void {
    const card = this.open('Settings');
    this.toggle(card, 'Sound', now.sound, change.sound);
    this.toggle(card, 'Reduce motion', now.still, change.still);
    this.button(card, 'Back to the game', () => {});
    this.button(card, 'Restart level', change.restart, true);
  }
}
