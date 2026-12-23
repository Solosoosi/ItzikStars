// The way into a private room: make one, or type the code a friend gave you.

import { CODE_LENGTH } from '../../../shared/protocol.ts';
import type { App } from '../app.ts';
import { t } from '../lang/index.ts';
import { cleanAddress, previewOnly } from '../net/address.ts';
import { saved } from '../store.ts';
import { el } from './dom.ts';
import { button, nameField, onEnter, windowBox } from './parts.ts';

/** Finds the room code in whatever somebody pasted: "1234", "12 34" or a whole link. */
export function codeFrom(text: string): string {
  const [before, after] = text.split('#');
  return (after ?? before).replace(/\D/g, '').slice(0, CODE_LENGTH);
}

export function friendsWindow(app: App, invite = ''): HTMLElement {
  if (!app.canGoOnline) return noServerWindow(app);
  const code = el('input', {
    class: 'code',
    attrs: {
      type: 'text',
      inputmode: 'numeric',
      value: invite,
      placeholder: '0000',
      autocomplete: 'off',
      enterkeyhint: 'go',
      dir: 'ltr',
      'aria-label': t('Room code'),
    },
  });
  const join = () => {
    if (code.value.length < CODE_LENGTH) {
      app.toast(t('A room code has {n} numbers.', { n: CODE_LENGTH }), 'bad');
      code.focus();
      return;
    }
    app.closeWindow();
    app.joinRoom(code.value);
  };
  const joinButton = button(t('Join'), { icon: 'play', look: invite ? 'sun' : 'blue', tap: join });
  code.addEventListener('input', () => {
    code.value = codeFrom(code.value);
    joinButton.classList.toggle('sun', code.value.length === CODE_LENGTH);
  });
  onEnter(code, join);

  const name = !saved.name && el('label', { class: 'field' }, el('span', { class: 'label', text: t('What should friends call you?') }), nameField(app));
  const joining = el('div', { class: 'joining' }, code, joinButton);
  if (invite) {
    return windowBox(app, t('You are invited!'), name, el('p', { text: t('A friend is waiting for you in this room:') }), joining);
  }
  return windowBox(
    app,
    t('Play with friends'),
    name,
    button(t('Make a room'), {
      icon: 'people',
      look: 'green',
      big: true,
      tap: () => {
        app.closeWindow();
        app.createRoom();
      },
    }),
    el('p', { class: 'or' }, el('span', { text: t('or type a friend’s room code') })),
    joining,
  );
}

/** Explains why online play does not work here, and what to do about it. */
export function noServerWindow(app: App): HTMLElement {
  const bots = button(t('Play against bots'), {
    icon: 'robot',
    look: previewOnly ? 'sun' : 'ink',
    tap: () => {
      app.closeWindow();
      app.playSolo(saved.mode);
    },
  });
  if (previewOnly) {
    return windowBox(
      app,
      t('Not in this preview'),
      el('p', { text: t('This page is only a preview and cannot connect players with each other.') }),
      el('p', { text: t('Playing with friends works on your own game website and in the app. Everything else works right here.') }),
      bots,
    );
  }
  const address = el('input', {
    attrs: { type: 'text', inputmode: 'url', placeholder: 'my-game.onrender.com', value: saved.server, autocomplete: 'off', autocapitalize: 'none', dir: 'ltr', 'aria-label': t('Address of the game website') },
  });
  const use = () => {
    const site = cleanAddress(address.value);
    if (!site) app.toast(t('That does not look like a web address.'), 'bad');
    else app.useWebsite(site);
  };
  onEnter(address, use);
  return windowBox(
    app,
    t('Where is your game?'),
    el('p', { text: t('To play online, the app needs the address of your game website.') }),
    el('div', { class: 'joining' }, address, button(t('Save'), { icon: 'check', look: 'sun', tap: use })),
    bots,
  );
}
